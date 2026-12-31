import { removeDirectionOverrides } from '../../domain/displayText'
import type {
  MessageContent,
  AttachmentMetadata,
  ReaderNotice,
  ReaderPresentation,
} from '../../domain/messageContent'
import { isRecord } from '../../services/gmailAuthorization'
import { ReaderError } from './readerErrors'
import { extractReadableHtml } from './htmlToReadableText'
import {
  alternativesAgree,
  cleanPresentationPlain,
  hasVisibleText,
  materialFactsPreserved,
  plainTextEvidence,
  strongPresentationResidue,
} from './textQuality'
import { mergeReaderLinks } from './readerLinks'
import { emptyReaderStructure, type ReaderStructure } from './readerStructure'
import { formatEmailHtml } from './formattedEmail'
export const MIME_LIMITS = {
  decodedBytes: 1024 * 1024,
  depth: 16,
  parts: 200,
  headers: 100,
  headerLength: 8192,
  attachments: 100,
} as const
export function decodeBase64Url(
  data: string,
  remaining = MIME_LIMITS.decodedBytes,
): Uint8Array {
  if (data.length > Math.ceil(remaining / 3) * 4 + 4)
    throw new ReaderError('oversized')
  if (!/^[A-Za-z0-9_-]*={0,2}$/.test(data)) throw new ReaderError('malformed')
  const core = data.replace(/=+$/, '')
  const padding = data.length - core.length
  if (
    core.length % 4 === 1 ||
    (padding > 0 &&
      (data.length % 4 !== 0 || padding !== (4 - (core.length % 4)) % 4))
  )
    throw new ReaderError('malformed')
  const size = Math.floor((core.length * 6) / 8)
  if (size > remaining) throw new ReaderError('oversized')
  let binary: string
  try {
    binary = atob(
      core.replace(/-/g, '+').replace(/_/g, '/') +
        '='.repeat((4 - (core.length % 4)) % 4),
    )
  } catch {
    throw new ReaderError('malformed')
  }
  // Reject noncanonical unused bits instead of accepting multiple encodings of the same bytes.
  if (
    btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !==
    core
  )
    throw new ReaderError('malformed')
  return Uint8Array.from(binary, (c) => c.charCodeAt(0))
}
const WINDOWS_1252_EXTENDED = [
  0x20ac, 0x81, 0x201a, 0x192, 0x201e, 0x2026, 0x2020, 0x2021, 0x2c6, 0x2030,
  0x160, 0x2039, 0x152, 0x8d, 0x17d, 0x8f, 0x90, 0x2018, 0x2019, 0x201c, 0x201d,
  0x2022, 0x2013, 0x2014, 0x2dc, 0x2122, 0x161, 0x203a, 0x153, 0x9d, 0x17e,
  0x178,
] as const
function decodeWestern(bytes: Uint8Array, windows1252: boolean): string {
  return Array.from(bytes, (byte) =>
    String.fromCodePoint(
      windows1252 && byte >= 0x80 && byte <= 0x9f
        ? (WINDOWS_1252_EXTENDED[byte - 0x80] ?? byte)
        : byte,
    ),
  ).join('')
}
interface Part {
  mime: string
  filename: string
  headers: Map<string, string>
  body: { data?: string; attachmentId?: string; size?: number }
  parts: Part[]
}
interface TextSelection {
  text: string[]
  notices: ReaderNotice[]
  presentation?: ReaderPresentation
}
export function parseGmailContent(
  value: unknown,
  expectedId: string,
  onStructure?: (structure: ReaderStructure) => void,
): MessageContent {
  if (!isRecord(value) || value.id !== expectedId || !isRecord(value.payload))
    throw new ReaderError('malformed')
  let count = 0
  let decoded = 0
  const structure = onStructure ? emptyReaderStructure() : null
  const attachments: AttachmentMetadata[] = []
  function validate(raw: unknown, depth: number): Part {
    if (depth > MIME_LIMITS.depth || ++count > MIME_LIMITS.parts)
      throw new ReaderError('oversized')
    if (structure) {
      structure.partCount = count
      structure.maxDepth = Math.max(structure.maxDepth, depth)
    }
    if (
      !isRecord(raw) ||
      typeof raw.mimeType !== 'string' ||
      raw.mimeType.length > 128 ||
      !/^[-\w.+]+\/[-\w.+]+$/.test(raw.mimeType)
    )
      throw new ReaderError('malformed')
    if (
      raw.filename !== undefined &&
      (typeof raw.filename !== 'string' || raw.filename.length > 1024)
    )
      throw new ReaderError('malformed')
    if (
      raw.headers !== undefined &&
      (!Array.isArray(raw.headers) || raw.headers.length > MIME_LIMITS.headers)
    )
      throw new ReaderError('malformed')
    const headers = new Map<string, string>()
    for (const header of raw.headers ?? []) {
      if (
        !isRecord(header) ||
        typeof header.name !== 'string' ||
        typeof header.value !== 'string' ||
        header.name.length > 128 ||
        header.value.length > MIME_LIMITS.headerLength ||
        /[\r\n\0]/.test(header.name)
      )
        throw new ReaderError('malformed')
      const name = header.name.toLowerCase()
      if (!headers.has(name)) headers.set(name, header.value)
    }
    const body = raw.body ?? {}
    if (structure && raw.mimeType.toLowerCase() === 'text/plain')
      structure.plainCandidates++
    if (structure && raw.mimeType.toLowerCase() === 'text/html')
      structure.htmlCandidates++
    if (
      !isRecord(body) ||
      (body.data !== undefined && typeof body.data !== 'string') ||
      (body.attachmentId !== undefined &&
        (typeof body.attachmentId !== 'string' ||
          body.attachmentId.length > 1024)) ||
      (body.size !== undefined &&
        (!Number.isSafeInteger(body.size) ||
          typeof body.size !== 'number' ||
          body.size < 0))
    )
      throw new ReaderError('malformed')
    if (
      raw.parts !== undefined &&
      (!Array.isArray(raw.parts) || raw.parts.length > MIME_LIMITS.parts)
    )
      throw new ReaderError('malformed')
    return {
      mime: raw.mimeType.toLowerCase(),
      filename: typeof raw.filename === 'string' ? raw.filename : '',
      headers,
      body: {
        ...(typeof body.data === 'string' ? { data: body.data } : {}),
        ...(typeof body.attachmentId === 'string'
          ? { attachmentId: body.attachmentId }
          : {}),
        ...(typeof body.size === 'number' ? { size: body.size } : {}),
      },
      parts: (raw.parts ?? []).map((part: unknown) =>
        validate(part, depth + 1),
      ),
    }
  }
  const root = validate(value.payload, 0)
  function isAttachment(part: Part) {
    return (
      Boolean(part.filename) ||
      /(?:^|;)\s*filename\*?\s*=/i.test(
        part.headers.get('content-disposition') ?? '',
      ) ||
      /^attachment(?:\s*;|\s*$)/i.test(
        (part.headers.get('content-disposition') ?? '').trimStart(),
      ) ||
      (!part.mime.startsWith('text/') && !part.mime.startsWith('multipart/'))
    )
  }
  function collect(part: Part) {
    if (isAttachment(part)) {
      if (attachments.length >= MIME_LIMITS.attachments)
        throw new ReaderError('oversized')
      attachments.push({
        filename:
          removeDirectionOverrides(part.filename) || 'Unnamed attachment',
        mimeType: part.mime,
        size: part.body.size ?? null,
      })
      return
    }
    part.parts.forEach(collect)
  }
  collect(root)
  function select(
    part: Part,
    mode: 'auto' | 'plain' | 'html' = 'auto',
  ): TextSelection {
    if (
      (mode === 'plain' && part.mime === 'text/html') ||
      (mode === 'html' && part.mime === 'text/plain')
    )
      return { text: [], notices: [] }
    if (isAttachment(part)) return { text: [], notices: [] }
    if (part.mime === 'text/plain' || part.mime === 'text/html') {
      if (part.body.attachmentId) return { text: [], notices: ['out_of_line'] }
      if (part.body.data === undefined)
        return {
          text: [],
          notices: part.body.size === 0 ? [] : ['missing_body'],
        }
      const bytes = decodeBase64Url(
        part.body.data,
        MIME_LIMITS.decodedBytes - decoded,
      )
      decoded += bytes.byteLength
      const contentType = part.headers.get('content-type') ?? ''
      const charset = (
        /charset\s*=\s*(?:"([^"]+)"|([^;\s]+))/i
          .exec(contentType)
          ?.slice(1)
          .find(Boolean) ?? 'utf-8'
      ).toLowerCase()
      if (
        ![
          'utf-8',
          'utf8',
          'us-ascii',
          'ascii',
          'utf-16le',
          'utf-16be',
          'windows-1252',
          'iso-8859-1',
        ].includes(charset)
      )
        throw new ReaderError('charset')
      if (
        (charset === 'us-ascii' || charset === 'ascii') &&
        bytes.some((byte) => byte > 127)
      )
        throw new ReaderError('charset')
      let readable: string
      try {
        readable =
          charset === 'windows-1252' || charset === 'iso-8859-1'
            ? decodeWestern(bytes, charset === 'windows-1252')
            : new TextDecoder(charset, { fatal: true }).decode(bytes)
      } catch {
        throw new ReaderError('charset')
      }
      if (structure) structure.decodedCharacters += readable.length
      const kind = part.mime === 'text/html' ? 'html' : 'plain'
      const cleanedPlain =
        kind === 'plain' && mode === 'auto'
          ? cleanPresentationPlain(readable)
          : readable
      const extracted =
        kind === 'html'
          ? extractReadableHtml(readable)
          : { text: cleanedPlain, links: [] }
      return {
        text: [extracted.text],
        notices: [],
        presentation: {
          originalText: readable,
          originalFormat: kind,
          readableSource: kind,
          reason:
            kind === 'plain'
              ? cleanedPlain === readable
                ? 'plain_preferred'
                : 'plain_cleaned'
              : 'html_fallback',
          links: extracted.links,
          ...(kind === 'html' ? { formatted: formatEmailHtml(readable) } : {}),
        },
      }
    }
    if (part.mime === 'multipart/alternative') {
      if (mode !== 'auto') {
        const notices: ReaderNotice[] = []
        for (const child of part.parts) {
          const selected = select(child, mode)
          if (selected.text.length) return selected
          notices.push(...selected.notices)
        }
        return { text: [], notices }
      }
      const plain = select(part, 'plain')
      const original = plain.text.join('\n\n')
      const evidence = plainTextEvidence(original)
      if (structure) {
        structure.cssRuleCount = Math.max(
          structure.cssRuleCount,
          evidence.cssRuleCount,
        )
        structure.invisiblePaddingRuns = Math.max(
          structure.invisiblePaddingRuns,
          evidence.invisiblePaddingRuns,
        )
        structure.invisiblePaddingCharacters = Math.max(
          structure.invisiblePaddingCharacters,
          evidence.invisiblePaddingCharacters,
        )
        structure.longTrackingUrlCount = Math.max(
          structure.longTrackingUrlCount,
          evidence.longTrackingUrlCount,
        )
      }
      const contaminated = evidence.contaminated
      const strongResidue = strongPresentationResidue(original)
      if (hasVisibleText(original) && !contaminated && !strongResidue) {
        // A clean plain alternative remains Readable, while its HTML sibling can
        // supply an explicitly selected visual view. Malformed HTML cannot
        // prevent a valid plain message from opening.
        try {
          const visual = select(part, 'html')
          return plain.presentation &&
            visual.presentation?.formatted &&
            hasVisibleText(visual.text.join('\n\n'))
            ? {
                ...plain,
                presentation: {
                  ...plain.presentation,
                  formatted: visual.presentation.formatted,
                  formattedDefault:
                    alternativesAgree(original, visual.text.join('\n\n')) &&
                    materialFactsPreserved(original, visual.text.join('\n\n')),
                  links: visual.presentation.links,
                },
              }
            : plain
        } catch (error) {
          if (error instanceof ReaderError) return plain
          throw error
        }
      }
      let html: TextSelection
      try {
        html = select(part, 'html')
      } catch (error) {
        if (plain.text.length && error instanceof ReaderError)
          return {
            ...plain,
            presentation: plain.presentation
              ? { ...plain.presentation, reason: 'plain_html_unavailable' }
              : undefined,
          }
        throw error
      }
      const htmlText = html.text.join('\n\n')
      const htmlVisible = hasVisibleText(htmlText)
      const compatible =
        !hasVisibleText(original) ||
        (alternativesAgree(original, htmlText) &&
          materialFactsPreserved(original, htmlText))
      if (htmlVisible && compatible) {
        if (plain.presentation && html.presentation)
          return {
            ...html,
            presentation: {
              ...html.presentation,
              originalText: plain.presentation.originalText,
              originalFormat: plain.presentation.originalFormat,
              reason: contaminated
                ? 'contaminated_plain'
                : strongResidue
                  ? 'presentation_artifacts'
                  : 'html_fallback',
            },
          }
        return html
      }
      const cleaned = strongResidue
        ? cleanPresentationPlain(original)
        : original
      const reason =
        htmlVisible && !compatible
          ? 'plain_html_incomplete'
          : cleaned !== original
            ? 'plain_cleaned'
            : undefined
      return plain.text.length
        ? reason
          ? {
              ...plain,
              text: [cleaned],
              presentation: plain.presentation
                ? {
                    ...plain.presentation,
                    reason,
                    ...(html.presentation?.formatted
                      ? {
                          formatted: html.presentation.formatted,
                          formattedDefault: false,
                        }
                      : {}),
                  }
                : undefined,
            }
          : plain
        : { text: [], notices: [...plain.notices, ...html.notices] }
    }
    if (part.mime === 'multipart/related') {
      const start = /start\s*=\s*(?:"([^"]+)"|([^;\s]+))/i
        .exec(part.headers.get('content-type') ?? '')
        ?.slice(1)
        .find(Boolean)
      const main = start
        ? part.parts.find((child) => child.headers.get('content-id') === start)
        : part.parts[0]
      return main ? select(main, mode) : { text: [], notices: ['missing_body'] }
    }
    if (part.mime === 'multipart/mixed') {
      const selected = part.parts.map((child) => select(child, mode))
      const visualSections = selected.filter(
        (item) => item.presentation?.formatted,
      )
      const visual = visualSections.length === 1 ? visualSections[0] : undefined
      // Mixed siblings are additive, unlike alternative representations.
      const hasSeparateText = selected.some(
        (item) => item !== visual && item.text.some(hasVisibleText),
      )
      return {
        text: selected.flatMap((item) => item.text),
        notices: selected.flatMap((item) => item.notices),
        presentation: selected.some((item) => item.presentation)
          ? {
              originalText: selected
                .flatMap((item) =>
                  item.presentation ? [item.presentation.originalText] : [],
                )
                .join('\n\n'),
              originalFormat: 'mixed',
              readableSource: 'mixed',
              reason: 'mixed',
              links: mergeReaderLinks(
                selected.flatMap((item) => item.presentation?.links ?? []),
              ),
              ...(visual?.presentation?.formatted
                ? {
                    formatted: visual.presentation.formatted,
                    formattedDefault: hasSeparateText
                      ? false
                      : visual.presentation.formattedDefault,
                  }
                : {}),
            }
          : undefined,
      }
    }
    return { text: [], notices: ['unsupported_mime'] }
  }
  const selection = select(root)
  if (!selection.text.length && !selection.notices.length && attachments.length)
    selection.notices.push('attachments_only')
  const notices = [...new Set(selection.notices)]
  const text = selection.text.join('\n\n')
  const reply = {
    threadId:
      typeof value.threadId === 'string' &&
      /^[a-zA-Z0-9_-]{1,128}$/.test(value.threadId)
        ? value.threadId
        : '',
    messageId: root.headers.get('message-id')?.trim() ?? '',
    replyTo: root.headers.get('reply-to') ?? '',
  }
  const content: MessageContent = {
    status: selection.text.length
      ? notices.length
        ? 'partial'
        : text
          ? 'text'
          : 'empty'
      : notices.length
        ? 'unsupported'
        : 'empty',
    text,
    ...(selection.presentation ? { presentation: selection.presentation } : {}),
    notices,
    recipients: {
      to: root.headers.get('to') ?? '',
      cc: root.headers.get('cc') ?? '',
      bcc: root.headers.get('bcc') ?? '',
    },
    attachments,
    ...(reply.threadId || reply.messageId || reply.replyTo ? { reply } : {}),
  }
  if (structure) {
    structure.outcome = 'parsed'
    structure.selected = selection.presentation?.readableSource ?? 'none'
    structure.reason = selection.presentation?.reason ?? 'none'
    onStructure?.(Object.freeze({ ...structure }))
  }
  return content
}
