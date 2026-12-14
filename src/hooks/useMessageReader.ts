import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import type { ReaderState } from '../domain/messageContent'
import { GmailAuthorization } from '../services/gmailAuthorization'
import { GmailMessageContentRepository } from '../repositories/gmailMessageContentRepository'
import { ReaderInstrumentation } from '../services/readerInstrumentation'
import { safeReaderError } from '../features/reader/readerErrors'
import type { ReaderStructure } from '../features/reader/readerStructure'
class DiagnosticGate {
  #enabled = false
  get enabled() {
    return this.#enabled
  }
  setEnabled(enabled: boolean) {
    this.#enabled = enabled
  }
}
export function useMessageReader(
  id: string | null,
  sessionKey: string,
  authorization: GmailAuthorization,
) {
  const [instrumentation] = useState(() => new ReaderInstrumentation())
  const [diagnosticsEnabled, setDiagnosticsEnabled] = useState(false)
  const [structure, setStructure] = useState<ReaderStructure | null>(null)
  const [diagnosticControl] = useState(() => new DiagnosticGate())
  const active = useRef<AbortController | null>(null)
  const reportStructure = useCallback(
    (record: ReaderStructure) => {
      if (import.meta.env.DEV && diagnosticControl.enabled) setStructure(record)
    },
    [diagnosticControl],
  )
  const metrics = useSyncExternalStore(
    instrumentation.subscribe,
    instrumentation.snapshot,
  )
  const repository = useMemo(
    () =>
      new GmailMessageContentRepository({
        token: authorization.getToken,
        unauthorized: authorization.invalidate,
        instrumentation,
        ...(import.meta.env.DEV
          ? {
              onStructure: reportStructure,
              shouldCollectStructure: () => diagnosticControl.enabled,
            }
          : {}),
      }),
    [authorization, instrumentation, reportStructure, diagnosticControl],
  )
  const [revision, setRevision] = useState(0)
  const key = `${sessionKey}:${id ?? ''}:${revision}`
  const [result, setResult] = useState<{
    key: string
    state: ReaderState
  } | null>(null)
  const clear = useCallback(() => {
    active.current?.abort()
    active.current = null
    setResult(null)
    setStructure(null)
  }, [])
  useEffect(() => {
    let version = authorization.getSnapshot().version
    return authorization.subscribe(() => {
      const next = authorization.getSnapshot().version
      if (next !== version) {
        version = next
        clear()
        diagnosticControl.setEnabled(false)
        setDiagnosticsEnabled(false)
        instrumentation.reset()
      }
    })
  }, [authorization, clear, diagnosticControl, instrumentation])
  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    active.current = controller
    // Deferring one microtask avoids dispatching a request from StrictMode's discarded effect.
    void Promise.resolve()
      .then(() => {
        controller.signal.throwIfAborted()
        return repository.getContent(id, controller.signal)
      })
      .then((content) => {
        if (!controller.signal.aborted)
          setResult({ key, state: { status: 'ready', content } })
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setResult({
            key,
            state: { status: 'error', message: safeReaderError(error) },
          })
      })
    return () => {
      controller.abort()
      if (active.current === controller) active.current = null
      setResult(null)
    }
  }, [id, key, repository])
  const retry = () => {
    clear()
    setRevision((value) => value + 1)
  }
  const toggleDiagnostics = (enabled: boolean) => {
    if (!import.meta.env.DEV) return
    diagnosticControl.setEnabled(enabled)
    setDiagnosticsEnabled(enabled)
    setStructure(null)
    if (enabled && id) {
      clear()
      setRevision((value) => value + 1)
    }
  }
  const state: ReaderState = !id
    ? { status: 'idle' }
    : result?.key === key
      ? result.state
      : { status: 'loading' }
  return {
    state,
    metrics,
    clear,
    retry,
    diagnosticsEnabled,
    structure,
    toggleDiagnostics,
  }
}
