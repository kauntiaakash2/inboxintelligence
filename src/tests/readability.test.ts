import { describe, expect, it } from 'vitest'
import {
  parseGmailContent,
  MIME_LIMITS,
} from '../features/reader/parseGmailContent'
import { extractReadableHtml } from '../features/reader/htmlToReadableText'
import { plainTextEvidence } from '../features/reader/textQuality'
import { inspectableDestination } from '../features/reader/readerLinks'
import {
  emptyReaderStructure,
  serializeReaderStructure,
} from '../features/reader/readerStructure'
import { fullMessage, encoded, plain } from './readerFixtures'
import {
  marketingMime,
  marketingPlain,
  marketingHtml,
  marketingUrl,
} from './marketingFixture'
const parse = (payload: unknown) =>
  parseGmailContent(fullMessage('synthetic', payload), 'synthetic')
const html = (source: string) => ({
  mimeType: 'text/html',
  body: { data: encoded(source) },
})
describe('reversible MIME alternative quality selection', () => {
  it.each([
    [false, false, false],
    [true, false, false],
    [false, true, false],
    [false, false, true],
    [true, true, false],
    [true, false, true],
    [false, true, true],
    [true, true, true],
  ])(
    'keeps the conservative boundary for CSS=%s padding=%s tracking=%s',
    (css, padding, tracking) => {
      const source = [
        'A substantive technical or promotional message.',
        css
          ? '.offer { color: red; font-size: 12px; }\n.box { display: block; padding: 1px; }'
          : '',
        padding ? '\u200b'.repeat(96) : '',
        tracking ? `${marketingUrl}\n${marketingUrl}` : '',
      ].join('\n')
      const evidence = plainTextEvidence(source)
      expect(evidence.contaminated).toBe(css && padding && tracking)
      const content = parse({
        mimeType: 'multipart/alternative',
        parts: [
          plain(source),
          html('<h2>Substantive promotional message</h2>'),
        ],
      })
      expect(content.presentation?.readableSource).toBe(
        css && padding && tracking ? 'html' : 'plain',
      )
    },
  )
  it('reports only allowlisted structure and counts without source content', () => {
    const records: unknown[] = []
    parseGmailContent(
      fullMessage('synthetic', marketingMime()),
      'synthetic',
      (record) => records.push(record),
    )
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({
      outcome: 'parsed',
      plainCandidates: 1,
      htmlCandidates: 1,
      selected: 'html',
      reason: 'contaminated_plain',
    })
    expect(JSON.stringify(records)).not.toMatch(
      /Build your next skill|example\.test|token=|synthetic"/,
    )
  })
  it('prefers a matching HTML alternative when heavy CSS and invisible padding occur without recognized tracking keys', () => {
    const source = marketingPlain.replaceAll(
      marketingUrl,
      `https://click.example.test/course?campaign_ref=${'q'.repeat(240)}`,
    )
    const content = parse({
      mimeType: 'multipart/alternative',
      parts: [plain(source), html(marketingHtml)],
    })
    expect(content.presentation?.readableSource).toBe('html')
    expect(content.presentation?.originalText).toBe(source)
    expect(content.text).toContain('₹1,499')
    expect(content.text).not.toContain('.email-table')
  })
  it('makes strong presentation residue readable without an HTML alternative while preserving Original', () => {
    const source = marketingPlain.replaceAll(
      marketingUrl,
      `https://click.example.test/course?campaign_ref=${'q'.repeat(240)}`,
    )
    const content = parse(plain(source))
    expect(content.text).not.toContain('.email-table')
    expect(content.text).not.toContain('campaign_ref=')
    expect(content.text).toContain('₹1,499')
    expect(content.text).toContain('Terms apply. Unsubscribe.')
    expect(content.presentation?.originalText).toBe(source)
  })
  it('preserves genuine technical CSS, long URLs and shaping characters with a matching HTML option', () => {
    const source = `CSS tutorial\n\`\`\`css\n.offer { color: red; font-size: 12px; }\n.box { display: block; padding: 1px; }\n\`\`\`\n${'\u200b'.repeat(128)}\nhttps://docs.example.test/${'a'.repeat(200)}\nमी\u200cरूम 👩\u200d💻`
    const content = parse({
      mimeType: 'multipart/alternative',
      parts: [plain(source), html('<p>CSS tutorial: code and URLs</p>')],
    })
    expect(content.text).toBe(source)
    expect(content.presentation?.reason).toBe('plain_preferred')
  })
  it('keeps source intact below the strong padding boundary and cleans at the boundary', () => {
    const source =
      '.offer { color: red; font-size: 12px; }\n.box { display: block; padding: 1px; }\n'
    expect(
      parse(plain(source + '\u200b'.repeat(127) + '\nTerms apply.')).text,
    ).toContain('.offer')
    const content = parse(
      plain(source + '\u200b'.repeat(128) + '\nTerms apply.'),
    )
    expect(content.text).not.toContain('.offer')
    expect(content.text).toContain('Terms apply.')
    expect(content.presentation?.originalText).toContain('.offer')
  })
  it('does not replace strong plain text with unrelated HTML and handles out-of-line HTML', () => {
    const source = marketingPlain.replaceAll(
      marketingUrl,
      `https://click.example.test/course?campaign_ref=${'q'.repeat(240)}`,
    )
    const unrelated = parse({
      mimeType: 'multipart/alternative',
      parts: [
        plain(source),
        html(
          '<p>This alternate document has unrelated content with no shared meaning.</p>',
        ),
      ],
    })
    expect(unrelated.presentation?.readableSource).toBe('plain')
    expect(unrelated.presentation?.originalText).toBe(source)
    const outOfLine = parse({
      mimeType: 'multipart/alternative',
      parts: [
        plain(source),
        { mimeType: 'text/html', body: { attachmentId: 'synthetic' } },
      ],
    })
    expect(outOfLine.text).not.toContain('.email-table')
    expect(outOfLine.presentation?.originalText).toBe(source)
  })
  it.each([
    ['price omitted', 'Price ₹1,499.', ''],
    ['price changed', 'Price ₹1,499.', 'Price ₹1,4990.'],
    ['deadline omitted', 'Deadline 30 November.', ''],
    [
      'numerical condition changed',
      'Cancel within 7 days.',
      'Cancel within 14 days.',
    ],
    ['unsubscribe omitted', 'Unsubscribe.', ''],
    ['legal condition changed', 'No refunds.', 'Refunds.'],
  ])('keeps material plain facts when HTML has %s', (_, claim, replacement) => {
    const source = [
      '.offer { color: red; font-size: 12px; }',
      '.box { display: block; padding: 1px; }',
      '\u200b'.repeat(128),
      'Summer course offer. ' + claim + ' Terms apply.',
    ].join('\n')
    const htmlSource =
      '<h2>Summer course offer</h2><p>' + replacement + ' Terms apply.</p>'
    const content = parse({
      mimeType: 'multipart/alternative',
      parts: [plain(source), html(htmlSource)],
    })
    expect(content.presentation?.readableSource).toBe('plain')
    expect(content.presentation?.reason).toBe('plain_html_incomplete')
    expect(content.presentation?.originalText).toBe(source)
    expect(content.text).toContain(claim)
  })
  it('selects a valid alternative that retains explicit price, date, conditions and unsubscribe', () => {
    const source = [
      '.offer { color: red; font-size: 12px; }',
      '.box { display: block; padding: 1px; }',
      '\u200b'.repeat(128),
      'Summer course offer. Price ₹1,499. Deadline 30 November. Cancel within 7 days. No refunds. Terms apply. Unsubscribe.',
    ].join('\n')
    const alternative =
      '<h2>Summer course offer</h2><p>Price ₹1,499. Deadline 30 November.</p><p>Cancel within 7 days. No refunds. Terms apply. Unsubscribe.</p>'
    const content = parse({
      mimeType: 'multipart/alternative',
      parts: [plain(source), html(alternative)],
    })
    expect(content.presentation?.readableSource).toBe('html')
    expect(content.presentation?.originalText).toBe(source)
    expect(content.text).toContain('₹1,499')
    expect(content.text).toContain('30 November')
    expect(content.text).toContain('Unsubscribe')
  })
  it('does not let the original all-three-signal path discard material facts', () => {
    const content = parse({
      mimeType: 'multipart/alternative',
      parts: [
        plain(marketingPlain),
        html(
          '<h2>Build your next skill</h2><p>Explore courses and a learning plan.</p>',
        ),
      ],
    })
    expect(plainTextEvidence(marketingPlain).contaminated).toBe(true)
    expect(content.presentation?.readableSource).toBe('plain')
    expect(content.presentation?.reason).toBe('plain_html_incomplete')
    expect(content.presentation?.originalText).toBe(marketingPlain)
    expect(content.text).toContain('₹1,499')
    expect(content.text).toContain('30 November')
    expect(content.text).toContain('Unsubscribe')
  })
  it('serializes a strict diagnostic clipboard allowlist even with malformed runtime fields', () => {
    const record = {
      ...emptyReaderStructure(),
      httpStatus: 200,
      outcome: 'parsed',
      extraBody: marketingPlain,
      selected: marketingUrl,
    } as unknown as ReturnType<typeof emptyReaderStructure>
    const copied = serializeReaderStructure(record)
    expect(copied).not.toMatch(
      /extraBody|Build your next skill|example\.test|token=/,
    )
    expect(JSON.parse(copied)).toMatchObject({
      outcome: 'parsed',
      httpStatus: 200,
      selected: 'none',
    })
  })
  it('selects structured HTML only with all three contamination signals; original stays exact', () => {
    expect(plainTextEvidence(marketingPlain)).toMatchObject({
      padding: true,
      stylesheet: true,
      tracking: true,
      contaminated: true,
    })
    const payload = marketingMime()
    const before = JSON.stringify(payload)
    const content = parse(payload)
    expect(content.presentation).toMatchObject({
      reason: 'contaminated_plain',
      readableSource: 'html',
      originalFormat: 'plain',
      originalText: marketingPlain,
    })
    expect(content.text).not.toMatch(
      /\.offer|email-table|(?:[\u200b\u200c]|\u034f)|token=|utm_campaign|Hidden|Tracking pixel/,
    )
    expect(content.text).toContain('Plan | Price\nLearning plan | ₹1,499')
    expect(content.text).toContain('Offer ends 30 November.')
    expect(content.text).toContain(
      '• Learn at your pace\n• Keep access to your notes',
    )
    expect(content.text.match(/Explore courses/g)).toHaveLength(1)
    expect(content.text).toContain(
      'Terms apply. Prices include applicable taxes.',
    )
    expect(content.text).toContain('Unsubscribe')
    expect(JSON.stringify(payload)).toBe(before)
    expect(content.presentation?.links).toContainEqual({
      label: 'Explore courses',
      destination: marketingUrl,
    })
  })
  it.each([
    'Hello!\n\nPlease review https://docs.example.test/reference?query=normal.\nThank you.',
    '.card { color: red; font-size: 14px; }\n.button { display: block; padding: 1px; }\nCSS tutorial: here are two rules.',
    `A real technical URL: https://docs.example.test/${'a'.repeat(400)}`,
    'नमस्ते! ₹1,499 — 30 November. فارسی می\u200cروم. 👩\u200d💻',
  ])('keeps genuine plaintext and normal URLs unchanged: %s', (text) => {
    const content = parse({
      mimeType: 'multipart/alternative',
      parts: [html(marketingHtml), plain(text)],
    })
    expect(content.text).toBe(text)
    expect(content.presentation?.reason).toBe('plain_preferred')
  })
  it('does not treat fenced CSS teaching examples as stylesheet residue, even with other signals', () => {
    const text =
      'CSS tutorial\n```css\n.offer { color: red; font-size: 12px; }\n.box { display: block; padding: 1px; }\n```\n' +
      '\u200b'.repeat(150) +
      `\nReference ${marketingUrl}\nAnother ${marketingUrl}`
    expect(plainTextEvidence(text).contaminated).toBe(false)
    expect(
      parse({
        mimeType: 'multipart/alternative',
        parts: [plain(text), html('<p>Different alternative</p>')],
      }).text,
    ).toBe(text)
  })
  it('cleans only strong presentation residue when no usable HTML exists, retaining Original', () => {
    expect(parse(plain(marketingPlain)).presentation?.originalText).toBe(
      marketingPlain,
    )
    const content = parse({
      mimeType: 'multipart/alternative',
      parts: [
        plain(marketingPlain),
        html('<style>.only {display:none}</style>'),
      ],
    })
    expect(content.text).not.toContain('.email-table')
    expect(content.presentation?.originalText).toBe(marketingPlain)
  })
  it('keeps valid plain text if HTML exceeds remaining shared bounds, rather than raising the budget', () => {
    const content = parse({
      mimeType: 'multipart/alternative',
      parts: [
        plain(marketingPlain),
        html('x'.repeat(MIME_LIMITS.decodedBytes)),
      ],
    })
    expect(content.text).toBe(marketingPlain)
    expect(content.presentation?.reason).toBe('plain_html_unavailable')
    expect(() => parse(html('x'.repeat(MIME_LIMITS.decodedBytes + 1)))).toThrow(
      /limits/,
    )
  })
  it('finds alternatives through related/mixed wrappers and retains originals', () => {
    const content = parse({
      mimeType: 'multipart/alternative',
      parts: [
        {
          mimeType: 'multipart/related',
          parts: [html(marketingHtml)],
        },
        { mimeType: 'multipart/mixed', parts: [plain(marketingPlain)] },
      ],
    })
    expect(content.text).toContain('₹1,499')
    expect(content.presentation?.readableSource).toBe('html')
    expect(content.presentation?.originalText).toBe(marketingPlain)
  })
  it('uses HTML for empty/formatting-only plaintext without classifying it as contaminated', () => {
    const content = parse({
      mimeType: 'multipart/alternative',
      parts: [plain('\u200b'.repeat(150)), html('<p>Readable body</p>')],
    })
    expect(content.text).toBe('Readable body')
    expect(content.presentation?.reason).toBe('html_fallback')
  })
})
describe('structured, inert HTML extraction', () => {
  it('omits head/styles/hidden preheaders/padding but keeps content and safe link labels', () => {
    const result = extractReadableHtml(marketingHtml)
    expect(result.text).not.toMatch(
      /Hidden|\.offer|pixel|token=|(?:\u200b|\u034f)/,
    )
    expect(result.text).toContain('नमस्ते!')
    expect(result.text).toContain('₹1,499')
    expect(
      result.links.find((link) => link.label === 'Suspicious offer')
        ?.destination,
    ).toBeNull()
  })
  it('preserves technical code indentation, normal URLs, and meaningful language shaping', () => {
    const source =
      '<h2>CSS tutorial</h2><pre><code>  .offer { color: red; }\n    .box { display: block; }</code></pre><p>می\u200cروم 👩\u200d💻</p><p>https://docs.example.test/reference</p>'
    const text = extractReadableHtml(source).text
    expect(text).toContain(
      '  .offer { color: red; }\n    .box { display: block; }',
    )
    expect(text).toContain('می\u200cروم 👩\u200d💻')
    expect(text).toContain('https://docs.example.test/reference')
  })
  it('preserves nested table data, ordered lists and nonadjacent calls to action', () => {
    const result = extractReadableHtml(
      '<table role="presentation"><tr><td><table><tr><th>Plan</th><th>Price</th></tr><tr><td>Pro</td><td>₹999</td></tr></table></td></tr></table><ol><li>Choose</li><li>Confirm</li></ol><p><a href="https://a.example.test">Enroll</a></p><p>Different section</p><p><a href="https://a.example.test">Enroll</a></p>',
    )
    expect(result.text).toContain('Plan | Price\nPro | ₹999')
    expect(result.text).toContain('1. Choose\n2. Confirm')
    expect(result.text.match(/Enroll/g)).toHaveLength(2)
  })
  it('compacts only long bare anchor labels; full source and destinations remain available', () => {
    const source = `<p><a href="${marketingUrl}">${marketingUrl}</a></p><p><a href="${marketingUrl}">Explore courses</a></p>`
    const content = parse(html(source))
    expect(content.text).toContain('Link to click.example.test')
    expect(content.text).toContain('Explore courses')
    expect(content.text).not.toContain('token=')
    expect(content.presentation?.originalText).toBe(source)
    expect(content.presentation?.links[0]?.destination).toBe(marketingUrl)
  })
  it('keeps malicious originals inert and rejects excessive HTML depth/link counts', () => {
    const source =
      '<script>steal()</script><p onmouseover="steal()">Safe <a href="javascript:steal()">label</a></p><iframe src="https://pixel.example.test">bad</iframe>'
    const content = parse(html(source))
    expect(content.text).toBe('Safe label')
    expect(content.presentation?.originalText).toBe(source)
    expect(() =>
      extractReadableHtml('<div>'.repeat(110) + 'end' + '</div>'.repeat(110)),
    ).toThrow(/limits/)
    expect(() =>
      extractReadableHtml(
        Array.from(
          { length: 201 },
          (_, i) => `<a href="https://link.example.test/${i}">Link ${i}</a>`,
        ).join(''),
      ),
    ).toThrow(/limits/)
  })
  it.each([
    'javascript:alert(1)',
    'data:text/html,hi',
    'file:///etc/passwd',
    'mailto:person@example.test',
    'https://user:password@example.test',
    '/relative',
    'https://example.test/\nattack',
  ])('blocks unsafe/unsupported destinations: %s', (href) =>
    expect(inspectableDestination(href)).toBeNull(),
  )
  it('accepts explicit HTTP/HTTPS destinations without opening them', () =>
    expect(inspectableDestination('https://example.test/path?q=1')).toBe(
      'https://example.test/path?q=1',
    ))
})
it.each([
  'display:none!important',
  'visibility:hidden',
  'opacity:0',
  'max-height:0;overflow:hidden',
  'mso-hide:all',
])(
  'omits explicitly hidden preheaders using %s without dropping zero prices',
  (style) => {
    const result = extractReadableHtml(
      `<div style="${style}">Hidden preheader</div><p>Price ₹0</p><p>Unsubscribe information</p>`,
    )
    expect(result.text).not.toContain('Hidden preheader')
    expect(result.text).toContain('Price ₹0')
    expect(result.text).toContain('Unsubscribe information')
  },
)
it('retains inert CTA button text and meaningful picture alt text without loading images', () => {
  expect(
    extractReadableHtml(
      '<button>Enroll now</button><picture><img alt="Learning plan ₹999" src="https://pixel.example.test/banner"></picture>',
    ).text,
  ).toContain('Enroll nowLearning plan ₹999')
})
it('rejects normalized destinations exceeding the link bound and excessive HTML node counts', () => {
  expect(
    inspectableDestination('https://example.test/' + '₹'.repeat(1500)),
  ).toBeNull()
  expect(() => extractReadableHtml('<span>x</span>'.repeat(20_001))).toThrow(
    /limits/,
  )
})
