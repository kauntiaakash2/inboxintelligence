import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MailCache, type Permit } from '../repositories/mailCache/repository'
import type { Account } from '../repositories/mailCache/contracts'
import { synchronize } from '../repositories/historicalSync'
import { refreshHistory } from '../repositories/refreshHistory'
import { data } from './databaseDouble'
import { jsonResponse } from './googleFixtures'

vi.mock('../repositories/mailCache/database', () => import('./databaseDouble'))

type Change = Partial<{
  added: string
  deleted: string
  labeled: [string, string[]]
  unlabeled: [string, string[]]
}>
/** A small mailbox that records history the way Gmail reports it. */
class Mailbox {
  messages = new Map<
    string,
    { at: number; labels: string[]; subject: string }
  >()
  log: { id: number; change: Change }[] = []
  position = 100
  expiredBefore = 0
  requests: string[] = []
  fail?: (path: string) => Response | undefined
  constructor(count: number) {
    for (let n = 0; n < count; n++) this.put('m' + n, 1000 - n)
  }
  put(id: string, at: number, labels = ['INBOX']) {
    this.messages.set(id, { at, labels, subject: 'Subject ' + id })
  }
  record(change: Change) {
    this.log.push({ id: ++this.position, change })
  }
  add(id: string, at: number, labels?: string[]) {
    this.put(id, at, labels)
    this.record({ added: id })
  }
  remove(id: string) {
    this.messages.delete(id)
    this.record({ deleted: id })
  }
  relabel(id: string, labels: string[]) {
    const message = this.messages.get(id)!
    const old = message.labels
    message.labels = labels
    const added = labels.filter((l) => !old.includes(l))
    const removed = old.filter((l) => !labels.includes(l))
    if (added.length) this.record({ labeled: [id, added] })
    if (removed.length) this.record({ unlabeled: [id, removed] })
  }
  fetch = async (input: RequestInfo | URL) => {
    const url = new URL(String(input))
    const path = url.pathname.split('/me/')[1]!
    this.requests.push(path)
    const failure = this.fail?.(path)
    if (failure) return failure
    const query = url.searchParams
    if (path === 'profile')
      return jsonResponse({ historyId: String(this.position) })
    if (path === 'history') {
      const start = Number(query.get('startHistoryId'))
      if (start < this.expiredBefore) return jsonResponse({}, 404)
      const all = this.log.filter((entry) => entry.id > start)
      const offset = Number(query.get('pageToken') ?? 0)
      const item = (id: string, labelIds?: string[]) => [
        { message: { id }, ...(labelIds && { labelIds }) },
      ]
      return jsonResponse({
        historyId: String(this.position),
        ...(offset + 2 < all.length && { nextPageToken: String(offset + 2) }),
        ...(all.length && {
          history: all.slice(offset, offset + 2).map(({ id, change }) => ({
            id: String(id),
            ...(change.added && { messagesAdded: item(change.added) }),
            ...(change.deleted && { messagesDeleted: item(change.deleted) }),
            ...(change.labeled && { labelsAdded: item(...change.labeled) }),
            ...(change.unlabeled && {
              labelsRemoved: item(...change.unlabeled),
            }),
          })),
        }),
      })
    }
    if (path === 'messages') {
      const ids = [...this.messages]
        .filter(([, m]) => !m.labels.some((l) => l === 'SPAM' || l === 'TRASH'))
        .sort((a, b) => b[1].at - a[1].at)
        .map(([id]) => ({ id }))
      const offset = Number(query.get('pageToken') ?? 0)
      const end = offset + Number(query.get('maxResults'))
      return jsonResponse({
        messages: ids.slice(offset, end),
        ...(end < ids.length && { nextPageToken: String(end) }),
      })
    }
    const id = path.split('/')[1]!
    const message = this.messages.get(id)
    if (!message) return jsonResponse({}, 404)
    return jsonResponse({
      id,
      internalDate: String(message.at),
      labelIds: message.labels,
      payload: { headers: [{ name: 'Subject', value: message.subject }] },
    })
  }
}
// One controlled clock for the cache, the requests and the coordinator.
const tick = (ms: number) => vi.setSystemTime(Date.now() + ms)
let cache: MailCache
let permit: Permit
let box: Mailbox
const authorization = {
  getSnapshot: () => ({
    status: 'connected' as const,
    version: 1,
    message: '',
  }),
  getToken: () => 'synthetic',
  invalidate: vi.fn(),
}
const time = {
  now: () => Date.now(),
  elapsed: () => Date.now(),
  sleep: async (ms: number) => {
    tick(ms)
  },
  jitter: () => 0,
}
const transport = () => ({
  authorization,
  signal: new AbortController().signal,
  fetch: box.fetch,
})
async function imported(count: number, limit = 5000) {
  box = new Mailbox(count)
  permit = await cache.enable(await cache.prepare(), 'enable', limit)
  await run()
  box.requests = []
}
const run = () =>
  synchronize(
    cache,
    permit,
    transport(),
    { signal: new AbortController().signal },
    time,
  )
