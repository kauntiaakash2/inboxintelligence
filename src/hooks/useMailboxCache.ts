import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { flushSync } from 'react-dom'
import type { GmailAuthorization } from '../services/gmailAuthorization'
import { IdentityError } from '../services/gmailIdentity'
import {
  EnrollmentError,
  GmailCacheBridge,
} from '../repositories/gmailCacheBridge'
import { CacheError, correction } from '../repositories/mailCache/contracts'
import type { Correction, CorrectionChange } from '../domain/corrections'
import { databaseName } from '../repositories/mailCache/database'
import { refreshNotice } from '../services/describeRefresh'
import { importMessages } from '../services/importMessages'
import { restoreInbox, type Restored } from '../services/restoreInbox'

type Admission = Awaited<ReturnType<GmailCacheBridge['workspace']>>
type Status = Awaited<ReturnType<Admission['status']>>
type Action =
  | 'enable'
  | 'restore'
  | 'renew'
  | 'clear'
  | 'disconnect-delete'
  | 'clear-all'
  | 'lock'
function explain(error: unknown) {
  if (error instanceof EnrollmentError)
    return {
      absent: 'No enrollment found for this account.',
      existing: 'Already enrolled. Choose Unlock existing cache.',
      expired: 'Consent expired. Expired data was cleared.',
      cleanup: 'Consent expired. Cleanup failed. Local records may remain.',
    }[error.code]
  if (error instanceof IdentityError)
    return error.code === 'missing' || error.code === 'mismatch'
      ? 'Mailbox continuity could not be verified. Cache locked.'
      : 'Account verification failed. Cache locked.'
  if (error instanceof CacheError && error.code === 'invalid')
    return 'Saved data failed validation. Cache locked. Clear all mailbox data to remove it.'
  if (error instanceof CacheError && ['stale', 'locked'].includes(error.code))
    return 'Cache access denied. Verify this mailbox again.'
  return 'Browser storage unavailable. Cache access is locked.'
}

const none: Correction[] = []

