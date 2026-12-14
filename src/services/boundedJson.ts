export async function boundedJson(
  response: Response,
  signal: AbortSignal,
  limit: number,
  failure: (code: 'oversized' | 'malformed') => Error,
): Promise<unknown> {
  signal.throwIfAborted()
  if (!response.body) throw failure('malformed')
  const reader = response.body.getReader()
  const bytes = new Uint8Array(limit)
  const cancel = () => {
    void reader.cancel().catch(() => {})
  }
  signal.addEventListener('abort', cancel, { once: true })
  let offset = 0
  try {
    if (Number(response.headers.get('content-length')) > limit)
      throw failure('oversized')
    for (;;) {
      const { done, value } = await reader.read()
      signal.throwIfAborted()
      if (done) break
      if (value.length > limit - offset) throw failure('oversized')
      bytes.set(value, offset)
      offset += value.length
    }
    try {
      return JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(
          bytes.subarray(0, offset),
        ),
      )
    } catch {
      throw failure('malformed')
    }
  } finally {
    signal.removeEventListener('abort', cancel)
    cancel()
    reader.releaseLock()
  }
}
