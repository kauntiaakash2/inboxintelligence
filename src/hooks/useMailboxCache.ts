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
import { CacheError } from '../repositories/mailCache/contracts'
import { databaseName } from '../repositories/mailCache/database'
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
  const [suspended, setSuspended] = useState(false)
  const reset = useCallback(
    (message: string) => {
      operation.current?.abort()
      operation.current = null
      bridge.close()
      active.current = null
      setBusy(false)
      setChecking(false)
      setStatus(null)
      setRestored(null)
      setSuspended(false)
      setNotice(message)
    },
    [bridge],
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
    const leave = () => flushSync(() => setSuspended(true))
    window.addEventListener('pagehide', leave)
    return () => window.removeEventListener('pagehide', leave)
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

  async function restore(view: Admission, signal: AbortSignal) {
    const version = auth.getSnapshot().version
    const current = () => active.current === view && !signal.aborted
    try {
      await restoreInbox(view, signal, (value) => {
        if (current()) setRestored({ ...value, version })
      })
    } catch (error) {
      if (current()) reset(explain(error))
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
      if (!current()) {
        view.close()
        return
      }
      active.current = view
      setStatus(info)
      setSuspended(false)
      if (action === 'restore') void restore(view, op.signal)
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
  }
}
