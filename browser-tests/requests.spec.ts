import { expect, test, type Page } from '@playwright/test'
import { mockGoogle } from './fixtures/google'
const paths = {
  auth: '/src/services/gmailAuthorization.ts',
  repo: '/src/repositories/gmailEmailRepository.ts',
  requests: '/src/repositories/gmailRequests.ts',
}
async function start(page: Page) {
  await mockGoogle(page)
  await page.goto('/app')
}
test('native GET pagination, four workers, one partial result and no storage enrollment', async ({
  page,
}) => {
  await start(page)
  let inflight = 0,
    peak = 0,
    pages = 0,
    gets = 0
  let release!: () => void
  const four = new Promise<void>((resolve) => (release = resolve))
  await page.route('https://gmail.googleapis.com/**', async (route) => {
    const req = route.request()
    expect(req.method()).toBe('GET')
    const url = new URL(req.url())
    const params = url.searchParams
    if (url.pathname.endsWith('/messages')) {
      expect(params.get('includeSpamTrash')).toBe('false')
      expect(params.get('fields')).toBe('messages/id,nextPageToken')
      pages++
      if (pages === 1)
        return route.fulfill({
          json: { messages: [{ id: 'a' }], nextPageToken: '+=&' },
        })
      expect(params.get('pageToken')).toBe('+=&')
      expect(params.get('maxResults')).toBe('99')
      return route.fulfill({
        json: {
          messages: ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id })),
        },
      })
    }
    expect(params.get('format')).toBe('METADATA')
    expect(params.get('fields')).toBe(
      'id,internalDate,labelIds,payload/headers',
    )
    gets++
    peak = Math.max(peak, ++inflight)
    if (inflight === 4) release()
    await four
    const id = url.pathname.split('/').at(-1)
    inflight--
    return id === 'd'
      ? route.fulfill({ status: 404 })
      : route.fulfill({ json: { id, internalDate: '123' } })
  })
  const actual = await page.evaluate(async (p) => {
    const { GmailAuthorization } = await import(p.auth)
    const { GmailEmailRepository } = await import(p.repo)
    const authorization = new GmailAuthorization({ clientId: 'synthetic' })
    await authorization.prepare()
    authorization.authorize()
    const repo = new GmailEmailRepository({
      authorization,
      signal: new AbortController().signal,
    })
    await repo.list()
    return [
      repo.coverage,
      repo.diagnostics,
      (await indexedDB.databases()).length,
    ]
  }, paths)
  expect(actual).toEqual([
    {
      discovered: 6,
      loaded: 5,
      failed: 1,
      hasMore: false,
      excludesSpamTrash: true,
    },
    { requestAttempts: 8, listAttempts: 2, metadataAttempts: 6, retries: 0 },
    0,
  ])
  expect([pages, gets, peak]).toEqual([2, 6, 4])
})
test('native pending discovery and metadata cannot affect a newer grant', async ({
  page,
}) => {
  await start(page)
  let pending = 0
  let release!: () => void
  const gate = new Promise<void>((resolve) => (release = resolve))
  await page.route('https://gmail.googleapis.com/**', async (route) => {
    const url = new URL(route.request().url())
    pending++
    await gate
    if (url.pathname.endsWith('/messages'))
      return route.fulfill({ json: { messages: [] } })
    expect(url.searchParams.get('format')).toBe('METADATA')
    expect(url.searchParams.getAll('metadataHeaders')).toEqual([
      'From',
      'Subject',
    ])
    return route.fulfill({ status: 401 })
  })
  let rotate!: () => void
  const turn = new Promise<void>((resolve) => (rotate = resolve))
  await page.exposeFunction('waitForRequests', () => turn)
  await page.exposeFunction('readyToRelease', () => release())
  const result = page.evaluate(async (p) => {
    const { GmailAuthorization } = await import(p.auth)
    const { GmailRequests } = await import(p.requests)
    const authorization = new GmailAuthorization({ clientId: 'synthetic' })
    await authorization.prepare()
    authorization.authorize()
    const client = new GmailRequests({
      authorization,
      signal: new AbortController().signal,
    })
    const responses = Promise.allSettled([
      client.listPage(1),
      client.metadata('m'),
    ])
    await Reflect.get(window, 'waitForRequests')()
    await authorization.disconnect()
    await authorization.prepare()
    authorization.authorize()
    await Reflect.get(window, 'readyToRelease')()
    return [
      (await responses).map((r) =>
        r.status === 'rejected' ? r.reason.code : 'unexpected',
      ),
      authorization.getSnapshot().status,
    ]
  }, paths)
  await expect.poll(() => pending).toBe(2)
  rotate()
  expect(await result).toEqual([['unauthorized', 'unauthorized'], 'connected'])
})