export function useMailboxCache(
  auth: GmailAuthorization,
  clearVisible: () => void,
) {
  const bridge = useMemo(() => new GmailCacheBridge(auth), [auth])
  const active = useRef<Admission | null>(null)
  const operation = useRef<AbortController | null>(null)
  const clear = useRef(clearVisible)
  useLayoutEffect(() => {
    clear.current = clearVisible
  }, [clearVisible])
  const [status, setStatus] = useState<Status | null>(null)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState(false)
  const [restored, setRestored] = useState<
    (Restored & { version: number }) | null
  >(null)
  const [corrections, setCorrections] = useState<Correction[]>([])
  const [suspended, setSuspended] = useState(false)
  const latest = useRef<Restored | null>(null)
  const importer = useRef<AbortController | null>(null)
  const [working, setWorking] = useState<'import' | 'refresh' | null>(null)
  // Live copies of these messages are older than the saved ones.
  const [refreshed, setRefreshed] = useState<ReadonlySet<string>>(new Set())
  // Stops reporting too. pauseImport only asks the current run to finish.
  const abandonImport = useCallback(() => {
    importer.current?.abort()
    importer.current = null
    setWorking(null)
  }, [])
  const reset = useCallback(
    (message: string) => {
      operation.current?.abort()
      operation.current = null
      abandonImport()
      latest.current = null
      bridge.close()
      active.current = null
      setBusy(false)
      setChecking(false)
      setStatus(null)
      setRestored(null)
      setRefreshed(new Set())
      setCorrections([])
      setSuspended(false)
      setNotice(message)
    },
    [bridge, abandonImport],
  )
  useEffect(() => {
    let version = auth.getSnapshot().version
    const unsubscribe = auth.subscribe(() => {
      const next = auth.getSnapshot().version
      if (next !== version) {
        version = next
        reset('')
      }
    })
    return () => {
      unsubscribe()
      operation.current?.abort()
      importer.current?.abort()
      importer.current = null
      bridge.close()
      active.current = null
    }
  }, [auth, bridge, reset])

  useEffect(() => {
    let disposed = false
    let sequence = 0
    let timer: number | undefined
    function schedule(deadline: number) {
      clearTimeout(timer)
      timer = window.setTimeout(
        check,
        Math.min(86400000, Math.max(0, deadline - Date.now())),
      )
    }
    async function check() {
      if (document.hidden) return
      const seq = ++sequence
      if (auth.getSnapshot().status === 'connected') {
        try {
          auth.getToken()
        } catch {
          return
        }
      }
      const view = active.current
      if (!view || busy) return
      setChecking(true)
      try {
        const info = await view.status()
        if (!disposed && seq === sequence && active.current === view) {
          schedule(info.expiresAt)
          setStatus((old) => (old?.expiresAt === info.expiresAt ? old : info))
          setChecking(false)
          setSuspended(false)
        }
      } catch {
        if (disposed || seq !== sequence || active.current !== view) return
        const expired = status && Date.now() >= status.expiresAt
        reset(
          expired
            ? 'Consent expired. Cache locked.'
            : 'Cache changed or unavailable. Verify again.',
        )
        clear.current()
        if (expired)
          try {
            await GmailCacheBridge.maintain('expire')
          } catch {
            if (!operation.current && auth.getSnapshot().status === 'connected')
              setNotice(
                'Consent expired. Cleanup failed. Local records may remain.',
              )
          }
      }
    }
    if (status && !busy) schedule(status.expiresAt)
    window.addEventListener('pageshow', check)
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      disposed = true
      clearTimeout(timer)
      window.removeEventListener('pageshow', check)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [auth, status, busy, reset])

  useEffect(() => {
    // A page kept for Back/Forward must not reappear with unverified rows.
    const leave = () => {
      importer.current?.abort()
      flushSync(() => setSuspended(true))
    }
    // Retrying offline would only use up attempts and mark messages failed.
    const offline = () => {
      if (!importer.current) return
      importer.current.abort()
      setNotice('You are offline. Gmail requests paused.')
    }
    window.addEventListener('pagehide', leave)
    window.addEventListener('offline', offline)
    return () => {
      window.removeEventListener('pagehide', leave)
      window.removeEventListener('offline', offline)
    }
  }, [])

  useEffect(() => {
    // Never create storage during an ordinary session-only visit.
    let live = true
    async function cleanup() {
      try {
        const databases = await globalThis.indexedDB?.databases?.()
        if (live && databases?.some((d) => d.name === databaseName))
          await GmailCacheBridge.maintain('expire')
      } catch {
        if (live && !operation.current)
          setNotice('Automatic cleanup unavailable. Local records may remain.')
      }
    }
    void cleanup()
    return () => {
      live = false
    }
  }, [])

  function fail(error: unknown) {
    reset(explain(error))
    // Another tab replaced or removed this cache and its notice was missed.
    if (error instanceof CacheError && ['stale', 'locked'].includes(error.code))
      clear.current()
  }

  function show(value: Restored) {
    latest.current = value
    setRestored({ ...value, version: auth.getSnapshot().version })
  }

  async function restore(view: Admission, signal: AbortSignal) {
    const current = () => active.current === view && !signal.aborted
    try {
      await restoreInbox(view, signal, (value) => {
        if (current()) show(value)
      })
    } catch (error) {
      if (current()) fail(error)
    }
  }

  /** Matches the page to storage, which another tab may have extended. */
  async function reconcile(view: Admission, current: () => boolean) {
    const signal = operation.current?.signal
    const coverage = await view.summary()
    const shown = latest.current
    if (!signal || !shown || !current()) return
    if (coverage.indexed === shown.messages.length) {
      show({ ...shown, coverage })
      return
    }
    await restoreInbox(view, signal, (value) => {
      if (value.complete && current()) show(value)
    })
  }

  async function startImport(retryFailures = false) {
    const view = active.current
    const base = latest.current
    if (!view || !base?.complete || busy || checking || importer.current) return
    if (!navigator.onLine) {
      setNotice('You are offline. Reconnect to import.')
      return
    }
    const run = new AbortController()
    importer.current = run
    const current = () => importer.current === run && active.current === view
    setWorking('import')
    setNotice('')
    try {
      const result = await importMessages(view, base, {
        signal: run.signal,
        retryFailures,
        publish: (value) => {
          if (current()) show(value)
        },
      })
      if (current() && result.indexed !== latest.current?.messages.length)
        await reconcile(view, current)
    } catch (error) {
      if (!current()) return
      const code = error instanceof CacheError ? error.code : null
      if (code !== 'busy' && code !== 'quota') {
        fail(error)
        return
      }
      setNotice(
        code === 'busy'
          ? 'Import unavailable while another tab is importing this mailbox. Try again when it stops.'
          : 'Browser storage is full. Import stopped. Saved messages were kept.',
      )
      try {
        await reconcile(view, current)
      } catch (failure) {
        if (current()) fail(failure)
      }
    } finally {
      if (importer.current === run) {
        importer.current = null
        setWorking(null)
      }
    }
  }

  /** Resolves false when nothing was saved, so the caller can keep it. */
  async function correct(change: CorrectionChange | 'reset') {
    const view = active.current
    if (!view) return false
    if (change !== 'reset' && !('remove' in change))
      try {
        correction(change)
      } catch {
        // A malformed sender address is bad mail, not damaged storage.
        setNotice(
          'This sender’s address cannot be saved. The change lasts until you reload.',
        )
        return false
      }
    try {
      const next = await view.correct(change)
      if (active.current === view) setCorrections(next)
      return true
    } catch (error) {
      if (active.current !== view) return false
      if (error instanceof CacheError && error.code === 'quota')
        setNotice(
          'This change was not saved. Storage is full or has 1,000 changes. It lasts until you reload.',
        )
      else fail(error)
      return false
    }
  }

  /** Applies Gmail's changes to saved mail, then shows what was saved. */
  async function checkChanges(recheck = false) {
    const view = active.current
    if (!view || !latest.current?.complete || busy || checking) return
    if (importer.current) return
    if (!navigator.onLine) {
      setNotice('You are offline. Reconnect to check for changes.')
      return
    }
    const run = new AbortController()
    importer.current = run
    const current = () => importer.current === run && active.current === view
    setWorking('refresh')
    setNotice('')
    try {
      let touched: string[] | null = null
      try {
        const result = await view.refresh({ signal: run.signal, recheck })
        if (!current()) return
        touched = result.touched
        setNotice(refreshNotice(result))
      } catch (error) {
        if (!current()) return
        const code = error instanceof CacheError ? error.code : null
        if (code === 'busy' || code === 'quota')
          setNotice(
            code === 'busy'
              ? 'Another tab is using this mailbox cache. Try again when it stops.'
              : 'Browser storage is full. Saved messages were kept.',
          )
        else if (!run.signal.aborted) throw error
        else if (navigator.onLine)
          setNotice('Check stopped. Changes already applied were kept.')
      }
      const signal = operation.current?.signal
      if (!signal) return
      await restoreInbox(view, signal, (value) => {
        if (!value.complete || !current()) return
        show(value)
        if (touched?.length) {
          const ids = touched
          setRefreshed((old) => new Set([...old, ...ids]))
        }
      })
    } catch (error) {
      if (current()) fail(error)
    } finally {
      if (importer.current === run) {
        importer.current = null
        setWorking(null)
      }
    }
  }

  function pauseImport() {
    importer.current?.abort()
  }

  async function cancelImport() {
    const view = active.current
    if (!view || busy) return
    const current = () => active.current === view
    abandonImport()
    setBusy(true)
    setNotice('')
    try {
      try {
        await view.cancel()
      } catch (error) {
        // The import may have finished first. Reconciling validates the rows.
        if (!(error instanceof CacheError && error.code === 'invalid'))
          throw error
      }
      await reconcile(view, current)
    } catch (error) {
      if (current()) fail(error)
    } finally {
      if (current()) setBusy(false)
    }
  }

  async function perform(action: Action, limit = 100) {
    if (action === 'lock') {
      reset('Cache locked. Existing consent is unchanged.')
      return
    }
    if (busy) return
    const version = auth.getSnapshot().version
    const deletion =
      action === 'clear' ||
      action === 'disconnect-delete' ||
      action === 'clear-all'
    // A stopped run must not report over the deletion result.
    if (deletion) abandonImport()
    if (action === 'clear-all') reset('')
    const op = operation.current ?? new AbortController()
    operation.current = op
    const current = () =>
      !op.signal.aborted && auth.getSnapshot().version === version
    setBusy(true)
    setChecking(false)
    setNotice('')
    const invalidate = () => {
      if (!current()) return
      reset('Cache changed in another tab or became unavailable. Verify again.')
      clear.current()
    }
    try {
      if (deletion) {
        let result = 'Local deletion failed. Records may remain.'
        try {
          if (action === 'clear-all')
            await GmailCacheBridge.maintain('clear-all')
          else if (active.current) await active.current.clear()
          else return
          result =
            action === 'clear-all'
              ? 'All local mailbox caches cleared.'
              : 'Current mailbox cache cleared.'
        } finally {
          if (current()) {
            clear.current()
            if (action === 'disconnect-delete') void auth.disconnect(false)
            reset(result)
          }
        }
        return
      }
      if (action === 'renew') {
        const info = await active.current?.renew()
        if (current() && info) {
          setStatus(info)
          setSuspended(false)
          setNotice('Retention renewed for 30 days.')
        }
        return
      }
      const view = await bridge.workspace(action, op.signal, limit, invalidate)
      const info = await view.status()
      const choices = await view.corrections()
      if (!current()) {
        view.close()
        return
      }
      active.current = view
      setStatus(info)
      setCorrections(choices)
      setSuspended(false)
      if (action === 'restore' || action === 'enable')
        void restore(view, op.signal)
    } catch (error) {
      if (current()) {
        if (active.current) clear.current()
        reset(explain(error))
      }
    } finally {
      if (current()) setBusy(false)
    }
  }
  return {
    status: checking ? null : status,
    restored:
      restored && !suspended && restored.version === auth.getSnapshot().version
        ? restored
        : null,
    notice,
    busy: busy || checking,
    perform,
    importing: working === 'import',
    refreshing: working === 'refresh',
    refreshed,
    corrections: status && !suspended ? corrections : none,
    correct,
    checkChanges,
    /** Call when the live sample reloads, because it is newest again. */
    forgetRefreshed: () => setRefreshed(new Set()),
    startImport,
    pauseImport,
    cancelImport,
  }
}
