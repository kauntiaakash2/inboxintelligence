import { describe, expect, it, vi } from 'vitest'
import {
  GmailMessageContentRepository,
  MAX_READER_RESPONSE_BYTES,
} from '../repositories/gmailMessageContentRepository'
import { ReaderInstrumentation } from '../services/readerInstrumentation'
import type { ReaderStructure } from '../features/reader/readerStructure'
import { fullMessage } from './readerFixtures'
import { jsonResponse } from './googleFixtures'
function setup(
  fetcher: typeof fetch,
  onStructure?: (record: ReaderStructure) => void,
) {
  const instrumentation = new ReaderInstrumentation()
  const unauthorized = vi.fn()
  const sleep = vi.fn(async () => {})
  const token = vi.fn(() => 'synthetic-token')
  const repository = new GmailMessageContentRepository({
    fetch: fetcher,
    token,
    unauthorized,
    instrumentation,
    sleep,
    onStructure,
  })
  return { repository, instrumentation, unauthorized, sleep, token }
}
describe('separate read-only FULL repository', () => {
  it('does not collect structural records when the collection gate is off', async () => {
    const onStructure = vi.fn()
    const repository = new GmailMessageContentRepository({
      fetch: vi
        .fn<typeof fetch>()
        .mockResolvedValue(jsonResponse(fullMessage())),
      token: () => 'synthetic-token',
      unauthorized: vi.fn(),
      instrumentation: new ReaderInstrumentation(),
      onStructure,
      shouldCollectStructure: () => false,
    })
    await repository.getContent('message1', new AbortController().signal)
    expect(onStructure).not.toHaveBeenCalled()
  })
  it('reports fixed structure and safe failure codes without response content', async () => {
    const records: ReaderStructure[] = []
    const ok = setup(
      vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(fullMessage())),
      (record) => records.push(record),
    )
    await ok.repository.getContent('message1', new AbortController().signal)
    expect(records[0]).toMatchObject({
      outcome: 'parsed',
      httpStatus: 200,
      responseSize: 'under_64k',
      selected: 'plain',
      failure: 'none',
    })
    const fail = setup(
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(jsonResponse({ privateBody: 'do not expose' }, 403)),
      (record) => records.push(record),
    )
    await expect(
      fail.repository.getContent('message1', new AbortController().signal),
    ).rejects.toHaveProperty('code', 'forbidden')
    expect(records[1]).toMatchObject({
      outcome: 'failed',
      httpStatus: 403,
      failure: 'forbidden',
    })
    expect(JSON.stringify(records)).not.toMatch(
      /privateBody|do not expose|message1|synthetic-token/,
    )
  })
  it('uses a single bounded no-store GET and content-free aggregates', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse(fullMessage()))
    const { repository, instrumentation } = setup(fetcher)
    expect(
      (await repository.getContent('message1', new AbortController().signal))
        .text,
    ).toContain('Synthetic readable')
    const [url, options] = fetcher.mock.calls[0] ?? []
    expect(new URL(String(url)).searchParams.get('format')).toBe('full')
    expect(options).toMatchObject({
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    })
    expect(instrumentation.snapshot()).toMatchObject({
      requestAttempts: 1,
      retries: 0,
      successes: 1,
      failures: 0,
    })
    expect(JSON.stringify(instrumentation.snapshot())).not.toMatch(
      /message1|synthetic-token|Synthetic readable/,
    )
  })
  it.each([
    [401, 'unauthorized'],
    [403, 'forbidden'],
    [404, 'not_found'],
    [400, 'unavailable'],
  ] as const)(
    'sanitizes %i without leaking provider errors',
    async (status, code) => {
      const { repository, unauthorized } = setup(
        vi
          .fn<typeof fetch>()
          .mockResolvedValue(jsonResponse({ error: 'private body' }, status)),
      )
      await expect(
        repository.getContent('message1', new AbortController().signal),
      ).rejects.toMatchObject({ code })
      expect(unauthorized).toHaveBeenCalledTimes(status === 401 ? 1 : 0)
    },
  )
  it.each([429, 500, 503])(
    'bounds transient %i retries and records actual attempts',
    async (status) => {
      const fetcher = vi
        .fn<typeof fetch>()
        .mockImplementation(async () => jsonResponse({}, status))
      const { repository, instrumentation, sleep } = setup(fetcher)
      await expect(
        repository.getContent('message1', new AbortController().signal),
      ).rejects.toHaveProperty(
        'code',
        status === 429 ? 'rate_limited' : 'unavailable',
      )
      expect(fetcher).toHaveBeenCalledTimes(3)
      expect(sleep).toHaveBeenCalledTimes(2)
      expect(instrumentation.snapshot()).toMatchObject({
        requestAttempts: 3,
        retries: 2,
        failures: 1,
      })
    },
  )
  it('can recover transient and network errors, and respects long Retry-After', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error('private URL'))
      .mockResolvedValueOnce(jsonResponse({}, 503))
      .mockResolvedValueOnce(jsonResponse(fullMessage()))
    const { repository, instrumentation } = setup(fetcher)
    await repository.getContent('message1', new AbortController().signal)
    expect(instrumentation.snapshot()).toMatchObject({
      requestAttempts: 3,
      retries: 2,
      successes: 1,
    })
    const long = setup(
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(jsonResponse({}, 429, { 'Retry-After': '60' })),
    )
    await expect(
      long.repository.getContent('message1', new AbortController().signal),
    ).rejects.toHaveProperty('code', 'rate_limited')
    expect(long.sleep).not.toHaveBeenCalled()
  })
  it('blocks invalid IDs before dispatch and expiration before/after response', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse(fullMessage()))
    const { repository, token } = setup(fetcher)
    await expect(
      repository.getContent('../other', new AbortController().signal),
    ).rejects.toHaveProperty('code', 'malformed')
    expect(fetcher).not.toHaveBeenCalled()
    token.mockImplementation(() => {
      throw new Error('private token error')
    })
    await expect(
      repository.getContent('message1', new AbortController().signal),
    ).rejects.toHaveProperty('code', 'unauthorized')
    token
      .mockReset()
      .mockReturnValueOnce('synthetic-token')
      .mockImplementation(() => {
        throw new Error('expired')
      })
    await expect(
      repository.getContent('message1', new AbortController().signal),
    ).rejects.toHaveProperty('code', 'unauthorized')
  })
  it('bounds advertised and streamed response sizes and rejects invalid JSON', async () => {
    for (const response of [
      new Response('{}', {
        headers: { 'Content-Length': String(MAX_READER_RESPONSE_BYTES + 1) },
      }),
      new Response(new Uint8Array(MAX_READER_RESPONSE_BYTES + 1)),
    ]) {
      const { repository } = setup(
        vi.fn<typeof fetch>().mockResolvedValue(response),
      )
      await expect(
        repository.getContent('message1', new AbortController().signal),
      ).rejects.toHaveProperty('code', 'oversized')
    }
    const { repository } = setup(
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response('{bad private data')),
    )
    await expect(
      repository.getContent('message1', new AbortController().signal),
    ).rejects.toHaveProperty('code', 'malformed')
  })
  it('aborts late responses and retry waits without successful content', async () => {
    const controller = new AbortController()
    let resolve: (value: Response) => void = () => {}
    const fetcher = vi.fn<typeof fetch>().mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done
        }),
    )
    const { repository, instrumentation } = setup(fetcher)
    const promise = repository.getContent('message1', controller.signal)
    controller.abort()
    resolve(jsonResponse(fullMessage()))
    await expect(promise).rejects.toBeDefined()
    expect(instrumentation.snapshot()).toMatchObject({
      successes: 0,
      cancellations: 1,
    })
  })
  it('discards stale session metric callbacks and rejects extra event data', () => {
    const metrics = new ReaderInstrumentation()
    const old = metrics.begin()
    metrics.reset()
    old({ name: 'attempt' })
    expect(metrics.snapshot().requestAttempts).toBe(0)
    const track = metrics.begin()
    track({ name: 'success', durationMs: 10, body: 'not retained' } as {
      name: 'success'
      durationMs: number
    })
    expect(Object.keys(metrics.snapshot())).not.toContain('body')
    track({ name: 'failure', durationMs: NaN })
    expect(metrics.snapshot().totalDurationMs).toBe(10)
  })
})

it('cancels a stalled body stream and does not retain partial JSON', async () => {
  const controller = new AbortController()
  const cancelled = vi.fn()
  const stream = new ReadableStream<Uint8Array>({
    start(target) {
      target.enqueue(new TextEncoder().encode('{"id":'))
    },
    cancel: cancelled,
  })
  const { repository, instrumentation } = setup(
    vi.fn<typeof fetch>().mockResolvedValue(new Response(stream)),
  )
  const promise = repository.getContent('message1', controller.signal)
  await Promise.resolve()
  await Promise.resolve()
  controller.abort()
  await expect(promise).rejects.toBeDefined()
  expect(cancelled).toHaveBeenCalled()
  expect(instrumentation.snapshot()).toMatchObject({
    successes: 0,
    cancellations: 1,
  })
})
