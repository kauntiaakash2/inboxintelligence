import { expect, test, type Page } from '@playwright/test'
import {
  click,
  connect,
  gmail,
  panel,
  ready,
  reopen,
  saved,
} from './fixtures/importMailbox'

const check = 'Check for changes'
const notice = (page: Page) => page.getByText(/^Checked Gmail/)
const message = (id: string) => ({ message: { id } })
async function imported(page: Page, total = 5) {
  const state = await ready(page, total)
  await click(page, 'Start import')
  await expect(panel(page)).toContainText('Import finished')
  state.imported.length = 0
  return state
}
const inbox = async (page: Page) => {
  await page
    .getByRole('button', { name: 'Inbox explorer', exact: true })
    .first()
    .click()
  await expect(page.locator('.mail-row').first()).toBeVisible()
}

test('adds, updates and removes mail with only the requests it needs', async ({
  page,
}) => {
  const state = await imported(page)
  await click(page, check)
  await expect(notice(page)).toContainText('No changes')
  expect(state.imported).toEqual([])
  state.labels.set('m1', ['INBOX', 'UNREAD'])
  state.gone.add('m2')
  state.history.push(
    { messagesAdded: [message('m9')] },
    { labelsAdded: [{ ...message('m1'), labelIds: ['UNREAD'] }] },
    { messagesDeleted: [message('m2')] },
  )
  await click(page, check)
  await expect(notice(page)).toContainText('1 added, 1 updated, 1 removed')
  await expect(saved(page)).toHaveText('5')
  expect(state.imported.sort()).toEqual(['m1', 'm9'])
  expect(state.full).toEqual([])
  expect(state.unexpected).toEqual([])
  await inbox(page)
  // The live sample still held a copy of the deleted message.
  await expect(page.getByText('Imported message m2')).toHaveCount(0)
  await expect(page.getByText('Imported message m9')).toBeVisible()
})

test('survives a reload in the middle and applies everything once', async ({
  page,
}) => {
  const state = await imported(page)
  state.history.push({ messagesAdded: [message('m8'), message('m9')] })
  let release = () => {}
  const gate = new Promise<void>((resolve) => (release = resolve))
  state.override = async (id) => {
    if (id === 'm9') await gate
    return undefined
  }
  await click(page, check)
  await expect(panel(page)).toContainText('Checking Gmail')
  await expect.poll(() => state.historyCalls).toBe(1)
  state.override = undefined
  await reopen(page, state)
  release()
  await expect(saved(page)).toHaveText('5')
  await click(page, check)
  await expect(saved(page)).toHaveText('7')
})

test('asks before a full recheck when Gmail dropped the history', async ({
  page,
}) => {
  const state = await imported(page)
  state.historyExpired = true
  state.gone.add('m3')
  await click(page, check)
  await expect(panel(page)).toContainText('Saved mail was kept')
  await expect(saved(page)).toHaveText('5')
  expect(state.imported).toEqual([])
  state.historyExpired = false
  await click(page, 'Run full recheck')
  await expect(notice(page)).toContainText('1 removed')
  await expect(saved(page)).toHaveText('4')
})

test('a cache cleared in another tab stops the check and stays cleared', async ({
  page,
  context,
}) => {
  const state = await imported(page)
  state.history.push({ messagesAdded: [message('m9')] })
  let release = () => {}
  const gate = new Promise<void>((resolve) => (release = resolve))
  state.override = async (id) => {
    if (id === 'm9') await gate
    return undefined
  }
  await click(page, check)
  await expect.poll(() => state.historyCalls).toBe(1)
  const other = await context.newPage()
  await gmail(other, 5)
  await other.goto('/app/settings')
  await connect(other)
  other.on('dialog', (dialog) => dialog.accept())
  await click(other, 'Clear all mailbox data')
  await expect(
    other.getByText('All local mailbox caches cleared'),
  ).toBeVisible()
  release()
  await expect(panel(page)).toHaveCount(0)
  const rows = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('inbox-intelligence-mail')
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    const count = await new Promise<number>((resolve) => {
      const r = db.transaction('entries').objectStore('entries').count()
      r.onsuccess = () => resolve(r.result)
    })
    db.close()
    return count
  })
  expect(rows).toBe(0)
})

test('losing the connection stops the check and keeps saved mail', async ({
  page,
  context,
}) => {
  const state = await imported(page)
  state.history.push({ messagesAdded: [message('m9')] })
  state.override = () => new Promise(() => {})
  await click(page, check)
  await context.setOffline(true)
  await expect(page.getByText(/You are offline/)).toBeVisible()
  await expect(saved(page)).toHaveText('5')
  await context.setOffline(false)
  state.override = undefined
  await click(page, check)
  await expect(saved(page)).toHaveText('6')
})
