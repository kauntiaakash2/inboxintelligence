import { describe, expect, it } from 'vitest'
import { Buffer } from 'node:buffer'
import {
  decodeBase64Url,
  MIME_LIMITS,
  parseGmailContent,
} from '../features/reader/parseGmailContent'
import { ReaderError, safeReaderError } from '../features/reader/readerErrors'
import { encoded, fullMessage, plain } from './readerFixtures'
const parse = (payload: unknown) =>
  parseGmailContent(fullMessage('m', payload), 'm')
describe('bounded base64url and text decoding', () => {
  it('handles padded/unpadded base64url and Unicode without mojibake', () => {
    expect(
      new TextDecoder().decode(
        decodeBase64Url(encoded('नमस्ते ✉ café 日本語')),
      ),
    ).toBe('नमस्ते ✉ café 日本語')
    expect(new TextDecoder().decode(decodeBase64Url('YQ=='))).toBe('a')
    expect(decodeBase64Url('')).toHaveLength(0)
    expect(parse(plain('नमस्ते ✉ café 日本語')).text).toBe(
      'नमस्ते ✉ café 日本語',
    )
  })
  it.each(['a', 'a===', 'YQ=', 'YQ===', 'Y R==', 'YR==', '@@', '+w==', '/w=='])(
    'rejects malformed or noncanonical base64url %s',
    (value) => expect(() => decodeBase64Url(value)).toThrow(ReaderError),
  )
  it('bounds before decoding and rejects invalid bytes/charsets', () => {
    expect(() => decodeBase64Url('YQ', 0)).toThrow(/limits/)
    expect(() => parse({ ...plain(), body: { data: '_w' } })).toThrow(
      /encoding/,
    )
    expect(() =>
      parse({
        ...plain(),
        headers: [
          {
            name: 'Content-Type',
            value: 'text/plain; charset=unknown-charset',
          },
        ],
      }),
    ).toThrow(/encoding/)
    expect(() =>
      parse({
        ...plain(),
        headers: [{ name: 'Content-Type', value: 'text/plain; charset=ascii' }],
        body: { data: '_w' },
      }),
    ).toThrow(/encoding/)
  })
  it('supports explicit UTF-16 byte order', () => {
    expect(
      parse({
        ...plain(),
        headers: [
          { name: 'Content-Type', value: 'text/plain; charset="utf-16le"' },
        ],
        body: { data: Buffer.from('hello ✉', 'utf16le').toString('base64url') },
      }).text,
    ).toBe('hello ✉')
  })
})
describe('Gmail MIME selection and validation', () => {
  it('prefers plain text over HTML in nested alternatives and joins mixed body parts', () => {
    const result = parse({
      mimeType: 'multipart/mixed',
      parts: [
        {
          mimeType: 'multipart/alternative',
          parts: [
            {
              mimeType: 'text/html',
              body: { data: encoded('<script>bad()</script>') },
            },
            plain('First'),
          ],
        },
        plain('Second'),
        {
          mimeType: 'application/pdf',
          filename: 'synthetic.pdf',
          body: { attachmentId: 'private-part', size: 42 },
        },
      ],
    })
    expect(result).toMatchObject({
      status: 'text',
      text: 'First\n\nSecond',
      notices: [],
      attachments: [
        { filename: 'synthetic.pdf', mimeType: 'application/pdf', size: 42 },
      ],
    })
    expect(JSON.stringify(result)).not.toContain('private-part')
  })
  it('uses the related root, including declared start, instead of concatenating resources', () => {
    expect(
      parse({
        mimeType: 'multipart/related',
        parts: [plain('root'), plain('resource')],
      }).text,
    ).toBe('root')
    expect(
      parse({
        mimeType: 'multipart/related',
        headers: [
          { name: 'Content-Type', value: 'multipart/related; start="<root>"' },
        ],
        parts: [
          plain('resource'),
          {
            ...plain('selected'),
            headers: [{ name: 'Content-ID', value: '<root>' }],
          },
        ],
      }).text,
    ).toBe('selected')
    expect(
      parse({ mimeType: 'multipart/related', parts: [] }).notices,
    ).toContain('missing_body')
  })
  it('discloses attachment-only, missing and out-of-line bodies', () => {
    expect(
      parse({ ...plain(), body: { attachmentId: 'not-fetched', size: 12 } })
        .notices,
    ).toContain('out_of_line')
    expect(parse({ ...plain(), body: { size: 12 } }).notices).toContain(
      'missing_body',
    )
    expect(
      parse({
        mimeType: 'multipart/mixed',
        parts: [
          {
            ...plain('not body'),
            filename: 'attached.txt',
            body: { attachmentId: 'not-fetched', size: 12 },
          },
        ],
      }),
    ).toMatchObject({
      status: 'unsupported',
      text: '',
      notices: ['attachments_only'],
    })
    expect(parse({ ...plain(), body: { size: 0 } }).status).toBe('empty')
    expect(parse(plain('')).status).toBe('empty')
  })
  it('does not render an attached text file, even when bytes are inline', () => {
    expect(
      parse({
        mimeType: 'multipart/mixed',
        parts: [
          plain('Body'),
          {
            ...plain('Private attachment bytes'),
            headers: [
              { name: 'Content-Disposition', value: 'attachment; filename=x' },
            ],
          },
        ],
      }).text,
    ).toBe('Body')
  })
  it('marks incomplete mixed content as partial and unsupported MIME as unsupported', () => {
    expect(
      parse({
        mimeType: 'multipart/mixed',
        parts: [
          plain('Available'),
          {
            mimeType: 'text/html',
            body: { attachmentId: 'missing', size: 100 },
          },
        ],
      }),
    ).toMatchObject({
      status: 'partial',
      text: 'Available',
      notices: ['out_of_line'],
    })
    expect(
      parse({ mimeType: 'multipart/encrypted', parts: [] }).notices,
    ).toContain('unsupported_mime')
  })
  it('returns recipients as bounded untrusted text and malicious body unchanged', () => {
    const attack =
      '<script>globalThis.stolen=true</script>\n<img src=https://tracker.invalid/x onerror=alert(1)>\njavascript:alert(1)'
    const result = parse({
      ...plain(attack),
      headers: [
        { name: 'To', value: 'Synthetic Recipient <recipient@example.test>' },
        { name: 'Cc', value: 'Other <other@example.test>' },
      ],
    })
    expect(result.text).toBe(attack)
    expect(result.recipients.to).toContain('recipient@example.test')
  })
  it.each([
    null,
    {},
    [],
    { mimeType: 'invalid' },
    { mimeType: 'text/plain', body: { data: 12 } },
    { mimeType: 'text/plain', parts: {} },
    { mimeType: 'text/plain', headers: [{}] },
    { mimeType: 'text/plain', body: { size: -1 } },
    { mimeType: 'text/plain', filename: 12 },
  ])('rejects malformed MIME %j', (payload) =>
    expect(() => parse(payload)).toThrow(ReaderError),
  )
  it('rejects ID mismatch and oversized headers/parts/depth/text', () => {
    expect(() => parseGmailContent(fullMessage('other'), 'm')).toThrow(
      ReaderError,
    )
    expect(() =>
      parse({
        ...plain(),
        headers: [
          { name: 'To', value: 'x'.repeat(MIME_LIMITS.headerLength + 1) },
        ],
      }),
    ).toThrow(ReaderError)
    expect(() =>
      parse({
        mimeType: 'multipart/mixed',
        parts: Array.from({ length: MIME_LIMITS.parts + 1 }, () => plain()),
      }),
    ).toThrow(ReaderError)
    let nested: unknown = plain()
    for (let i = 0; i < MIME_LIMITS.depth + 1; i++)
      nested = { mimeType: 'multipart/mixed', parts: [nested] }
    expect(() => parse(nested)).toThrow(/limits/)
    expect(() =>
      parse(plain('x'.repeat(MIME_LIMITS.decodedBytes + 1))),
    ).toThrow(/limits/)
    expect(() =>
      parse({
        mimeType: 'multipart/mixed',
        parts: [plain('x'.repeat(MIME_LIMITS.decodedBytes)), plain('over')],
      }),
    ).toThrow(/limits/)
  })
  it('keeps error messages content-free', () =>
    expect(safeReaderError(new Error('private subject'))).not.toContain(
      'private subject',
    ))
})

