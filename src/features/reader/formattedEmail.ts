import { defaultTreeAdapter, parse, type DefaultTreeAdapterMap } from 'parse5'
import { ReaderError } from './readerErrors'
import { inspectableDestination } from './readerLinks'
import type { FormattedEmail } from '../../domain/messageContent'
import { hasVisibleText } from './textQuality'
import { hidden } from './htmlToReadableText'

type Node = DefaultTreeAdapterMap['node']
const tags = new Set([
  'a',
  'article',
  'b',
  'blockquote',
  'br',
  'caption',
  'center',
  'code',
  'dd',
  'del',
  'div',
  'dl',
  'dt',
  'em',
  'font',
  'footer',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hr',
  'i',
  'img',
  'ins',
  'li',
  'main',
  'ol',
  'p',
  'pre',
  's',
  'section',
  'small',
  'span',
  'strong',
  'sub',
  'sup',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
  'u',
  'ul',
])
const dropSubtree = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'svg',
  'math',
  'iframe',
  'object',
  'embed',
  'form',
  'input',
  'button',
  'select',
  'textarea',
  'video',
  'audio',
  'canvas',
  'link',
  'meta',
  'base',
  'head',
])
const safeStyleNames = new Set([
  'text-align',
  'vertical-align',
  'direction',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'line-height',
  'letter-spacing',
  'color',
  'background-color',
  'background',
  'width',
  'min-width',
  'max-width',
  'height',
  'min-height',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'border',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-collapse',
  'border-spacing',
  'display',
  'white-space',
])
const escapeText = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escapeAttr = (value: string) =>
  escapeText(value).replace(/"/g, '&quot;').replace(/'/g, '&#39;')
function safeStyle(style: string): string {
  return style
    .split(';')
    .flatMap((declaration) => {
      const index = declaration.indexOf(':')
      if (index < 1) return []
      const name = declaration.slice(0, index).trim().toLowerCase()
      const value = declaration.slice(index + 1).trim()
      if (
        !safeStyleNames.has(name) ||
        value.length > 180 ||
        /[\\<>@{}]|url\s*\(|expression\s*\(|var\s*\(|image-set\s*\(/i.test(
          value,
        ) ||
        !/^[\w\s#.,%()'"!/+*-]*$/.test(value)
      )
        return []
      if (
        name === 'display' &&
        !/^(?:block|inline|inline-block|table|table-row|table-cell|none)$/i.test(
          value,
        )
      )
        return []
      if (name === 'color') return [`color:${themedColor(value, false)}`]
      if (name === 'background-color' || name === 'background')
        return [`background-color:${themedColor(value, true)}`]
      return [`${name}:${value.replace(/\s*!important$/i, '')}`]
    })
    .join(';')
}
// ReaderBody sets the scheme explicitly because srcdoc may follow the OS.
const frameStyles = `
  :root {
    color-scheme: dark;
    --paper: light-dark(#fff, #141414);
    --ink: light-dark(#202020, #f8f8f8);
    --muted: light-dark(#545454, #b6b6b6);
    --line: light-dark(#d5d5d5, #404040);
    --link: light-dark(#316600, #a3ff3f);
    background:var(--paper);color:var(--ink);
  }
  body {margin:0;padding:8px;font:15px/1.55 Arial,sans-serif;overflow-wrap:anywhere}
  body > :first-child {margin-top:0}
  html[data-theme="light"] {color-scheme: light}
  body * {border-color:var(--line)!important;box-sizing:border-box}
  table {max-width:100%!important;border-collapse:collapse}
  img {max-width:100%;height:auto}
  pre {white-space:pre-wrap}
  font[color] {color:inherit}
  a[href],a[href] * {color:var(--link)!important;text-decoration:underline;text-underline-offset:3px}
  a:focus-visible {outline:2px solid var(--link);outline-offset:2px}
  .image-note {color:var(--muted);font-style:italic}
  @media(max-width:600px){table,td,div{min-width:0!important;max-width:100%!important}td{white-space:normal!important}}
`

// Preserve hue but keep foreground and surface lightness in separate ranges.
// Restrict inputs to literal colors. Unsupported values fall back to the theme.
function themedColor(raw: string, background: boolean) {
  const color = raw.replace(/\s*!important$/i, '').trim()
  if (/^(transparent|inherit|currentcolor)$/i.test(color))
    return background ? 'transparent' : 'inherit'
  if (
    !/^(?:#[a-f\d]{3,8}|[a-z]{3,24}|(?:rgb|hsl)a?\([\d.,% /+-]+\))$/i.test(
      color,
    )
  )
    return background ? 'var(--paper)' : 'var(--ink)'
  if (
    /^(?:#(?:fff|ffffff|ffffffff)|white|rgb\(\s*255\s*,\s*255\s*,\s*255\s*\))$/i.test(
      color,
    )
  )
    return background ? 'var(--paper)' : 'var(--ink)'
  const tone = (lightness: number, chroma: number) =>
    `oklch(from ${color} ${lightness} min(c, ${chroma}) h / 1)`
  return background
    ? `light-dark(${tone(0.97, 0.035)},${tone(0.25, 0.04)})`
    : `light-dark(${tone(0.36, 0.13)},${tone(0.88, 0.12)})`
}

const htmlHead = (images: boolean) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; connect-src 'none'; font-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'; style-src 'unsafe-inline'; img-src ${images ? 'https:' : "'none'"}"><meta name="referrer" content="no-referrer"><style>${frameStyles}</style></head><body>`

/** Serializes a small HTML/attribute/CSS allowlist. No original markup reaches srcdoc. */
export function formatEmailHtml(html: string): FormattedEmail {
  if (html.length > 1024 * 1024) throw new ReaderError('oversized')
  const root = parse(html)
  let count = 0
  let remoteImages = 0
  let unavailableImages = 0
  function render(node: Node, depth: number, images: boolean): string {
    if (++count > 20_000 || depth > 100) throw new ReaderError('oversized')
    if (defaultTreeAdapter.isTextNode(node)) {
      if (
        !hasVisibleText(node.value) &&
        /[\u034f\u200b-\u200d\u2060\ufeff\u00ad]/u.test(node.value)
      )
        return ''
      return escapeText(
        node.value.replace(
          /[\u034f\u200b-\u200d\u2060\ufeff\u00ad\s]{64,}/gu,
          (run) =>
            (run.match(/[\u034f\u200b-\u200d\u2060\ufeff\u00ad]/gu)?.length ??
              0) >= 64
              ? ' '
              : run,
        ),
      )
    }
    if (!defaultTreeAdapter.isElementNode(node))
      return 'childNodes' in node
        ? node.childNodes
            .map((child) => render(child, depth + 1, images))
            .join('')
        : ''
    const tag = node.tagName.toLowerCase()
    if (dropSubtree.has(tag)) return ''
    const attrs = new Map(
      defaultTreeAdapter
        .getAttrList(node)
        .map((attr) => [attr.name.toLowerCase(), attr.value]),
    )
    if (hidden(attrs)) return ''
    const background = attrs.get('bgcolor')
    const foreground = tag === 'font' && attrs.get('color')
    const style = [
      background && `background-color:${themedColor(background, true)}`,
      foreground && `color:${themedColor(foreground, false)}`,
      safeStyle(attrs.get('style') ?? ''),
    ]
      .filter(Boolean)
      .join(';')
    if (/(?:^|;)display:none(?:;|$)/i.test(style)) return ''
    const children = (defaultTreeAdapter.getChildNodes(node) ?? [])
      .map((child) => render(child, depth + 1, images))
      .join('')
    if (tag === 'body' || tag === 'html') {
      const dir = attrs.get('dir')
      return dir === 'rtl' || dir === 'ltr'
        ? `<div dir="${dir}">${children}</div>`
        : children
    }
    if (!tags.has(tag)) return children
    if (tag === 'img') {
      const raw = attrs.get('src') ?? ''
      const url = inspectableDestination(raw)
      const width = Number(attrs.get('width'))
      const height = Number(attrs.get('height'))
      if (
        (width > 0 && width <= 2 && height > 0 && height <= 2) ||
        attrs.get('role') === 'presentation'
      )
        return ''
      const alt = (attrs.get('alt') ?? 'Image').slice(0, 180)
      if (!url?.startsWith('https:')) {
        if (!images) unavailableImages++
        return `<span class="image-note">[${escapeText(alt)} unavailable]</span>`
      }
      if (!images) remoteImages++
      const dimensions = ['width', 'height'].flatMap((name) => {
        const value = attrs.get(name)
        const number = Number(value)
        return value &&
          Number.isInteger(number) &&
          number >= 3 &&
          number <= 2000
          ? [`${name}="${number}"`]
          : []
      })
      return images
        ? `<img src="${escapeAttr(url)}" alt="${escapeAttr(alt)}" ${dimensions.join(' ')} referrerpolicy="no-referrer" loading="lazy">`
        : `<span class="image-note">[${escapeText(alt)} — remote image blocked]</span>`
    }
    if (tag === 'br' || tag === 'hr') return `<${tag}>`
    const safeAttrs: string[] = []
    if (style) safeAttrs.push(`style="${escapeAttr(style)}"`)
    for (const name of [
      'dir',
      'align',
      'valign',
      'width',
      'height',
      'colspan',
      'rowspan',
    ]) {
      const value = attrs.get(name)
      if (value && value.length <= 64 && /^[\w#.% -]+$/.test(value))
        safeAttrs.push(`${name}="${escapeAttr(value)}"`)
    }
    if (tag === 'table')
      for (const name of ['cellpadding', 'cellspacing', 'border']) {
        const value = attrs.get(name)
        const number = Number(value)
        if (value && Number.isInteger(number) && number >= 0 && number <= 40)
          safeAttrs.push(`${name}="${number}"`)
      }
    if (tag === 'font') {
      const face = attrs.get('face')
      const size = attrs.get('size')
      if (face && face.length <= 100 && /^[\w ,'-]+$/.test(face))
        safeAttrs.push(`face="${escapeAttr(face)}"`)
      if (size && /^[1-7]$/.test(size)) safeAttrs.push(`size="${size}"`)
    }
    if (tag === 'a') {
      const url = inspectableDestination(attrs.get('href') ?? '')
      if (!url) return `<span>${children}</span>`
      safeAttrs.push(
        `href="${escapeAttr(url)}"`,
        'target="_blank"',
        'rel="noopener noreferrer"',
        'referrerpolicy="no-referrer"',
      )
    }
    return `<${tag}${safeAttrs.length ? ' ' + safeAttrs.join(' ') : ''}>${children}</${tag}>`
  }
  function documentFor(images: boolean) {
    count = 0
    const document =
      htmlHead(images) + render(root, 0, images) + '</body></html>'
    // Include the wrapper and multibyte characters in the UTF-8 storage budget.
    if (new TextEncoder().encode(document).byteLength > 2 * 1024 * 1024)
      throw new ReaderError('oversized')
    return document
  }
  return {
    blockedDocument: documentFor(false),
    imageDocument: documentFor(true),
    remoteImages,
    unavailableImages,
  }
}
