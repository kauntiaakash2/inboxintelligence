import { useCallback, useEffect, useMemo, useState } from 'react'
import { GmailSendTransport } from '../repositories/gmailSend'
import { GmailAuthorization } from '../services/gmailAuthorization'
import { GmailIdentity } from '../services/gmailIdentity'

export type SendingState =
  | 'loading'
  | 'needed'
  | 'waiting'
  | 'checking'
  | 'allowed'
  | 'mismatch'
  | 'error'

/**
 * Permission to send, kept apart from read access. It lives in memory, ends
 * with the connected session, and counts only once Google confirms that it is
 * for the same mailbox.
 */
export function useSending(mailbox: GmailAuthorization, clientId: string) {
  const sender = useMemo(
    () => new GmailAuthorization({ clientId, send: true }),
    [clientId],
  )
  const [state, setState] = useState<SendingState>('loading')
  const [account, setAccount] = useState<{
    version: number
    email: string
  } | null>(null)
  useEffect(() => {
    let version = mailbox.getSnapshot().version
    const unsubscribe = mailbox.subscribe(() => {
      const next = mailbox.getSnapshot().version
      if (next === version) return
      version = next
      setAccount(null)
      setState('loading')
      void sender.disconnect(false)
    })
    return () => {
      unsubscribe()
      void sender.disconnect(false)
    }
  }, [mailbox, sender])
  const email = account?.email
  useEffect(() => {
    if (!email) return
    let run: AbortController | null = null
    const unsubscribe = sender.subscribe(() => {
      const { status } = sender.getSnapshot()
      run?.abort()
      if (status !== 'connected') {
        // Keep the wrong-account warning while Google gets ready again.
        if (status === 'preparing')
          setState((old) => (old === 'mismatch' ? old : 'loading'))
        if (status === 'ready')
          setState((old) => (old === 'mismatch' ? old : 'needed'))
        if (status === 'authorizing') setState('waiting')
        if (status === 'error') setState('error')
        if (status === 'expired') {
          setState('loading')
          void sender.prepare()
        }
        return
      }
      const current = new AbortController()
      run = current
      setState('checking')
      new GmailIdentity(sender, current.signal).profile().then(
        (found) => {
          if (current.signal.aborted) return
          if (found.toLowerCase() === email.toLowerCase()) {
            setState('allowed')
            return
          }
          setState('mismatch')
          void sender.disconnect(false).then(() => sender.prepare())
        },
        () => {
          if (current.signal.aborted) return
          void sender.disconnect(false)
          setState('error')
        },
      )
    })
    void sender.prepare()
    return () => {
      unsubscribe()
      run?.abort()
    }
  }, [sender, email])

  /** The connected address, asked for once per session. */
  const identify = useCallback(async () => {
    const { version } = mailbox.getSnapshot()
    if (account?.version === version) return account.email
    const found = await new GmailIdentity(
      mailbox,
      new AbortController().signal,
    ).profile()
    if (mailbox.getSnapshot().version !== version) throw new Error('changed')
    setAccount({ version, email: found })
    return found
  }, [mailbox, account])
  return {
    state,
    identify,
    /** Call directly from a click, or the browser blocks Google's window. */
    allow: () => {
      if (sender.getSnapshot().status === 'ready') sender.authorize()
      else void sender.prepare()
    },
    transport: () => new GmailSendTransport(sender),
  }
}