it('supports common legacy charsets and treats filename disposition parameters as file parts', () => {
  expect(
    parseGmailContent(
      fullMessage('m', {
        ...plain(),
        headers: [
          { name: 'Content-Type', value: 'text/plain; charset=windows-1252' },
        ],
        body: {
          data: Buffer.from([0x93, 0x63, 0x61, 0x66, 0xe9, 0x94]).toString(
            'base64url',
          ),
        },
      }),
      'm',
    ).text,
  ).toBe('“café”')
  for (const disposition of [
    'attachment ; filename=x',
    "inline; filename*=utf-8''x",
  ]) {
    const result = parseGmailContent(
      fullMessage('m', {
        ...plain('Not the body'),
        headers: [{ name: 'Content-Disposition', value: disposition }],
      }),
      'm',
    )
    expect(result.text).toBe('')
    expect(result.attachments).toHaveLength(1)
  }
})
it('enforces header and attachment-count limits', () => {
  expect(() =>
    parseGmailContent(
      fullMessage('m', {
        ...plain(),
        headers: Array.from({ length: MIME_LIMITS.headers + 1 }, () => ({
          name: 'X-Synthetic',
          value: 'x',
        })),
      }),
      'm',
    ),
  ).toThrow(ReaderError)
  expect(() =>
    parseGmailContent(
      fullMessage('m', {
        mimeType: 'multipart/mixed',
        parts: Array.from({ length: MIME_LIMITS.attachments + 1 }, () => ({
          mimeType: 'application/pdf',
          filename: 'fixture.pdf',
          body: { size: 0 },
        })),
      }),
      'm',
    ),
  ).toThrow(/limits/)
})

