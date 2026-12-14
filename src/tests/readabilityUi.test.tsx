import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi } from 'vitest'
import {
  ReaderBody,
  ReaderStructuralPanel,
} from '../features/reader/ReaderBody'
import { emptyReaderStructure } from '../features/reader/readerStructure'
import { parseGmailContent } from '../features/reader/parseGmailContent'
import { fullMessage, encoded } from './readerFixtures'
import { marketingMime, marketingPlain, marketingUrl } from './marketingFixture'
function displayedText() {
  return document.querySelector('.reader-text')?.textContent
}
describe('reversible readable presentation', () => {
  it('defaults to readable, switches to faithful original, and restores readability without another request', async () => {
    const user = userEvent.setup()
    const request = vi.spyOn(globalThis, 'fetch')
    try {
      render(
        <ReaderBody
          state={{
            status: 'ready',
            content: parseGmailContent(
              fullMessage('synthetic', marketingMime()),
              'synthetic',
            ),
          }}
        />,
      )
      const control = screen.getByRole('combobox', {
        name: 'Message text view',
      })
      expect(control).toHaveValue('formatted')
      expect(screen.getByTitle('Formatted email content')).toHaveAttribute(
        'sandbox',
        'allow-popups allow-popups-to-escape-sandbox',
      )
      await user.selectOptions(control, 'readable')
      expect(displayedText()).not.toContain('.offer')
      await user.selectOptions(control, 'original')
      expect(displayedText()).toBe(marketingPlain)
      await user.selectOptions(control, 'readable')
      expect(displayedText()).toContain('₹1,499')
      expect(request).not.toHaveBeenCalled()
    } finally {
      request.mockRestore()
    }
  })
  it('shows destinations only after explicit inspection and never creates navigation links', async () => {
    const user = userEvent.setup()
    render(
      <ReaderBody
        state={{
          status: 'ready',
          content: parseGmailContent(
            fullMessage('synthetic', marketingMime()),
            'synthetic',
          ),
        }}
      />,
    )
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Message text view' }),
      'readable',
    )
    await user.click(screen.getByText('Inspect link destinations (3)'))
    const destinations = screen.getByLabelText('Link destinations')
    await user.click(
      within(destinations).getByText('Explore courses', {
        selector: 'summary',
      }),
    )
    expect(within(destinations).getByText(marketingUrl)).toBeVisible()
    await user.click(
      within(destinations).getByText('Suspicious offer', {
        selector: 'summary',
      }),
    )
    expect(
      within(destinations).getByText(/Destination unavailable or blocked/),
    ).toBeVisible()
    expect(document.querySelectorAll('a,img,script')).toHaveLength(0)
  })
  it('renders HTML originals faithfully as inert text, including malicious attributes and URLs', async () => {
    const original =
      '<head><style>.original {color:red}</style></head><p onclick="attack()">Safe message</p><script>globalThis.marketingAttack=true</script><img src="https://pixel.example.test">'
    const content = parseGmailContent(
      fullMessage('synthetic', {
        mimeType: 'text/html',
        body: { data: encoded(original) },
      }),
      'synthetic',
    )
    const user = userEvent.setup()
    render(<ReaderBody state={{ status: 'ready', content }} />)
    expect(screen.getByTitle('Formatted email content')).toBeInTheDocument()
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Message text view' }),
      'readable',
    )
    expect(displayedText()).toBe('Safe message')
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Message text view' }),
      'original',
    )
    expect(displayedText()).toBe(original)
    expect(document.querySelectorAll('style,script,img,a,iframe')).toHaveLength(
      0,
    )
    expect(Reflect.get(window, 'marketingAttack')).toBeUndefined()
  })
})

describe('development structural diagnostic access', () => {
  it('shows a version marker, collection state and a selectable allowlisted fallback', async () => {
    const user = userEvent.setup()
    const record = {
      ...emptyReaderStructure(),
      outcome: 'parsed' as const,
      plainCandidates: 1,
      privateText: marketingPlain,
    }
    const { rerender } = render(
      <ReaderStructuralPanel
        enabled={false}
        structure={null}
        onToggle={vi.fn()}
      />,
    )
    await user.click(screen.getByText('Reader structure (development only)'))
    expect(
      screen.getByText('Reader implementation: phase3b-diagnostic-v2'),
    ).toBeVisible()
    expect(
      screen.queryByRole('textbox', { name: /Approved structural JSON/ }),
    ).toBeNull()
    rerender(
      <ReaderStructuralPanel enabled structure={null} onToggle={vi.fn()} />,
    )
    expect(screen.getByText(/Collecting structural fields/)).toBeVisible()
    rerender(
      <ReaderStructuralPanel enabled structure={record} onToggle={vi.fn()} />,
    )
    const manual = screen.getByRole('textbox', {
      name: 'Approved structural JSON for manual copy',
    }) as HTMLTextAreaElement
    expect(manual).toHaveAttribute('readonly')
    expect(JSON.parse(manual.value)).toMatchObject({
      outcome: 'parsed',
      plainCandidates: 1,
    })
    expect(manual.value).not.toMatch(/privateText|Build your next skill/)
    await user.click(manual)
    expect(manual.selectionStart).toBe(0)
    expect(manual.selectionEnd).toBe(manual.value.length)
  })

  it('reports unavailable and rejected clipboard paths without losing manual copy', async () => {
    const user = userEvent.setup()
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    const record = { ...emptyReaderStructure(), outcome: 'parsed' as const }
    try {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: undefined,
      })
      const { rerender } = render(
        <ReaderStructuralPanel enabled structure={record} onToggle={vi.fn()} />,
      )
      await user.click(screen.getByText('Reader structure (development only)'))
      await user.click(
        screen.getByRole('button', { name: 'Copy structural fields' }),
      )
      expect(screen.getByText(/Clipboard unavailable/)).toBeVisible()
      const manual = screen.getByRole('textbox', {
        name: 'Approved structural JSON for manual copy',
      }) as HTMLTextAreaElement
      expect(manual.value).toContain('"outcome": "parsed"')
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: vi
            .fn()
            .mockRejectedValue(new Error('synthetic rejection')),
        },
      })
      rerender(
        <ReaderStructuralPanel enabled structure={record} onToggle={vi.fn()} />,
      )
      await user.click(
        screen.getByRole('button', { name: 'Copy structural fields' }),
      )
      expect(await screen.findByText(/Clipboard blocked/)).toBeVisible()
      expect(manual.value).toContain('"outcome": "parsed"')
      const throwsImmediately = vi.fn(() => {
        throw new Error('synthetic synchronous block')
      })
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: throwsImmediately },
      })
      await user.click(
        screen.getByRole('button', { name: 'Copy structural fields' }),
      )
      expect(throwsImmediately).toHaveBeenCalledTimes(1)
      expect(manual.value).toContain('"outcome": "parsed"')
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor)
      else Reflect.deleteProperty(navigator, 'clipboard')
    }
  })
})
