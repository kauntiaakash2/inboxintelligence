import { describe, expect, it, vi } from 'vitest'
import {
  buildMime,
  forwardDraft,
  parseRecipients,
  replyDraft,
  reviewDraft,
  type Draft,
} from '../features/compose/draft'
import {
  SendAttempt,
  SimulatedTransport,
} from '../features/compose/sendAttempt'

const me = { name: 'Me', address: 'me@example.test' }
const draft = (extra: Partial<Draft> = {}): Draft => ({
  to: 'a@example.test',
  cc: '',
  bcc: '',
  subject: 'Hello',
  body: 'Hi',
  ...extra,
})
const original = {
  sender: { name: 'Ann', address: 'ann@example.test' },
  subject: 'Plan',
  receivedAt: '2026-10-01T10:00:00.000Z',
  body: 'Line one\nLine two',
  messageId: '<abc@example.test>',
  to: 'me@example.test, Bob <bob@example.test>',
  cc: 'ANN@example.test, carol@example.test',
}
function ready(value: Draft) {
  const result = reviewDraft(value, me)
  if (!result.ok) throw new Error(result.problems.join())
  return result.review
}
/** Decodes the way a mail program would, without using the builder. */
function read(mime: string) {
  const [head = '', body = ''] = mime.split('\r\n\r\n')
  const utf8 = (base64: string) =>
    Buffer.from(base64, 'base64').toString('utf8')
  const headers = new Map(
    head
      .replace(/\r\n[ \t]/g, ' ')
      .split('\r\n')
      .map((line) => {
        const at = line.indexOf(': ')
        const value = line
          .slice(at + 2)
          .replace(/\?=\s+=\?/g, '?==?')
          .replace(/=\?UTF-8\?B\?([^?]*)\?=/g, (_, data) => utf8(data))
        return [line.slice(0, at), value] as const
      }),
  )
  return { headers, body: utf8(body.replace(/\r\n/g, '')) }
}