const refresh = (recheck = false, signal = new AbortController().signal) =>
  refreshHistory(cache, permit, transport(), { signal, recheck }, time)
const ids = () => [...data.entries.values()].map((row) => row.id).sort()
const stored = (id: string) =>
  [...data.entries.values()].find((row) => row.id === id)
const record = () =>
  [...data.controls.values()].find(
    (row): row is Account =>
      typeof row === 'object' && row !== null && 'job' in row,
  )!

beforeEach(async () => {
  data.controls.clear()
  data.entries.clear()
  data.controls.set('root', { key: 'root', epoch: webcrypto.randomUUID() })
  vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 10, 1) })
  vi.stubGlobal('crypto', webcrypto)
  vi.stubGlobal('navigator', {
    locks: {
      request: (_k: string, _o: unknown, f: (lock: object) => unknown) => f({}),
    },
  })
  vi.stubGlobal('IDBKeyRange', { bound: ([key]: string[]) => key })
  const signal = new AbortController().signal
  cache = await MailCache.create(
    () => ({ email: 'a@example.invalid', signal, continuity: true }),
    () => Date.now(),
  )
})
afterEach(() => {
  cache.close()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('incremental refresh', () => {
  it('makes one request when nothing changed', async () => {
    await imported(3)
    expect(await refresh()).toMatchObject({ state: 'done', added: 0 })
    expect(box.requests).toEqual(['history'])
    expect((await cache.summary(permit)).history?.checkedAt).toBe(Date.now())
  })
  it('applies additions, label changes and deletions across pages', async () => {
    await imported(4)
    box.add('new', 2000, ['INBOX', 'UNREAD'])
    box.relabel('m1', ['INBOX', 'STARRED'])
    box.remove('m2')
    expect(await refresh()).toMatchObject({
      state: 'done',
      added: 1,
      updated: 1,
      removed: 1,
      touched: ['m1', 'm2', 'new'],
    })
    expect(ids()).toEqual(['m0', 'm1', 'm3', 'new'])
    expect(stored('m1')).toMatchObject({ labels: ['INBOX', 'STARRED'] })
    expect(await cache.summary(permit)).toMatchObject({
      discovered: 4,
      indexed: 4,
      state: 'completed',
    })
    box.requests = []
    await refresh()
    expect(box.requests).toEqual(['history'])
  })
  it('catches changes made while the import was running', async () => {
    box = new Mailbox(3)
    permit = await cache.enable(await cache.prepare(), 'enable')
    let done = false
    box.fail = (path) => {
      if (path === 'messages/m2' && !done) {
        done = true
        box.add('late', 3000)
        box.remove('m0')
      }
      return undefined
    }
    await run()
    expect(ids()).toContain('m0')
    await refresh()
    expect(ids()).toEqual(['late', 'm1', 'm2'])
  })
  it('removes trashed mail and restores it when untrashed', async () => {
    await imported(2)
    box.relabel('m0', ['TRASH'])
    await refresh()
    expect(ids()).toEqual(['m1'])
    box.relabel('m0', ['INBOX'])
    await refresh()
    expect(ids()).toEqual(['m0', 'm1'])
  })
  it('skips a message added and deleted between checks', async () => {
    await imported(1)
    box.add('brief', 2000)
    box.remove('brief')
    expect(await refresh()).toMatchObject({ added: 0, removed: 0 })
    expect(box.requests.some((path) => path.includes('brief'))).toBe(false)
  })
  it('does not fetch older messages outside the import for label changes', async () => {
    await imported(5, 3)
    box.relabel('m4', ['INBOX', 'STARRED'])
    expect(await refresh()).toMatchObject({ added: 0, updated: 0 })
    expect(box.requests).not.toContain('messages/m4')
  })
  it('keeps the newest messages within the limit', async () => {
    await imported(3, 3)
    box.add('new', 5000)
    await refresh()
    expect(ids()).toEqual(['m0', 'm1', 'new'])
    expect(await cache.summary(permit)).toMatchObject({
      stop: 'cap',
      indexed: 3,
    })
    box.remove('m0')
    await refresh()
    expect(await cache.summary(permit)).toMatchObject({ indexed: 2 })
  })
  it('does not let one old message in past a gap below the limit', async () => {
    await imported(5, 3)
    box.remove('m0')
    box.relabel('m4', ['TRASH'])
    box.relabel('m4', ['INBOX'])
    await refresh()
    // m3 was never imported, so showing m4 would hide that gap.
    expect(ids()).toEqual(['m1', 'm2'])
  })
  it('replays every change after an interruption before the marker moves', async () => {
    await imported(2)
    const before = record().history?.id
    box.add('a', 2000)
    box.add('b', 2001)
    const controller = new AbortController()
    box.fail = (path) => {
      if (path === 'messages/b') controller.abort()
      return undefined
    }
    await expect(refresh(false, controller.signal)).rejects.toThrow()
    expect(record().history?.id).toBe(before)
    box.fail = undefined
    await refresh()
    expect(ids()).toEqual(['a', 'b', 'm0', 'm1'])
  })
  it('leaves the marker and rows alone when Gmail keeps failing', async () => {
    await imported(2)
    const before = record().history?.id
    box.add('a', 2000)
    box.fail = (path) =>
      path === 'messages/a' ? jsonResponse({}, 503) : undefined
    expect(await refresh()).toMatchObject({ state: 'stopped' })
    expect(record().history?.id).toBe(before)
    expect(ids()).toEqual(['m0', 'm1'])
  })
  it('keeps a long wait across later attempts', async () => {
    await imported(1)
    box.fail = () => jsonResponse({}, 429, { 'Retry-After': '3600' })
    expect(await refresh()).toMatchObject({ state: 'stopped', reason: 'rate' })
    box.requests = []
    expect(await refresh()).toMatchObject({ reason: 'rate' })
    expect(box.requests).toEqual([])
    box.fail = undefined
    tick(3600001)
    expect(await refresh()).toMatchObject({ state: 'done' })
  })
  it('records an unreadable new message instead of getting stuck', async () => {
    await imported(1)
    box.add('bad', 2000)
    box.fail = (path) =>
      path === 'messages/bad' ? jsonResponse({ id: 'other' }) : undefined
    expect(await refresh()).toMatchObject({ state: 'done' })
    expect(await cache.summary(permit)).toMatchObject({
      state: 'completedWithFailures',
      indexed: 1,
      failed: 1,
    })
    expect(await refresh()).toMatchObject({ state: 'done' })
  })
  it.each([
    [{ historyId: 'abc' }],
    [{ historyId: '1', history: [{ id: '1', messagesAdded: [{}] }] }],
    [{ historyId: '1', history: 'x' }],
    [{ historyId: '1', extra: true }],
  ])('rejects malformed history %#', async (body) => {
    await imported(1)
    const before = record().history?.id
    box.fail = (path) => (path === 'history' ? jsonResponse(body) : undefined)
    expect(await refresh()).toMatchObject({ state: 'stopped' })
    expect(record().history?.id).toBe(before)
  })
})

describe('recheck after the history expired', () => {
  it('asks first, keeps saved rows, then reconciles everything', async () => {
    await imported(4)
    tick(1)
    box.expiredBefore = 10000
    box.messages.delete('m1')
    box.messages.get('m2')!.labels = ['STARRED']
    box.put('new', 9000)
    expect(await refresh()).toMatchObject({ state: 'recheck' })
    expect(ids()).toHaveLength(4)
    expect((await cache.summary(permit)).history?.state).toBe('recheck')
    box.expiredBefore = 0
    expect(await refresh(true)).toMatchObject({ state: 'done' })
    expect(ids()).toEqual(['m0', 'm2', 'm3', 'new'])
    expect(stored('m2')).toMatchObject({ labels: ['STARRED'] })
    expect((await cache.summary(permit)).history?.state).toBe('ready')
  })
  it('never deletes a saved message just because the listing omits it', async () => {
    await imported(3)
    box.expiredBefore = 10000
    await refresh()
    box.expiredBefore = 0
    box.fail = (path) =>
      path === 'messages'
        ? jsonResponse({ messages: [{ id: 'm0' }] })
        : undefined
    await refresh(true)
    expect(ids()).toEqual(['m0', 'm1', 'm2'])
  })
  it('continues an interrupted recheck without repeating finished work', async () => {
    await imported(250)
    box.expiredBefore = 10000
    await refresh()
    box.expiredBefore = 0
    tick(1000)
    const controller = new AbortController()
    let count = 0
    box.fail = (path) => {
      if (path.startsWith('messages/') && ++count === 150) controller.abort()
      return undefined
    }
    await expect(refresh(true, controller.signal)).rejects.toThrow()
    box.fail = undefined
    box.requests = []
    expect(await refresh(true)).toMatchObject({ state: 'done' })
    const repeated = box.requests.filter((path) => path.startsWith('messages/'))
    expect(repeated.length).toBe(150)
  })
  it('accepts accounts saved before change tracking existed', async () => {
    await imported(2)
    const account = record()
    delete account.history
    data.controls.set(account.key, account)
    expect(await refresh()).toMatchObject({ state: 'recheck' })
    expect(await refresh(true)).toMatchObject({ state: 'done' })
    expect(await refresh()).toMatchObject({ state: 'done' })
  })
})
it('reports a deletion of mail that was never saved, so a live copy can go', async () => {
  await imported(5, 3)
  box.remove('m4')
  expect(await refresh()).toMatchObject({ removed: 0, touched: ['m4'] })
})
it('drops the correction of a deleted message but keeps its sender', async () => {
  await imported(2)
  const choice = {
    category: 'Finance' as const,
    priority: 'High' as const,
    at: Date.now(),
  }
  const sender = {
    ...choice,
    target: 'sender' as const,
    key: 'a@example.test',
  }
  await cache.correct(permit, { ...choice, target: 'message', key: 'm0' })
  await cache.correct(permit, sender)
  box.remove('m0')
  await refresh()
  expect(await cache.corrections(permit)).toEqual([sender])
})
it('refuses to refresh an unfinished import', async () => {
  box = new Mailbox(2)
  permit = await cache.enable(await cache.prepare(), 'enable')
  await expect(refresh()).rejects.toThrow('invalid')
})
/** Small seeded generator, so a failure can be repeated from its seed. */
function random(seed: number) {
  let state = seed * 2654435761
  return (max: number) => {
    state = (Math.imul(state ^ (state >>> 15), 2246822519) + 1) >>> 0
    return (state >>> 8) % max
  }
}
it('ends up equal to the mailbox after random changes, crashes and outages', async () => {
  for (let seed = 1; seed <= 150; seed++) {
    data.controls.clear()
    data.entries.clear()
    data.controls.set('root', { key: 'root', epoch: webcrypto.randomUUID() })
    const pick = random(seed)
    const limit = [3, 8, 5000][pick(3)]!
    await imported(1 + pick(10), limit)
    let created = 0
    for (let round = 0; round < 4; round++) {
      for (let n = pick(8); n > 0; n--) {
        const ids = [...box.messages.keys()]
        const target = ids[pick(ids.length || 1)]
        const action = pick(4)
        if (action === 0 || !target) box.add('n' + ++created, 2000 + created)
        else if (action === 1) box.remove(target)
        else
          box.relabel(
            target,
            [['INBOX'], ['INBOX', 'UNREAD'], ['TRASH'], ['STARRED']][pick(4)]!,
          )
      }
      tick(1)
      if (pick(5) === 0) {
        // Expire the history, then approve the recheck.
        box.expiredBefore = box.position + 1
        expect((await refresh()).state).toBe('recheck')
        box.expiredBefore = 0
      }
      const controller = new AbortController()
      let left = pick(12)
      const outage = pick(3)
      box.fail = () => {
        if (left-- > 0) return undefined
        if (outage === 0) controller.abort()
        return outage === 1 ? jsonResponse({}, 503) : undefined
      }
      await refresh(true, controller.signal).catch(() => {})
      box.fail = undefined
      tick(60000)
    }
    expect((await refresh(true)).state, `seed ${seed}`).toBe('done')
    const eligible = [...box.messages].filter(
      ([, m]) => !m.labels.includes('TRASH'),
    )
    const rows = [...data.entries.values()]
    for (const row of rows) {
      expect(row.state).toBe('indexed')
      const real = box.messages.get(row.id)
      expect(real?.labels, `seed ${seed} ${row.id}`).toEqual(
        'labels' in row ? row.labels : [],
      )
    }
    const summary = await cache.summary(permit)
    expect(summary.indexed).toBe(rows.length)
    if (summary.stop === 'exhausted')
      expect(ids(), `seed ${seed}`).toEqual(eligible.map(([id]) => id).sort())
    else {
      // At the limit: the newest eligible messages, with no gap between them.
      const newest = eligible
        .sort((a, b) => b[1].at - a[1].at)
        .slice(0, rows.length)
        .map(([id]) => id)
      expect(ids(), `seed ${seed}`).toEqual(newest.sort())
    }
  }
}, 60000)
