import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { formatEmailHtml } from '../features/reader/formattedEmail'
import { parseGmailContent } from '../features/reader/parseGmailContent'
import { ReaderBody } from '../features/reader/ReaderBody'
import { encoded, fullMessage, plain } from './readerFixtures'

const html = `<html><head><style>.offer { color:red }</style></head><body>
  <div style="display:none">Private preheader</div>
  <table align="center" width="600" cellpadding="12" cellspacing="0" style="text-align:center;background-color:#fafafa">
    <tr><td><h1>Learning offer</h1><p>₹1,499 until 30 November</p>
    <a href="https://example.test/offer?source=synthetic">Explore courses</a>
    <img src="https://images.example.test/banner.png" alt="Course banner" width="600">
    <img src="https://images.example.test/open" width="1" height="1">
    <p><a href="javascript:alert(1)">Unsafe link</a></p>
    <p>Unsubscribe information remains visible.</p></td></tr></table>
  <script>globalThis.readerAttack=true</script>
  <iframe src="https://example.test/frame"></iframe>
  <form action="https://example.test/post"><input value="secret"></form>
</body></html>`

describe('isolated formatted email document', () => {
  it('preserves table alignment and meaningful content while removing active markup', () => {
    const formatted = formatEmailHtml(html)
    expect(formatted.blockedDocument).toContain('align="center"')
    expect(formatted.blockedDocument).toContain('cellpadding="12"')
    expect(formatted.blockedDocument).toContain('text-align:center')
    expect(formatted.blockedDocument).toContain('₹1,499 until 30 November')
    expect(formatted.blockedDocument).toContain('Unsubscribe information')
    expect(formatted.blockedDocument).toContain(
      'href="https://example.test/offer?source=synthetic"',
    )
    expect(formatted.blockedDocument).toContain('target="_blank"')
    expect(formatted.blockedDocument).not.toMatch(
      /Private preheader|readerAttack|<iframe|<form|<input|href="javascript:|images\.example\.test/,
    )
    expect(formatted.blockedDocument).toContain('<span>Unsafe link</span>')
    expect(formatted.remoteImages).toBe(1)
    expect(formatted.imageDocument).toContain(
      'src="https://images.example.test/banner.png"',
    )
    expect(formatted.imageDocument).toContain('width="600"')
    expect(formatted.imageDocument).not.toContain('images.example.test/open')
  })

  it('blocks CSS resource URLs, event handlers and invisible padding without erasing technical text', () => {
    const formatted = formatEmailHtml(
      `<p style="text-align:right;background-image:url(https://example.test/pixel)" onclick="alert(1)">body { color: red; } नमस्ते ₹999</p><p>${'\u200b'.repeat(90)}</p>`,
    )
    expect(formatted.blockedDocument).toContain('text-align:right')
    expect(formatted.blockedDocument).toContain(
      'body { color: red; } नमस्ते ₹999',
    )
    expect(formatted.blockedDocument).not.toMatch(
      /background-image|onclick|\u200b/,
    )
  })

  it('bounds generated document expansion after HTML escaping', () => {
    expect(() => formatEmailHtml(`<p>${'&'.repeat(430_000)}</p>`)).toThrow(
      /limits/,
    )
  })

  it('counts UTF-8 bytes and wrapper markup when enforcing the document cap', () => {
    const source = '<p>' + '₹'.repeat(240_000) + '&'.repeat(275_300) + '</p>'
    expect(new TextEncoder().encode(source).byteLength).toBeLessThanOrEqual(
      1024 * 1024,
    )
    expect(() => formatEmailHtml(source)).toThrow(/limits/)
  })

  it('keeps bounded legacy layout attributes and rejects oversized or resource-bearing values', () => {
    const formatted = formatEmailHtml(
      `<table cellpadding="40" cellspacing="0" border="2"><tr><td><font color="#123abc" face="Arial, sans-serif" size="3">Terms apply</font><font color="url(https://bad.test/x)" size="99">Safe words</font></td></tr></table><img src="https://images.example.test/banner.png" width="999999" height="80" alt="Banner">`,
    )
    expect(formatted.blockedDocument).toContain('cellpadding="40"')
    expect(formatted.blockedDocument).toContain('cellspacing="0"')
    expect(formatted.blockedDocument).toContain('border="2"')
    expect(formatted.blockedDocument).toContain('oklch(from #123abc')
    expect(formatted.blockedDocument).toContain('face="Arial, sans-serif"')
    expect(formatted.blockedDocument).toContain('size="3"')
    expect(formatted.blockedDocument).not.toMatch(/color="url|size="99"/)
    expect(formatted.imageDocument).toContain('height="80"')
    expect(formatted.imageDocument).not.toContain('width="999999"')
  })

  it('offers formatted mode for an HTML alternative while retaining exact plain and Original text', async () => {
    const source =
      'Learning offer\n\n₹1,499 until 30 November\n\nUnsubscribe information remains visible.'
    const content = parseGmailContent(
      fullMessage('m', {
        mimeType: 'multipart/alternative',
        parts: [
          plain(source),
          { mimeType: 'text/html', body: { data: encoded(html) } },
        ],
      }),
      'm',
    )
    expect(content.text).toBe(source)
    expect(content.presentation?.originalText).toBe(source)
    const user = userEvent.setup()
    const fetcher = vi.spyOn(globalThis, 'fetch')
    try {
      render(<ReaderBody state={{ status: 'ready', content }} />)
      const view = screen.getByRole('combobox', { name: 'Message text view' })
      expect(view).toHaveValue('formatted')
      const frame = screen.getByTitle('Formatted email content')
      expect(frame).toHaveAttribute(
        'sandbox',
        'allow-popups allow-popups-to-escape-sandbox',
      )
      expect(frame.getAttribute('srcdoc')).not.toContain('images.example.test')
      await user.click(
        screen.getByRole('button', { name: /Load remote images/ }),
      )
      expect(frame.getAttribute('srcdoc')).toContain(
        'images.example.test/banner.png',
      )
      await user.selectOptions(view, 'original')
      expect(document.querySelector('.reader-text')?.textContent).toBe(source)
      expect(fetcher).not.toHaveBeenCalled()
    } finally {
      fetcher.mockRestore()
    }
  })

  it('keeps a malformed optional HTML alternative from replacing readable plain text', () => {
    const content = parseGmailContent(
      fullMessage('m', {
        mimeType: 'multipart/alternative',
        parts: [
          plain('Plain remains'),
          { mimeType: 'text/html', body: { data: '@@' } },
        ],
      }),
      'm',
    )
    expect(content.text).toBe('Plain remains')
    expect(content.presentation?.formatted).toBeUndefined()
  })

  it('does not default to HTML when its alternative omits a material price', async () => {
    const content = parseGmailContent(
      fullMessage('m', {
        mimeType: 'multipart/alternative',
        parts: [
          plain(
            'Learning offer costs ₹1,499 until 30 November. Unsubscribe information remains visible.',
          ),
          {
            mimeType: 'text/html',
            body: {
              data: encoded(
                '<h1>Learning offer</h1><p>Continue until 30 November. Unsubscribe information remains visible.</p>',
              ),
            },
          },
        ],
      }),
      'm',
    )
    expect(content.presentation?.formatted).toBeDefined()
    expect(content.presentation?.formattedDefault).toBe(false)
    const user = userEvent.setup()
    render(<ReaderBody state={{ status: 'ready', content }} />)
    const view = screen.getByRole('combobox', { name: 'Message text view' })
    expect(view).toHaveValue('readable')
    await user.selectOptions(view, 'formatted')
    expect(screen.getByRole('status')).toHaveTextContent(/may omit information/)
  })

  it('keeps a separate deadline visible when only one mixed section has HTML', () => {
    const content = parseGmailContent(
      fullMessage('m', {
        mimeType: 'multipart/mixed',
        parts: [
          plain('Reply by 15 June'),
          {
            mimeType: 'text/html',
            body: {
              data: encoded(
                '<p>Schedule <a href="https://example.test/schedule">Details</a></p>',
              ),
            },
          },
        ],
      }),
      'm',
    )
    expect(content.presentation?.formatted).toBeDefined()
    expect(content.presentation?.links).toHaveLength(1)
    render(<ReaderBody state={{ status: 'ready', content }} />)
    expect(
      screen.getByRole('combobox', { name: 'Message text view' }),
    ).toHaveValue('readable')
    expect(screen.getByText(/Reply by 15 June/)).toBeVisible()
  })

  it('explains an image-only HTML message without discarding its formatted view', () => {
    const content = parseGmailContent(
      fullMessage('m', {
        mimeType: 'text/html',
        body: {
          data: encoded('<img src="https://images.example.test/only.png">'),
        },
      }),
      'm',
    )
    expect(content.status).toBe('empty')
    render(<ReaderBody state={{ status: 'ready', content }} />)
    expect(screen.getByTitle('Formatted email content')).toBeInTheDocument()
    expect(screen.getByText(/No text was extracted/)).toBeVisible()
    expect(
      screen.getByRole('button', { name: /Load remote images/ }),
    ).toBeVisible()
  })
})
