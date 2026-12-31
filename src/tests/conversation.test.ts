import { expect, it, vi } from 'vitest'
import { loadConversation } from '../repositories/gmailConversation'
import { jsonResponse } from './googleFixtures'

const item = (id: string, at: number, labelIds = ['INBOX']) => ({
  id,
  internalDate: String(at),
  labelIds,
  payload: {
    headers: [
      { name: 'From', value: `Person ${id} <${id}@example.test>` },
      { name: 'Subject', value: 'Plan' },
    ],
  },
})
function setup(messages: unknown[], threadId: unknown = 't1') {
  const urls: URL[] = []
  const controller = new AbortController()
  const invalidate = vi.fn()
  const send = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    expect(init?.method).toBe('GET')
    const url = new URL(String(input))
    urls.push(url)
    return url.pathname.includes('/threads/')
      ? jsonResponse({ id: threadId, messages })
      : jsonResponse({ id: 'b', threadId })
  })
  const options = {
    authorization: {
      getSnapshot: () => ({
        status: 'connected' as const,
        version: 1,
        message: '',
      }),
      getToken: () => 'synthetic',
      invalidate,
    },
    signal: controller.signal,
    fetch: send as typeof fetch,
  }
  return { options, urls, controller, send, invalidate }
}
it('orders a conversation by date and asks for details only', async () => {
  const { options, urls } = setup([item('c', 3), item('a', 1), item('b', 2)])
  const result = await loadConversation(options, 'b')
  expect(result.messages.map((m) => m.id)).toEqual(['a', 'b', 'c'])
  expect(urls).toHaveLength(2)
  expect(urls[0]!.searchParams.get('format')).toBe('MINIMAL')
  expect(urls[1]!.searchParams.get('format')).toBe('METADATA')
  for (const url of urls)
    expect(url.search).not.toMatch(/snippet|body|raw|full/i)
})
it('counts what it leaves out instead of hiding it', async () => {
  const { options } = setup([
    item('b', 2),
    item('x', 3, ['TRASH']),
    { id: 'broken' },
  ])
  expect(await loadConversation(options, 'b')).toMatchObject({
    excluded: 1,
    unreadable: 1,
    older: 0,
  })
})
it('keeps the newest 100 and always the message you opened', async () => {
  const many = Array.from({ length: 130 }, (_, n) => item('m' + n, n + 1))
  const { options } = setup([item('b', 0), ...many])
  const result = await loadConversation(options, 'b')
  expect(result.messages).toHaveLength(100)
  expect(result.messages[0]!.id).toBe('b')
  expect(result.older).toBe(31)
})
it.each([['../profile'], [''], [7], [null]])(
  'refuses a hostile thread ID %j before using it in a URL',
  async (threadId) => {
    const { options, urls } = setup([item('b', 1)], threadId)
    await expect(loadConversation(options, 'b')).rejects.toThrow()
    expect(urls).toHaveLength(1)
  },
)
it('rejects another thread and repeated messages', async () => {
  const wrong = setup([item('a', 1)])
  await expect(loadConversation(wrong.options, 'b')).rejects.toThrow()
  const twice = setup([item('b', 1), item('b', 2)])
  await expect(loadConversation(twice.options, 'b')).rejects.toThrow()
})
it('makes no request once cancelled', async () => {
  const { options, controller, send } = setup([item('b', 1)])
  controller.abort()
  await expect(loadConversation(options, 'b')).rejects.toThrow()
  expect(send).not.toHaveBeenCalled()
})
