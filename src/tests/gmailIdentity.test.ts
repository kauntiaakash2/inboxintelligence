import { afterEach, expect, it, vi } from 'vitest'
import { GmailAuthorization } from '../services/gmailAuthorization'
import { GmailIdentity } from '../services/gmailIdentity'
import { fakeGoogle, jsonResponse } from './googleFixtures'

const profile = { emailAddress: 'Test+case@example.invalid' }
const refs = ['a', 'b', 'c', 'd'].map((id) => ({ id, internalMs: 12 }))
let auth: GmailAuthorization
async function setup(send: typeof fetch, timeout?: number) {
  let now = 1000
  const google = fakeGoogle()
  auth = new GmailAuthorization({
    clientId: 'synthetic',
    load: async () => google.provider,
    now: () => now,
  })
  async function grant() {
    await auth.prepare()
    auth.authorize()
    google.grant()
  }
  await grant()
  const controller = new AbortController()
  return {
    client: new GmailIdentity(auth, controller.signal, send, timeout),
    controller,
    grant,
    expire: () => {
      now += 3600000
    },
  }
}
afterEach(() => auth.dispose())
it('requires the authorized grant and limits profile fields, credentials and redirects', async () => {
  const send = vi.fn(async () => jsonResponse(profile))
  const { client } = await setup(send)
  expect(await client.profile()).toBe(profile.emailAddress)
  expect(send).toHaveBeenCalledWith(
    'https://gmail.googleapis.com/gmail/v1/users/me/profile?fields=emailAddress',
    expect.objectContaining({
      method: 'GET',
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      headers: { Authorization: 'Bearer test-only-token' },
    }),
  )
  await auth.disconnect()
  await expect(client.profile()).rejects.toThrow('unauthorized')
  expect(send).toHaveBeenCalledTimes(1)
})
it.each([
  {},
  null,
  { emailAddress: 'a b@c' },
  { emailAddress: 'x'.repeat(320) + '@c' },
  { ...profile, extra: 1 },
])('rejects malformed profile %#', async (value) => {
  const { client } = await setup(async () => jsonResponse(value))
  await expect(client.profile()).rejects.toThrow('malformed')
})
it.each([true, false])(
  'bounds declared and streamed response size (%s)',
  async (header) => {
    const { client } = await setup(
      async () =>
        new Response('a'.repeat(4097), {
          headers: header ? { 'Content-Length': '4097' } : {},
        }),
    )
    await expect(client.profile()).rejects.toThrow('oversized')
  },
)
it.each([
  [401, 'unauthorized'],
  [403, 'forbidden'],
  [429, 'rate_limited'],
  [503, 'unavailable'],
] as const)('stops on HTTP %i at either boundary', async (status, reason) => {
  const send = vi.fn(async () => jsonResponse({ private: 'canary' }, status))
  const { client, grant } = await setup(send)
  await expect(client.profile()).rejects.toThrow(reason)
  if (status === 401) await grant()
  const next = new GmailIdentity(auth, new AbortController().signal, send)
  await expect(next.verify(refs)).rejects.toThrow(reason)
  expect(send).toHaveBeenCalledTimes(2)
  expect(auth.getSnapshot().status).toBe(
    status === 401 ? 'expired' : 'connected',
  )
})
it.each([1, 2, 3])('accepts first matching pair at position %i', async (n) => {
  let i = 0
  const { client } = await setup(async (url) => {
    const message = refs[i++]!
    expect(String(url)).toBe(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/' +
        message.id +
        '?format=METADATA&fields=id,internalDate',
    )
    return i < n
      ? jsonResponse({}, 404)
      : jsonResponse({ id: message.id, internalDate: '12' })
  })
  await client.verify(refs)
  expect(i).toBe(n)
})
it('never requests a fourth challenge', async () => {
  const send = vi.fn(async () => jsonResponse({}, 404))
  const { client } = await setup(send)
  await expect(client.verify(refs)).rejects.toThrow('missing')
  expect(send).toHaveBeenCalledTimes(3)
})
it.each([
  ['other', '12', 'mismatch'],
  ['a', '11', 'mismatch'],
  ['a', '12x', 'malformed'],
  ['a', '9999999999999999', 'malformed'],
])('rejects inconsistent pair %#', async (id, internalDate, reason) => {
  const send = vi.fn(async () => jsonResponse({ id, internalDate }))
  const { client } = await setup(send)
  await expect(client.verify(refs)).rejects.toThrow(reason)
  expect(send).toHaveBeenCalledTimes(1)
})
it('maps timeout and never exposes network errors', async () => {
  const { client } = await setup(
    async (_, options) =>
      new Promise((_, reject) =>
        options?.signal?.addEventListener('abort', () =>
          reject(Error('canary')),
        ),
      ),
    10,
  )
  await expect(client.profile()).rejects.toThrow('timeout')
  const offline = new GmailIdentity(
    auth,
    new AbortController().signal,
    async () => {
      throw Error('canary')
    },
  )
  await expect(offline.verify(refs)).rejects.toThrow(/^network$/)
})
it.each([200, 401])(
  'rejects obsolete HTTP %i without invalidating the next grant',
  async (status) => {
    let finish!: (r: Response) => void
    const { client, grant } = await setup(
      () => new Promise((resolve) => (finish = resolve)),
    )
    const late = client.profile()
    await auth.disconnect()
    await grant()
    finish(jsonResponse(profile, status))
    await expect(late).rejects.toThrow('unauthorized')
    expect(auth.getSnapshot().status).toBe('connected')
  },
)
it('checks expiry after response even without timer delivery', async () => {
  const { client, expire } = await setup(async () => {
    expire()
    return jsonResponse(profile)
  })
  await expect(client.profile()).rejects.toThrow('unauthorized')
  expect(auth.getSnapshot().status).toBe('expired')
})
it('cancels pending response decoding', async () => {
  const { client, controller } = await setup(
    async () =>
      new Response(
        new ReadableStream({
          pull() {
            controller.abort()
          },
        }),
      ),
  )
  await expect(client.profile()).rejects.toThrow('cancelled')
})
