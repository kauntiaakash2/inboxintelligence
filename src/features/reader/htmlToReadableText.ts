import { defaultTreeAdapter, parse, type DefaultTreeAdapterMap } from 'parse5'
import type { ReadableLink } from '../../domain/messageContent'
import { ReaderError } from './readerErrors'
import { inspectableDestination, MAX_READER_LINKS } from './readerLinks'
import { hasVisibleText } from './textQuality'
type Node = DefaultTreeAdapterMap['node']
const discarded = new Set([
  'head',
  'style',
  'script',
  'noscript',
  'template',
  'svg',
  'math',
  'iframe',
  'object',
  'embed',
  'form',
  'input',
  'select',
  'textarea',
  'video',
  'audio',
  'canvas',
  'link',
  'meta',
])
const paragraphs = new Set([
  'address',
  'article',
  'blockquote',
  'div',
  'dl',
  'dt',
  'dd',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'footer',
  'main',
  'p',
  'section',
  'table',
  'ul',
  'ol',
])
const MAX_HTML_CHARS = 1024 * 1024
/** Preserve ZWJ/ZWNJ inside words; drop only formatting-only padding, not language shaping. */
function flowText(value: string) {
  if (
    !hasVisibleText(value) &&
    /[\u034f\u200b-\u200d\u2060\ufeff\u00ad]/u.test(value)
  )
    return ' '
  return value
    .replace(/[\u034f\u200b\u2060\ufeff\u00ad]/gu, '')
    .replace(/\u00a0/gu, ' ')
    .replace(/\s+/gu, ' ')
}
class Writer {
  private parts: string[] = []
  private pendingBreak = 0
  private pendingSpace = false
  private lastLink: string | null = null
  break(lines = 2) {
    this.pendingBreak = Math.max(this.pendingBreak, lines)
    this.pendingSpace = false
  }
  private prefix() {
    if (this.parts.length) {
      if (this.pendingBreak) this.parts.push('\n'.repeat(this.pendingBreak))
      else if (this.pendingSpace) this.parts.push(' ')
    }
    this.pendingBreak = 0
    this.pendingSpace = false
  }
  text(raw: string) {
    const text = flowText(raw)
    if (!text.trim()) {
      if (text && !this.pendingBreak) this.pendingSpace = true
      return
    }
    this.lastLink = null
    this.pendingSpace ||= text.startsWith(' ')
    this.prefix()
    this.parts.push(text.trim())
    this.pendingSpace = text.endsWith(' ')
  }
  fragment(text: string, preserveWhitespace = false) {
    if (!preserveWhitespace && !hasVisibleText(text)) return
    this.lastLink = null
    this.prefix()
    this.parts.push(text)
  }
  link(label: string, key: string) {
    if (this.lastLink === key) return
    this.text(label)
    this.lastLink = key
  }
  finish() {
    return this.parts.join('').replace(/^\n+|\n+$/g, '')
  }
}
function attributes(node: DefaultTreeAdapterMap['element']) {
  return new Map(
    defaultTreeAdapter
      .getAttrList(node)
      .map((attr) => [attr.name.toLowerCase(), attr.value]),
  )
}
export function hidden(attrs: Map<string, string>) {
  if (
    attrs.has('hidden') ||
    attrs.get('aria-hidden')?.trim().toLowerCase() === 'true'
  )
    return true
  const style = new Map(
    (attrs.get('style') ?? '').split(';').map((rule) => {
      const colon = rule.indexOf(':')
      return [
        rule.slice(0, colon).trim().toLowerCase(),
        rule
          .slice(colon + 1)
          .replace(/\s*!important\s*$/i, '')
          .trim()
          .toLowerCase(),
      ]
    }),
  )
  return (
    style.get('display') === 'none' ||
    ['hidden', 'collapse'].includes(style.get('visibility') ?? '') ||
    style.get('mso-hide') === 'all' ||
    /^0(?:\.0+)?$/.test(style.get('opacity') ?? '') ||
    ((style.get('height') === '0' ||
      style.get('height') === '0px' ||
      style.get('max-height') === '0' ||
      style.get('max-height') === '0px') &&
      style.get('overflow') === 'hidden')
  )
}
export interface ReadableHtml {
  text: string
  links: ReadableLink[]
}
/** Inert parse5 tree only. No browser DOM, stylesheet execution, image or URL loading. */
export function extractReadableHtml(html: string): ReadableHtml {
  if (html.length > MAX_HTML_CHARS) throw new ReaderError('oversized')
  const root = parse(html)
  const links = new Map<string, ReadableLink>()
  let nodes = 0
  function visit(
    node: Node,
    writer: Writer,
    depth: number,
    literal = false,
    layout = false,
  ): void {
    if (++nodes > 20_000 || depth > 100) throw new ReaderError('oversized')
    if (defaultTreeAdapter.isTextNode(node)) {
      if (literal) writer.fragment(node.value, true)
      else writer.text(node.value)
      return
    }
    if (!defaultTreeAdapter.isElementNode(node)) {
      if ('childNodes' in node)
        for (const child of node.childNodes)
          visit(child, writer, depth + 1, literal, layout)
      return
    }
    const tag = node.tagName.toLowerCase()
    const attrs = attributes(node)
    if (discarded.has(tag) || hidden(attrs)) return
    const children = defaultTreeAdapter.getChildNodes(node) ?? []
    if (tag === 'img') {
      const width = Number(attrs.get('width')),
        height = Number(attrs.get('height'))
      if (
        attrs.get('role') !== 'presentation' &&
        !(
          attrs.has('width') &&
          attrs.has('height') &&
          width <= 2 &&
          height <= 2
        )
      )
        writer.text(attrs.get('alt') ?? '')
      return
    }
    if (tag === 'br') {
      writer.break(1)
      return
    }
    if (tag === 'pre' || tag === 'code') {
      if (tag === 'pre') writer.break()
      for (const child of children)
        visit(child, writer, depth + 1, true, layout)
      if (tag === 'pre') writer.break()
      return
    }
    if (tag === 'a') {
      const labelWriter = new Writer()
      for (const child of children)
        visit(child, labelWriter, depth + 1, literal, layout)
      let label = labelWriter.finish().trim()
      if (!hasVisibleText(label)) return
      const href = attrs.get('href')
      if (href === undefined) {
        writer.text(label)
        return
      }
      const destination = inspectableDestination(href)
      // Only a bare long URL used as an HTML anchor label is compacted. Prose/code URLs are intact.
      if (label.length > 160 && /^https?:\/\/\S+$/i.test(label))
        label = destination
          ? `Link to ${new URL(destination).hostname}`
          : 'Link (inspect original text)'
      const entry = {
        label: label.length > 512 ? `${label.slice(0, 512)}…` : label,
        destination,
      }
      links.set(JSON.stringify([entry.label, entry.destination]), entry)
      if (links.size > MAX_READER_LINKS) throw new ReaderError('oversized')
      const key = JSON.stringify([label, href])
      writer.link(label, key)
      return
    }
    const isLayout =
      tag === 'table'
        ? ['presentation', 'none'].includes(attrs.get('role') ?? '')
        : layout
    if (tag === 'tr') {
      const cells = children.filter(
        (child) =>
          defaultTreeAdapter.isElementNode(child) &&
          ['td', 'th'].includes(child.tagName),
      )
      if (cells.length) {
        const texts = cells
          .map((cell) => {
            const cellWriter = new Writer()
            visit(cell, cellWriter, depth + 1, literal, isLayout)
            return cellWriter.finish()
          })
          .filter(hasVisibleText)
        writer.break(isLayout ? 2 : 1)
        writer.fragment(texts.join(isLayout ? '\n\n' : ' | '))
        writer.break(isLayout ? 2 : 1)
        return
      }
    }
    if (paragraphs.has(tag)) writer.break()
    if (tag === 'li') {
      writer.break(1)
      const parent = node.parentNode
      const ordered =
        parent &&
        defaultTreeAdapter.isElementNode(parent) &&
        parent.tagName === 'ol'
      const index = ordered
        ? defaultTreeAdapter
            .getChildNodes(parent)
            .filter(
              (child) =>
                defaultTreeAdapter.isElementNode(child) &&
                child.tagName === 'li',
            )
            .indexOf(node) + 1
        : 0
      writer.text(ordered ? `${index}. ` : '• ')
    }
    for (const child of children)
      visit(child, writer, depth + 1, literal, isLayout)
    if (paragraphs.has(tag)) writer.break()
  }
  const writer = new Writer()
  visit(root, writer, 0)
  const text = writer.finish()
  if (text.length > MAX_HTML_CHARS) throw new ReaderError('oversized')
  return { text, links: [...links.values()] }
}
export function htmlToReadableText(html: string) {
  return extractReadableHtml(html).text
}
