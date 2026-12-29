import { expect, it, vi } from 'vitest'
import { GmailRequests, retryAfter } from '../repositories/gmailRequests'
import { GmailEmailRepository } from '../repositories/gmailEmailRepository'
import { gmailMetadata, jsonResponse } from './googleFixtures'
import {
  initial,
  register,
  advance,
  settle,
} from '../repositories/mailCache/job'
import { summary, windowMs } from '../repositories/mailCache/contracts'

function harness(send: typeof fetch, timeout = 15000) {
  const controller = new AbortController()
  const snapshot = { status: 'connected' as const, version: 1, message: '' }
  const authorization = {
    getSnapshot: () => snapshot,
    getToken: vi.fn(() => 'synthetic'),
    invalidate: vi.fn(),
  }
  const sleep = vi.fn(async () => {})
  const options = {
    authorization,
    signal: controller.signal,
    fetch: send,
    timeout,
    sleep,
  }
  return {
    client: new GmailRequests(options),
    repo: new GmailEmailRepository(options),
    snapshot,
    authorization,
    controller,
    sleep,
  }
}
it.each([0, -1, 1.5, 101, 5000])(
  'rejects page size %s before dispatch',
  async (n) => {
    const { client } = harness(vi.fn())
    await expect(client.listPage(n)).rejects.toThrow()
    expect(client.attempts.list).toBe(0)
  },
)
it.each(['', 'x'.repeat(4097), 'a\n', '\ud800'])(
  'rejects invalid cursor %#',
  async (cursor) => {
    const { client } = harness(vi.fn())
    await expect(client.listPage(100, cursor)).rejects.toThrow()
    expect(client.attempts.list).toBe(0)
  },
)
it.each([
  { messages: [{ id: 'x'.repeat(129) }] },
  { messages: [{ id: 'a' }, { id: 'b' }] },
  { messages: [{ id: 'a', snippet: 'no' }] },
  { nextPageToken: '' },
  { messages: null },
  { unexpected: true },
])('rejects malformed page %#', async (page) => {
  await expect(
    harness(async () => jsonResponse(page)).client.listPage(1),
  ).rejects.toMatchObject({ code: 'malformed' })
})
it('preserves opaque cursors, duplicates, empty intermediate pages and exhaustion', async () => {
  const opaque = 'a=+/&? b'
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(jsonResponse({ nextPageToken: opaque }))
    .mockResolvedValueOnce(
      jsonResponse({ messages: [{ id: 'a' }, { id: 'a' }] }),
    )
  const { client } = harness(send)
  expect(await client.listPage(2)).toEqual({
    ids: [],
    next: opaque,
    exhausted: false,
  })
  expect(await client.listPage(2, opaque)).toEqual({
    ids: ['a', 'a'],
    next: null,
    exhausted: true,
  })
  expect(
    new URL(String(send.mock.calls[1]![0])).searchParams.get('pageToken'),
  ).toBe(opaque)
})
it.each([100, 101, 5000])(
  'composes %i synthetic IDs with no hidden calls',
  async (n) => {
    let index = 0
    const { client } = harness(async (url) => {
      const size = Number(new URL(String(url)).searchParams.get('maxResults'))
      const messages = Array.from({ length: size }, () => ({
        id: 'm' + index++,
      }))
      return jsonResponse({
        messages,
        nextPageToken: index < n ? String(index) : undefined,
      })
    })
    let token: string | undefined
    const ids = new Set()
    do {
      const page = await client.listPage(Math.min(100, n - ids.size), token)
      page.ids.forEach((value) => ids.add(value))
      token = page.next ?? undefined
    } while (token)
    expect(ids.size).toBe(n)
    expect(client.attempts).toEqual({ list: Math.ceil(n / 100), metadata: 0 })
  },
)
it.each([
  [400, 'invalidPageToken', 'invalid_cursor', false],
  [400, 'invalid', 'malformed', false],
  [403, 'rateLimitExceeded', 'rate_limited', true],
  [403, 'userRateLimitExceeded', 'rate_limited', true],
  [403, 'insufficientPermissions', 'forbidden', false],
  [403, 'dailyLimitExceeded', 'forbidden', false],
  [404, '', 'missing', false],
  [429, '', 'rate_limited', true],
  [503, '', 'unavailable', true],
] as const)(
  'classifies %i %s without retries',
  async (status, reason, code, transient) => {
    const { client } = harness(async () =>
      jsonResponse({ error: { errors: [{ reason }] } }, status),
    )
    await expect(client.listPage(1, 'p')).rejects.toMatchObject({
      code,
      transient,
    })
    expect(client.attempts.list).toBe(1)
  },
)
it('honors dates, seconds and long provider delays', async () => {
  expect(retryAfter('Thu, 01 Jan 1970 00:00:05 GMT', 1000)).toBe(4000)
  expect(retryAfter('3')).toBe(3000)
  expect(retryAfter('invalid')).toBe(0)
  const { repo, sleep } = harness(async () =>
    jsonResponse(
      { error: { errors: [{ reason: 'rateLimitExceeded' }] } },
      403,
      { 'Retry-After': '31' },
    ),
  )
  await expect(repo.list()).rejects.toMatchObject({
    code: 'rate_limited',
    retryAfterMs: 31000,
  })
  expect(sleep).not.toHaveBeenCalled()
})
it('caps session retries at three even for network rejection', async () => {
  const { repo, sleep } = harness(async () => {
    throw Error('private')
  })
  await expect(repo.list()).rejects.toMatchObject({ code: 'network' })
  expect(repo.diagnostics).toMatchObject({ requestAttempts: 3, retries: 2 })
  expect(sleep).toHaveBeenCalledTimes(2)
})
it('revalidates expiration during backoff', async () => {
  const { repo, sleep, authorization } = harness(async () =>
    jsonResponse({}, 429),
  )
  sleep.mockImplementation(async () => {
    authorization.getToken.mockImplementation(() => {
      throw Error()
    })
  })
  await expect(repo.list()).rejects.toMatchObject({ code: 'unauthorized' })
  expect(repo.diagnostics.requestAttempts).toBe(1)
})
it('cancels a delayed result and rejects concurrent old-session success and 401', async () => {
  const { client, controller } = harness(async () => {
    controller.abort()
    return jsonResponse({})
  })
  await expect(client.listPage(1)).rejects.toMatchObject({ code: 'cancelled' })
  const h = harness(async (url) =>
    String(url).includes('METADATA') ? jsonResponse({}, 401) : jsonResponse({}),
  )
  const pending = [h.client.listPage(1), h.client.metadata('x')]
  h.snapshot.version++
  for (const p of pending)
    await expect(p).rejects.toMatchObject({ code: 'unauthorized' })
  expect(h.authorization.invalidate).not.toHaveBeenCalled()
})
it('times out stalled response streams and cancels the reader', async () => {
  const cancel = vi.fn()
  const { client } = harness(
    async () => new Response(new ReadableStream({ cancel })),
    10,
  )
  await expect(client.listPage(1)).rejects.toMatchObject({ code: 'timeout' })
  expect(cancel).toHaveBeenCalled()
})
it('rejects redirects, malformed UTF-8 and oversized streams', async () => {
  const response = jsonResponse({})
  Object.defineProperty(response, 'redirected', { value: true })
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(response)
    .mockResolvedValueOnce(new Response(new Uint8Array([255])))
    .mockResolvedValueOnce(new Response('x'.repeat(65537)))
    .mockResolvedValueOnce(
      new Response('{}', { headers: { 'Content-Length': '262145' } }),
    )
  const { client } = harness(send)
  for (const code of ['unavailable', 'malformed', 'oversized'])
    await expect(client.listPage(1)).rejects.toMatchObject({ code })
  await expect(client.metadata('a')).rejects.toMatchObject({
    code: 'oversized',
  })
  expect(send.mock.calls.every(([, init]) => init?.redirect === 'error')).toBe(
    true,
  )
})
it('projects only durable keys while retaining session-only display labels', async () => {
  const raw = {
    ...gmailMetadata(),
    labelIds: ['UNREAD', 'STARRED', 'private-label', 'UNREAD'],
    snippet: 'ignored',
    body: 'ignored',
  }
  const send = vi.fn<typeof fetch>(async () => jsonResponse(raw))
  const { client } = harness(send)
  const result = await client.metadata(raw.id)
  expect(result).toEqual({
    senderName: 'Test Sender',
    senderAddress: 'sender@example.test',
    subject: 'Interview invitation',
    labels: ['UNREAD', 'STARRED'],
    internalMs: 1793520000000,
    fetchedAt: expect.any(Number),
  })
  expect(
    new URL(String(send.mock.calls[0]![0])).searchParams.getAll(
      'metadataHeaders',
    ),
  ).toEqual(['From', 'Subject'])
  expect((await client.sessionMetadata(raw.id)).labels).toContain(
    'private-label',
  )
})
it.each([
  { id: 'wrong' },
  { internalDate: '1.1' },
  { labelIds: [123] },
  { labelIds: ['SPAM'] },
  { labelIds: ['TRASH'] },
  {
    payload: {
      headers: [{ name: 'From', value: 'x'.repeat(1025) + ' <x@y>' }],
    },
  },
  { payload: { headers: [{ name: 'Subject', value: '₹'.repeat(12000) }] } },
])('refuses non-persistable metadata %#', async (patch) => {
  const { client } = harness(async () =>
    jsonResponse({ ...gmailMetadata(), ...patch }),
  )
  await expect(client.metadata('message1')).rejects.toThrow()
})
it('composes one reserved attempt with storage contracts without persisting', async () => {
  const now = Date.now()
  const a = {
    key: 'a'.repeat(64),
    generation: crypto.randomUUID(),
    enabledAt: now,
    consentAt: now,
    expiresAt: now + windowMs,
    job: initial(1, now),
  }
  Object.assign(a.job, {
    runId: crypto.randomUUID(),
    state: 'discovering',
    listAttempts: 1,
    reservations: 1,
  })
  const { client } = harness(async (input) =>
    jsonResponse(
      String(input).includes('METADATA')
        ? { id: 'x', internalDate: '10' }
        : { messages: [{ id: 'x' }], nextPageToken: 'more' },
    ),
  )
  const page = await client.listPage(1)
  const [row] = register(a, new Set(), page.ids, page.next, 'b'.repeat(64))
  expect(a.job.stop).toBe('cap')
  advance(a.job, 1, 0)
  a.job.reservations++
  const saved = settle(
    a,
    { ...row!, state: 'pending', attempts: 1 },
    { id: 'x', attempt: 1, metadata: await client.metadata('x') },
  )
  advance(a.job, 0, 0)
  expect(summary(a, [saved])).toMatchObject({ reservations: 2, indexed: 1 })
  expect(client.attempts).toEqual({ list: 1, metadata: 1 })
})
it('never upgrades unreadable or mixed 403 evidence to a rate retry', async () => {
  for (const response of [
    new Response('x'.repeat(8193), { status: 403 }),
    jsonResponse(
      {
        error: {
          errors: [
            { reason: 'userRateLimitExceeded' },
            { reason: 'forbidden' },
          ],
        },
      },
      403,
    ),
  ]) {
    const { repo, sleep } = harness(async () => response)
    await expect(repo.list()).rejects.toMatchObject({ code: 'forbidden' })
    expect(sleep).not.toHaveBeenCalled()
  }
})
it('cancellation during session backoff prevents dispatch', async () => {
  const { repo, controller, sleep } = harness(async () => jsonResponse({}, 503))
  sleep.mockImplementation(async () => controller.abort())
  await expect(repo.list()).rejects.toMatchObject({ code: 'cancelled' })
  expect(repo.diagnostics).toMatchObject({ requestAttempts: 1, retries: 0 })
})
it('retries only the transient quota denial and records that dispatch', async () => {
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      jsonResponse(
        { error: { errors: [{ reason: 'userRateLimitExceeded' }] } },
        403,
        { 'Retry-After': '30' },
      ),
    )
    .mockResolvedValueOnce(jsonResponse({}))
  const { repo, sleep } = harness(send)
  await repo.list()
  expect(sleep).toHaveBeenCalledWith(30000, expect.any(AbortSignal))
  expect(repo.diagnostics).toMatchObject({ requestAttempts: 2, retries: 1 })
})