describe('recipients', () => {
  it('reads names, quotes and separators and removes repeats', () => {
    expect(
      parseRecipients(
        '"Doe, Jane" <Jane@Example.test>; b@example.test, jane@example.test',
      ),
    ).toEqual({
      ok: [
        { name: 'Doe, Jane', address: 'Jane@Example.test' },
        { name: '', address: 'b@example.test' },
      ],
      bad: [],
    })
  })
  it.each([
    'a@example.test\r\nBcc: x@evil.test',
    'plain',
    'a@b@c.test',
    '<a@example.test> b@example.test',
    'a@example.test\u0000',
    'a\u202e@example.test',
    'a..b@example.test',
    'a@-example.test',
    '"unclosed <a@example.test>',
  ])('refuses %j', (text) => {
    expect(parseRecipients(text).bad.length).toBeGreaterThan(0)
  })
})
it('refuses hostile address text quickly', () => {
  const start = performance.now()
  for (const text of [
    ' '.repeat(50000) + 'x',
    '"\\'.repeat(30000),
    'a@'.repeat(30000),
  ])
    expect(parseRecipients(text).bad).toHaveLength(1)
  expect(performance.now() - start).toBeLessThan(200)
})
describe('review', () => {
  it('needs a valid recipient and names what is wrong', () => {
    expect(reviewDraft(draft({ to: '' }), me)).toMatchObject({ ok: false })
    expect(reviewDraft(draft({ to: 'nope' }), me)).toEqual({
      ok: false,
      problems: ['Check the address "nope" in To.'],
    })
  })
  it('warns about an empty subject, empty body and many recipients', () => {
    const many = Array.from({ length: 21 }, (_, n) => `p${n}@example.test`)
    expect(
      ready(draft({ to: many.join(), subject: ' ', body: '' })).warnings,
    ).toHaveLength(3)
  })
  it('lists an address once, with To before Cc and Bcc', () => {
    const review = ready(
      draft({ cc: 'A@example.test, c@example.test', bcc: 'c@example.test' }),
    )
    expect(review.cc.map((r) => r.address)).toEqual(['c@example.test'])
    expect(review.bcc).toEqual([])
  })
  it('cannot be changed after review', () => {
    const review = ready(draft())
    expect(Object.isFrozen(review)).toBe(true)
    expect(Object.isFrozen(review.to)).toBe(true)
    expect(Object.isFrozen(review.to[0])).toBe(true)
  })
  it('refuses oversized drafts and line breaks in the subject', () => {
    expect(reviewDraft(draft({ body: 'x'.repeat(500001) }), me).ok).toBe(false)
    expect(reviewDraft(draft({ subject: 'a\nBcc: x' }), me).ok).toBe(false)
  })
})
describe('message format', () => {
  it.each([
    'Plain',
    'नमस्ते दुनिया — ' + 'लंबा विषय '.repeat(12),
    '👩‍👩‍👧 family ' + '🎉'.repeat(40),
    'Fake =?UTF-8?B?QmNj?= word',
  ])('survives a round trip: %s', (subject) => {
    const body = 'Dear 世界,\n\n.\nFrom here\r\nBcc: not a header\n'
    const mime = buildMime(
      ready(draft({ subject, body, cc: '"Zoë, B" <zoe@example.test>' })),
    )
    const { headers, body: decoded } = read(mime)
    expect(headers.get('Subject')).toBe(subject.trim())
    expect(headers.get('Cc')).toContain('Zoë, B')
    expect(headers.has('Bcc')).toBe(false)
    expect(decoded).toBe(body.replace(/\r?\n/g, '\r\n'))
    expect(mime).toMatch(/^[\x20-\x7e\r\n]*$/)
    expect(Math.max(...mime.split('\r\n').map((l) => l.length))).toBeLessThan(
      200,
    )
  })
})
describe('replies and forwards', () => {
  it('replies to the sender, or to Reply-To when it differs', () => {
    expect(replyDraft(original, me, false)).toMatchObject({
      to: 'Ann <ann@example.test>',
      cc: '',
      bcc: '',
      subject: 'Re: Plan',
    })
    expect(
      replyDraft({ ...original, replyTo: 'list@example.test' }, me, false).to,
    ).toBe('list@example.test')
  })
  it('reply all leaves you out, repeats nobody and never adds Bcc', () => {
    const reply = replyDraft(original, me, true)
    expect(reply.cc).toBe('Bob <bob@example.test>, carol@example.test')
    expect(reply.bcc).toBe('')
    expect(reviewDraft(reply, me).ok).toBe(true)
  })
  it('sets thread headers only from a well-formed ID', () => {
    const good = buildMime(ready(replyDraft(original, me, false)))
    expect(read(good).headers.get('In-Reply-To')).toBe('<abc@example.test>')
    const bad = replyDraft(
      { ...original, messageId: '<a@b>\r\nBcc: x@evil.test' },
      me,
      false,
    )
    expect(buildMime(ready(bad))).not.toMatch(/In-Reply-To|evil/)
  })
  it('does not stack prefixes and quotes the original as text', () => {
    const reply = replyDraft({ ...original, subject: 'RE: Plan' }, me, false)
    expect(reply.subject).toBe('RE: Plan')
    expect(reply.body).toContain('> Line one\n> Line two')
  })
  it('forwards to nobody until you choose, and starts a new thread', () => {
    const forward = forwardDraft(original)
    expect(forward).toMatchObject({ to: '', subject: 'Fwd: Plan' })
    expect(forward.inReplyTo).toBeUndefined()
  })
  it('survives a hostile sender name', () => {
    const reply = replyDraft(
      {
        ...original,
        sender: { name: 'x" <evil@evil.test>, "', address: 'ann@example.test' },
      },
      me,
      false,
    )
    expect(ready(reply).to.map((r) => r.address)).toEqual(['ann@example.test'])
  })
})
describe('sending, simulated', () => {
  it('sends one reviewed message once, however often it is pressed', async () => {
    const transport = new SimulatedTransport('confirmed', 5)
    const send = vi.spyOn(transport, 'send')
    const attempt = new SendAttempt(ready(draft()), () => transport)
    await Promise.all([attempt.send(), attempt.send(), attempt.send()])
    await attempt.send()
    expect(send).toHaveBeenCalledTimes(1)
    expect(attempt.state).toBe('confirmed')
  })
  it('never retries an unknown result until you confirm it', async () => {
    const transport = new SimulatedTransport('unknown', 0)
    const send = vi.spyOn(transport, 'send')
    const attempt = new SendAttempt(ready(draft()), () => transport)
    await attempt.send()
    await attempt.send()
    expect(send).toHaveBeenCalledTimes(1)
    expect(attempt.state).toBe('unknown')
    await attempt.send({ checkedSentMail: true })
    expect(send).toHaveBeenCalledTimes(2)
  })
  it('treats a transport that throws as unknown, not as failed', async () => {
    const attempt = new SendAttempt(ready(draft()), () => ({
      send: () => Promise.reject(new Error('lost')),
    }))
    await attempt.send()
    expect(attempt.state).toBe('unknown')
  })
})
it('keeps the joining characters some names are spelled with', () => {
  const name = 'علی\u200cرضا क्\u200dष'
  const text = `${name} <a@example.test>`
  expect(parseRecipients(text)).toEqual({
    ok: [{ name, address: 'a@example.test' }],
    bad: [],
  })
  expect(
    parseRecipients(
      replyDraft(
        { ...original, sender: { name, address: 'a@example.test' } },
        me,
        false,
      ).to,
    ).ok[0]?.name,
  ).toBe(name)
  expect(parseRecipients('a\u200c@example.test').bad).toHaveLength(1)
})
