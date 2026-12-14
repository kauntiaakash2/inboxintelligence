import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../app/App'
import { GmailAuthorization } from '../services/gmailAuthorization'
import { fakeGoogle, gmailMetadata, jsonResponse } from './googleFixtures'
import { fullMessage, plain } from './readerFixtures'
import { ReaderBody } from '../features/reader/ReaderBody'
const attack =
  '<script>globalThis.stolen=true</script>\n<img src="https://tracker.invalid/pixel" onerror="alert(1)">\njavascript:alert(1)'
const modalDescriptor = Object.getOwnPropertyDescriptor(
  HTMLDialogElement.prototype,
  'showModal',
)
const closeDescriptor = Object.getOwnPropertyDescriptor(
  HTMLDialogElement.prototype,
  'close',
)
// JSDOM stub only mounts content; Chromium tests verify actual modal focus/inert behavior.
beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = true
    },
  })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = false
    },
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  for (const [name, descriptor] of [
    ['showModal', modalDescriptor],
    ['close', closeDescriptor],
  ] as const) {
    if (descriptor)
      Object.defineProperty(HTMLDialogElement.prototype, name, descriptor)
    else Reflect.deleteProperty(HTMLDialogElement.prototype, name)
  }
})

async function live(
  body: (
    id: string,
    signal: AbortSignal | undefined | null,
  ) => Promise<Response>,
) {
  window.history.replaceState(null, '', '/app')
  const google = fakeGoogle()
  const authorization = new GmailAuthorization({
    clientId: 'public-test-client',
    load: async () => google.provider,
  })
  const full = vi.fn(body)
  const fetcher = vi.fn<typeof fetch>(async (input, options) => {
    const url = new URL(String(input))
    const id = url.pathname.split('/').at(-1) ?? ''
    if (url.pathname.endsWith('/messages'))
      return jsonResponse({ messages: [{ id: 'alpha' }, { id: 'beta' }] })
    if (url.searchParams.get('format') === 'full')
      return full(id, options?.signal)
    return jsonResponse(
      gmailMetadata(id, id === 'alpha' ? '1793606400000' : '1793520000000'),
    )
  })
  vi.stubGlobal('fetch', fetcher)
  const user = userEvent.setup()
  const rendered = render(<App authorization={authorization} />)
  await screen.findByText('96 messages')
  await user.click(screen.getByText('Mock data', { selector: 'summary' }))
  await user.click(screen.getByRole('button', { name: 'Connect Gmail' }))
  await user.click(
    await screen.findByRole('button', { name: 'Authorize Gmail' }),
  )
  act(() => google.grant())
  await screen.findByText('2 messages')
  return { user, authorization, full, fetcher, ...rendered }
}
function row(index = 0) {
  const found = document.querySelectorAll<HTMLButtonElement>('.mail-row')[index]
  if (!found) throw new Error('Missing synthetic message row')
  return found
}
function deferred() {
  let resolve: (response: Response) => void = () => {}
  const promise = new Promise<Response>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
describe('plain-text reader state and security', () => {
  it('loads only on selection, renders hostile strings inertly, clears on close and refetches on reopen', async () => {
    const pending = deferred()
    const { user, full } = await live(async () => pending.promise)
    expect(full).not.toHaveBeenCalled()
    await user.click(row())
    await screen.findByText(/Loading message content/)
    expect(full).toHaveBeenCalledTimes(1)
    pending.resolve(jsonResponse(fullMessage('alpha', plain(attack))))
    await screen.findByText(attack, {
      exact: true,
      normalizer: (value) => value,
    })
    expect(
      document.querySelectorAll(
        '.detail-body script,.detail-body img,.detail-body a',
      ),
    ).toHaveLength(0)
    expect(Reflect.get(window, 'stolen')).toBeUndefined()
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
    await user.click(screen.getByRole('button', { name: 'Close message' }))
    expect(
      screen.queryByText(attack, { exact: true, normalizer: (value) => value }),
    ).not.toBeInTheDocument()
    full.mockImplementation(async (id) =>
      jsonResponse(fullMessage(id, plain('Freshly read'))),
    )
    await user.click(row())
    await screen.findByText('Freshly read')
    expect(full).toHaveBeenCalledTimes(2)
  })
  it('aborts on close and ignores a late success', async () => {
    const pending = deferred()
    const { user, full } = await live(async () => pending.promise)
    await user.click(row())
    await waitFor(() => expect(full).toHaveBeenCalledTimes(1))
    const signal = full.mock.calls[0]?.[1]
    await user.click(screen.getByRole('button', { name: 'Close message' }))
    expect(signal?.aborted).toBe(true)
    await act(async () =>
      pending.resolve(
        jsonResponse(fullMessage('alpha', plain('Late private sentinel'))),
      ),
    )
    expect(screen.queryByText('Late private sentinel')).not.toBeInTheDocument()
  })
  it('switches pane messages without stale replacement or repeated active requests', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'matchMedia')
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockReturnValue({
        matches: true,
        media: '',
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: () => true,
      }),
    })
    localStorage.setItem(
      'inbox-intelligence.workspace',
      JSON.stringify({
        schemaVersion: 2,
        density: 'comfortable',
        readingLayout: 'split',
        defaultView: 'Inbox explorer',
        sidebarState: 'expanded',
      }),
    )
    try {
      const pending = deferred()
      const { user, full } = await live(async (id) =>
        id === 'alpha'
          ? pending.promise
          : jsonResponse(fullMessage(id, plain('Second message body'))),
      )
      await user.click(row())
      await waitFor(() => expect(full).toHaveBeenCalledTimes(1))
      await user.click(row())
      expect(full).toHaveBeenCalledTimes(1)
      await user.click(row(1))
      await screen.findByText('Second message body')
      expect(full.mock.calls[0]?.[1]?.aborted).toBe(true)
      await act(async () =>
        pending.resolve(
          jsonResponse(fullMessage('alpha', plain('Stale first body'))),
        ),
      )
      expect(screen.queryByText('Stale first body')).not.toBeInTheDocument()
      expect(
        screen.getByRole('region', { name: 'Message reading pane' }),
      ).toHaveTextContent('Second message body')
    } finally {
      if (original) Object.defineProperty(window, 'matchMedia', original)
      else Reflect.deleteProperty(window, 'matchMedia')
    }
  })
  it('provides a safe retry after permanent error without provider content', async () => {
    let failure = true
    const { user, full } = await live(async (id) =>
      failure
        ? jsonResponse({ error: 'sensitive provider payload' }, 403)
        : jsonResponse(fullMessage(id)),
    )
    await user.click(row())
    expect(await screen.findByRole('alert')).not.toHaveTextContent(
      'sensitive provider payload',
    )
    failure = false
    await user.click(screen.getByRole('button', { name: 'Retry message' }))
    await screen.findByText(/Synthetic readable content/)
    expect(full).toHaveBeenCalledTimes(2)
  })
  it.each(['disconnect', 'expiry'] as const)(
    'clears and aborts on %s, and ignores the late body',
    async (mode) => {
      const pending = deferred()
      const { user, authorization, full } = await live(
        async () => pending.promise,
      )
      await user.click(row())
      await waitFor(() => expect(full).toHaveBeenCalledTimes(1))
      if (mode === 'expiry') act(() => authorization.invalidate())
      else await act(async () => authorization.disconnect())
      await screen.findByText('96 messages')
      expect(full.mock.calls[0]?.[1]?.aborted).toBe(true)
      await act(async () =>
        pending.resolve(
          jsonResponse(fullMessage('alpha', plain('Disconnected sentinel'))),
        ),
      )
      expect(
        screen.queryByText('Disconnected sentinel'),
      ).not.toBeInTheDocument()
      expect(document.querySelector('.reader-text')).toBeNull()
      expect(document.querySelector('.reader-diagnostics')).toBeNull()
    },
  )
  it('clears on application unmount', async () => {
    const pending = deferred()
    const { user, full, unmount } = await live(async () => pending.promise)
    await user.click(row())
    await waitFor(() => expect(full).toHaveBeenCalledTimes(1))
    unmount()
    expect(full.mock.calls[0]?.[1]?.aborted).toBe(true)
    await act(async () => pending.resolve(jsonResponse(fullMessage('alpha'))))
    expect(document.querySelector('.reader-text')).toBeNull()
  })
  it('provides clear unsupported and attachment metadata without actionable links', () => {
    render(
      <ReaderBody
        state={{
          status: 'ready',
          content: {
            status: 'unsupported',
            text: '',
            notices: ['out_of_line'],
            recipients: {
              to: 'Synthetic <recipient@example.test>',
              cc: '',
              bcc: '',
            },
            attachments: [
              {
                filename: '<img onerror=bad()>',
                mimeType: 'application/pdf',
                size: 12,
              },
            ],
          },
        }}
      />,
    )
    expect(screen.getByText(/separate attachment body/)).toBeInTheDocument()
    expect(
      within(screen.getByRole('region', { name: 'Attachments' })).getByText(
        /<img onerror=bad\(\)>/,
      ),
    ).toBeInTheDocument()
    expect(document.querySelectorAll('img,a,script')).toHaveLength(0)
  })
})
