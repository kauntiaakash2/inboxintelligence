import { expect, type Page } from '@playwright/test'
import { mockGoogle } from './google'
import { source } from './workspaceControls'

const newest = Date.UTC(2026, 10, 1)
export const click = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).click()
export const panel = (page: Page) =>
  page.getByRole('group', { name: 'Gmail import' })
export const saved = (page: Page) => panel(page).locator('dd').first()
export const coverage = (page: Page) => page.locator('.coverage-note')

type Reply = {
  status?: number
  json?: unknown
  headers?: Record<string, string>
}
const body = (id: string) => ({
  id,
  payload: {
    mimeType: 'text/html',
    body: {
      data: Buffer.from(
        `<p>Body of ${id}</p><img src="https://images.example.test/${id}.png">`,
      ).toString('base64url'),
    },
  },
})
/** Synthetic mailbox. Only the documented read-only routes are served. */
export async function gmail(page: Page, total: number) {
  await mockGoogle(page)
  const state = {
    total,
    unexpected: [] as string[],
    /** Change records, oldest first. IDs continue from 100. */
    history: [] as Record<string, unknown>[],
    historyExpired: false,
    historyCalls: 0,
    gone: new Set<string>(),
    labels: new Map<string, string[]>(),
    imported: [] as string[],
    email: 'account-a@example.invalid',
    /** Message IDs whose bodies were requested. */
    full: [] as string[],
    threads: 0,
    threadGate: undefined as Promise<void> | undefined,
    fullGate: undefined as Promise<void> | undefined,
    /** Applies to import and sample requests alike, after `armed` is set. */
    armed: false,
    override: undefined as
      ((id: string) => Promise<Reply | undefined> | undefined) | undefined,
  }
  await page.route('https://gmail.googleapis.com/**', async (route) => {
    const url = new URL(route.request().url())
    const id = url.pathname.split('/').at(-1)!
    const query = url.searchParams
    if (query.get('format') === 'MINIMAL')
      return route.fulfill({ json: { id, threadId: 't-' + id } })
    if (url.pathname.includes('/threads/')) {
      state.threads++
      await state.threadGate
      return route
        .fulfill({
          json: {
            id,
            messages: ['m90', id.slice(2), 'm91'].map((message, n) => ({
              id: message,
              internalDate: String(newest - 90000000 + n),
              labelIds: message === 'm91' ? ['TRASH'] : ['INBOX'],
              payload: {
                headers: [
                  { name: 'From', value: `Thread ${message} <t@example.test>` },
                  { name: 'Subject', value: 'Imported message ' + message },
                ],
              },
            })),
          },
        })
        .catch(() => {})
    }
    if (id === 'profile')
      return route.fulfill({
        json:
          query.get('fields') === 'historyId'
            ? { historyId: String(100 + state.history.length) }
            : { emailAddress: state.email },
      })
    if (id === 'history') {
      state.historyCalls++
      const held = await state.override?.(id)
      if (held) return route.fulfill(held)
      const start = Number(query.get('startHistoryId')) - 100
      if (state.historyExpired)
        return route.fulfill({ status: 404, json: { error: {} } })
      return route.fulfill({
        json: {
          historyId: String(100 + state.history.length),
          history: state.history
            .slice(start)
            .map((record, n) => ({ id: String(101 + start + n), ...record })),
        },
      })
    }
    if (state.gone.has(id))
      return route.fulfill({ status: 404, json: { error: {} } })
    const internalDate = String(newest - Number(id.slice(1)) * 3600000)
    if (query.get('fields') === 'id,internalDate')
      return route.fulfill({ json: { id, internalDate } })
    if (route.request().method() === 'GET' && query.get('format') === 'full') {
      state.full.push(id)
      await state.fullGate
      return route.fulfill({ json: body(id) }).catch(() => {})
    }
    if (
      route.request().method() !== 'GET' ||
      (id !== 'messages' && query.get('format') !== 'METADATA')
    ) {
      state.unexpected.push(url.pathname)
      return route.abort()
    }
    const reply = state.armed ? await state.override?.(id) : undefined
    if (reply) return route.fulfill(reply)
    if (id === 'messages') {
      const offset = Number(query.get('pageToken') ?? 0)
      const end = Math.min(
        state.total,
        offset + Number(query.get('maxResults')),
      )
      return route.fulfill({
        json: {
          messages: Array.from({ length: end - offset }, (_, i) => ({
            id: 'm' + (offset + i),
          })),
          nextPageToken: end < state.total ? String(end) : undefined,
        },
      })
    }
    if (state.armed) state.imported.push(id)
    return route.fulfill({
      json: {
        id,
        internalDate,
        labelIds: state.labels.get(id) ?? ['INBOX'],
        payload: {
          headers: [
            { name: 'From', value: 'Import Sender <import@example.test>' },
            { name: 'Subject', value: 'Imported message ' + id },
          ],
        },
      },
    })
  })
  return state
}
/** Lets a set number of messages through, then holds until released. */
export function hold(state: Awaited<ReturnType<typeof gmail>>, after: number) {
  let release = () => {}
  const gate = new Promise<void>((resolve) => (release = resolve))
  const start = state.imported.length
  state.override = async () => {
    if (state.imported.length - start >= after) await gate
    return undefined
  }
  return () => {
    state.override = undefined
    release()
  }
}
export async function connect(page: Page) {
  await source(page)
  await click(page, 'Connect Gmail')
  await click(page, 'Authorize Gmail')
  await page.keyboard.press('Escape')
  await expect(coverage(page)).toContainText('selected messages loaded')
}
export async function ready(page: Page, total: number, limit = 5000) {
  const state = await gmail(page, total)
  await page.goto('/app/settings')
  await connect(page)
  await click(page, 'Review local storage')
  await page.getByRole('spinbutton').fill(String(limit))
  await click(page, 'Allow local storage')
  await expect(panel(page)).toContainText('Nothing imported yet')
  state.armed = true
  return state
}
export async function reopen(
  page: Page,
  state: Awaited<ReturnType<typeof gmail>> | null,
) {
  if (state) state.armed = false
  await page.reload()
  await connect(page)
  await click(page, 'Unlock existing cache')
  await expect(panel(page)).toBeVisible()
  if (state) state.armed = true
}