describe('HTML-only readable fallback', () => {
  const html = `<!doctype html><html><head><style>.offer{color:red}.tracking{display:none}</style></head>
    <body><h1>Learn something new</h1><p>नमस्ते, café! Improve your skills.</p>
    <p><a href="https://tracker.invalid/click?token=${'x'.repeat(300)}">Explore courses</a></p>
    <ul><li>Start a course</li><li>Learn at your pace</li></ul>
    <p><a href="https://tracker.invalid/click">https://tracker.invalid/${'y'.repeat(300)}</a></p>
    <script>globalThis.readerAttack = true</script>
    <img src="https://tracker.invalid/open" onerror="alert(1)">
    <form action="https://tracker.invalid/send"><input value="secret"></form>
    <iframe src="https://tracker.invalid/frame"></iframe></body></html>`
  it('extracts paragraphs and list items without CSS, scripts, resources or tracking URLs', () => {
    const result = parse({
      mimeType: 'text/html',
      body: { data: encoded(html) },
    })
    expect(result.status).toBe('text')
    expect(result.text).toContain('Learn something new\n\nनमस्ते, café!')
    expect(result.text).toContain('Explore courses')
    expect(result.text).toContain('• Start a course')
    expect(result.text).toContain('• Learn at your pace')
    expect(result.text).toContain('Link to tracker.invalid')
    expect(result.text).not.toMatch(
      /\.offer|readerAttack|token=|secret|iframe|onerror/,
    )
  })
  it('prefers genuine plain text even when HTML appears first', () => {
    const result = parse({
      mimeType: 'multipart/alternative',
      parts: [
        { mimeType: 'text/html', body: { data: encoded(html) } },
        plain('Genuine plain text\n\nSecond paragraph.'),
      ],
    })
    expect(result.text).toBe('Genuine plain text\n\nSecond paragraph.')
  })
  it('rejects excessive HTML tree depth instead of silently truncating', () => {
    const nested = '<div>'.repeat(110) + 'Private end' + '</div>'.repeat(110)
    expect(() =>
      parse({ mimeType: 'text/html', body: { data: encoded(nested) } }),
    ).toThrow(/limits/)
  })
  it('uses HTML when plain body is out of line, and keeps malformed HTML inert', () => {
    const result = parse({
      mimeType: 'multipart/alternative',
      parts: [
        { ...plain(), body: { attachmentId: 'unfetched', size: 12 } },
        {
          mimeType: 'text/html',
          body: {
            data: encoded('<p>Safe <b>copy<script>bad()</script></b><p>Next'),
          },
        },
      ],
    })
    expect(result.text).toBe('Safe copy\n\nNext')
    expect(result.notices).toEqual([])
  })
})
