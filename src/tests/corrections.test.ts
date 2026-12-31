import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  applyCorrections,
  changeCorrections,
  type Correction,
} from '../domain/corrections'
import { classify } from '../features/classification/classify'
import { hydrateMetadata } from '../repositories/gmailMetadata'
import { MailCache } from '../repositories/mailCache/repository'
import type { ClassifiedMessage } from '../domain/models'
import { data } from './databaseDouble'
import { cachedRow } from './cacheFixtures'

vi.mock('../repositories/mailCache/database', () => import('./databaseDouble'))

const at = 1000
function message(n: number, subject = 'Hello', address = 'a@example.test') {
  const row = hydrateMetadata(cachedRow(n, { subject, senderAddress: address }))
  return { ...row, classification: classify(row) } as ClassifiedMessage
}
const one = (key: string, extra: Partial<Correction> = {}): Correction => ({
  target: 'message',
  key,
  category: 'Finance',
  priority: 'High',
  at,
  ...extra,
})
describe('applying corrections', () => {
  it('overrides category and priority and keeps what the rule said', () => {
    const before = message(1, 'Big sale today')
    const [after] = applyCorrections([before], [one(before.id)])
    expect(after!.classification).toMatchObject({
      category: 'Finance',
      priority: 'High',
      novel: false,
      ruleId: 'promotion-offer',
      corrected: { target: 'message', from: 'Promotions', fromPriority: 'Low' },
    })
    expect(before.classification.category).toBe('Promotions')
  })
  it('prefers a message correction over one for its sender', () => {
    const messages = [message(1), message(2)]
    const list = [
      one('a@example.test', { target: 'sender', category: 'Orders' }),
      one(messages[1]!.id, { category: 'Personal' }),
    ]
    expect(
      applyCorrections(messages, list).map((m) => m.classification.category),
    ).toEqual(['Orders', 'Personal'])
  })
  it('matches a sender by exact address, never by name or domain', () => {
    const other = message(1, 'Hello', 'b@example.test')
    const list = [one('a@example.test', { target: 'sender' })]
    expect(applyCorrections([other], list)[0]).toBe(other)
  })
  it('undo restores the rule result exactly', () => {
    const before = message(1, 'Big sale today')
    const list = changeCorrections([], one(before.id))
    const undone = changeCorrections(list, {
      target: 'message',
      key: before.id,
      remove: true,
    })
    expect(undone).toEqual([])
    expect(applyCorrections([before], undone)[0]).toBe(before)
  })
  it('replaces an earlier choice instead of stacking', () => {
    const list = changeCorrections([one('x')], one('x', { category: 'Orders' }))
    expect(list).toEqual([one('x', { category: 'Orders' })])
  })
})
describe('saved corrections', () => {
  let cache: MailCache
  let email: string
  beforeEach(async () => {
    data.controls.clear()
    data.entries.clear()
    data.controls.set('root', { key: 'root', epoch: webcrypto.randomUUID() })
    email = 'a@example.invalid'
    vi.stubGlobal('crypto', webcrypto)
    vi.stubGlobal('navigator', { locks: { request: vi.fn() } })
    vi.stubGlobal('IDBKeyRange', { bound: ([key]: string[]) => key })
    const signal = new AbortController().signal
    cache = await MailCache.create(
      () => ({ email, signal, continuity: true }),
      () => at,
    )
  })
  afterEach(() => {
    cache.close()
    vi.unstubAllGlobals()
  })
  const enable = async () => cache.enable(await cache.prepare(), 'enable')
  it('survive reopening, stay with one account and go with its cache', async () => {
    const first = await enable()
    await cache.correct(first, one('m1'))
    const again = await cache.open(await cache.prepare())
    expect(await cache.corrections(again)).toEqual([one('m1')])
    email = 'b@example.invalid'
    expect(await cache.corrections(await enable())).toEqual([])
    email = 'a@example.invalid'
    const reopened = await cache.open(await cache.prepare())
    await cache.clearCurrent(reopened)
    expect(await cache.corrections(await enable())).toEqual([])
  })
  it('clears every correction on request', async () => {
    const handle = await enable()
    await cache.correct(handle, one('m1'))
    await cache.correct(handle, 'reset')
    expect(await cache.corrections(handle)).toEqual([])
  })
  it.each([
    [one('bad id!')],
    [one('A@Example.test', { target: 'sender' })],
    [one('m1', { category: 'Nonsense' as never })],
    [{ ...one('m1'), note: 'free text' }],
  ])('rejects invalid corrections %#', async (value) => {
    const handle = await enable()
    await expect(cache.correct(handle, value)).rejects.toThrow('invalid')
    expect(await cache.corrections(handle)).toEqual([])
  })
  it('stops at the limit without losing earlier corrections', async () => {
    const handle = await enable()
    const [, account] = [...data.controls.values()] as {
      corrections?: unknown
    }[]
    account!.corrections = Array.from({ length: 1000 }, (_, n) => one('m' + n))
    await expect(cache.correct(handle, one('extra'))).rejects.toThrow('quota')
    expect(await cache.corrections(handle)).toHaveLength(1000)
  })
})
