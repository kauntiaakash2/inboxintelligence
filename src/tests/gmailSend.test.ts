import { describe, expect, it, vi } from 'vitest'
import { reviewDraft, replyDraft, type Review } from '../features/compose/draft'
import {
  SendAttempt,
  type SendResult,
  type SendTransport,
} from '../features/compose/sendAttempt'
import { GmailSendTransport } from '../repositories/gmailSend'
import { GmailAuthorization } from '../services/gmailAuthorization'
import {
  GMAIL_READONLY_SCOPE,
  GMAIL_SEND_SCOPE,
} from '../services/googleIdentity'
import { parseGmailContent } from '../features/reader/parseGmailContent'
import { fakeGoogle, jsonResponse } from './googleFixtures'

const both = `${GMAIL_READONLY_SCOPE} ${GMAIL_SEND_SCOPE}`
async function allowed(scope = both) {
  const google = fakeGoogle()
  const auth = new GmailAuthorization({
    clientId: 'c',
    send: true,
    load: () => Promise.resolve(google.provider),
  })
  await auth.prepare()
  auth.authorize()
  google.grant({ scope })
  return { auth, google }
}
const me = { name: '', address: 'me@example.test' }
function reviewed(extra = {}): Review {
  const result = reviewDraft(
    {
      to: 'a@example.test',
      cc: '',
      bcc: '',
      subject: 'S',
      body: 'B',
      ...extra,
    },
    me,
  )
  if (!result.ok) throw new Error('invalid')
  return result.review
}

describe('permission', () => {
  it('asks for sending only in its own request', async () => {
    const { auth, google } = await allowed()
    expect(google.config.scope).toBe(both)
    expect(google.config.include_granted_scopes).toBe(false)
    expect(auth.getSnapshot().status).toBe('connected')
  })
  it.each([GMAIL_READONLY_SCOPE, GMAIL_SEND_SCOPE, ''])(
    'refuses a partial grant: %s',
    async (scope) => {
      const { auth } = await allowed(scope)
      expect(auth.getSnapshot().status).toBe('error')
      expect(() => auth.getToken()).toThrow()
    },
  )
})
describe('transport', () => {
  async function send(reply: () => Promise<Response>, threadId?: string) {
    const { auth } = await allowed()
    const calls: [string, RequestInit][] = []
    const transport = new GmailSendTransport(auth, (async (
      url: string,
      init: RequestInit,
    ) => {
      calls.push([url, init])
      return reply()
    }) as typeof fetch)
    return {
      result: await transport.send('Subject: ü?>\r\n\r\n', threadId),
      calls,
      auth,
    }
  }
  it('posts the reviewed message once, as base64url', async () => {
    const { result, calls } = await send(
      () => Promise.resolve(jsonResponse({ id: 'x1' })),
      't1',
    )
    expect(result).toBe('confirmed')
    expect(calls).toHaveLength(1)
    const [url, init] = calls[0]!
    expect(url).toBe(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/send?fields=id',
    )
    expect(init).toMatchObject({
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    })
    const body = JSON.parse(String(init.body)) as Record<string, string>
    expect(body.threadId).toBe('t1')
    expect(body.raw).toMatch(/^[\w-]+$/)
    expect(Buffer.from(body.raw!, 'base64url').toString()).toBe(
      'Subject: ü?>\r\n\r\n',
    )
  })
  it.each<[string, () => Promise<Response>, SendResult]>([
    ['400', () => Promise.resolve(jsonResponse({}, 400)), 'rejected'],
    ['403', () => Promise.resolve(jsonResponse({}, 403)), 'rejected'],
    ['401', () => Promise.resolve(jsonResponse({}, 401)), 'unauthorized'],
    ['429', () => Promise.resolve(jsonResponse({}, 429)), 'limited'],
    ['408', () => Promise.resolve(jsonResponse({}, 408)), 'unknown'],
    ['500', () => Promise.resolve(jsonResponse({}, 500)), 'unknown'],
    ['503', () => Promise.resolve(jsonResponse({}, 503)), 'unknown'],
    ['a lost connection', () => Promise.reject(new TypeError('x')), 'unknown'],
    ['no ID', () => Promise.resolve(jsonResponse({})), 'unknown'],
    ['not JSON', () => Promise.resolve(new Response('<html>')), 'unknown'],
  ])('reads %s correctly and never retries', async (_, reply, expected) => {
    const { result, calls } = await send(reply)
    expect(result).toBe(expected)
    expect(calls).toHaveLength(1)
  })
  it('drops the permission after a 401', async () => {
    const { auth } = await send(() => Promise.resolve(jsonResponse({}, 401)))
    expect(() => auth.getToken()).toThrow()
  })
  it('sends nothing once the verified permission is gone', async () => {
    const { auth, google } = await allowed()
    const fetcher = vi.fn()
    const transport = new GmailSendTransport(auth, fetcher)
    await auth.disconnect(false)
    await auth.prepare()
    auth.authorize()
    google.grant({ scope: both })
    // Allowed again, but perhaps for another account.
    expect(await transport.send('x')).toBe('unauthorized')
    expect(fetcher).not.toHaveBeenCalled()
  })
})
describe('after an unknown result', () => {
  it('stays unknown unless a later attempt is confirmed', async () => {
    const results: SendResult[] = ['unknown', 'unauthorized', 'confirmed']
    const transport: SendTransport = {
      send: () => Promise.resolve(results.shift()!),
    }
    const attempt = new SendAttempt(reviewed(), () => transport)
    await attempt.send()
    await attempt.send({ checkedSentMail: true })
    expect(attempt.state).toBe('unknown')
    await attempt.send()
    expect(results).toHaveLength(1)
    await attempt.send({ checkedSentMail: true })
    expect(attempt.state).toBe('confirmed')
  })
})
describe('reply details', () => {
  const original = {
    sender: { name: 'Bank', address: 'bank@example.test' },
    subject: 'Hi',
    receivedAt: '2026-10-01T10:00:00.000Z',
    body: 'x',
  }
  it('warns when replies go somewhere other than the sender', () => {
    const reply = replyDraft(
      { ...original, replyTo: 'thief@evil.test' },
      me,
      false,
    )
    expect(reply.notice).toContain('thief@evil.test')
    expect(reviewed(reply).warnings.join()).toContain('thief@evil.test')
    expect(
      replyDraft({ ...original, replyTo: 'BANK@example.test' }, me, false)
        .notice,
    ).toBeUndefined()
  })
  it('reads reply headers from an opened message', () => {
    const value = {
      id: 'm',
      threadId: 't1',
      payload: {
        mimeType: 'text/plain',
        headers: [
          { name: 'Message-ID', value: '<a@example.test>' },
          { name: 'Reply-To', value: 'r@example.test' },
        ],
        body: { data: 'eA' },
      },
    }
    expect(parseGmailContent(value, 'm').reply).toEqual({
      threadId: 't1',
      messageId: '<a@example.test>',
      replyTo: 'r@example.test',
    })
    expect(
      parseGmailContent({ ...value, threadId: '../x' }, 'm').reply?.threadId,
    ).toBe('')
  })
})
