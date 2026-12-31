import { useCallback, useEffect, useRef, useState } from 'react'
import {
  loadConversation,
  type Conversation,
} from '../repositories/gmailConversation'
import type { GmailAuthorization } from '../services/gmailAuthorization'
import { safeGmailError } from '../services/gmailErrors'

export type ConversationState =
  | { status: 'idle' | 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; conversation: Conversation }
const idle: ConversationState = { status: 'idle' }

/** Memory only. Ends with the session or on a message outside the thread. */
export function useConversation(
  selected: string | null,
  session: string,
  authorization: GmailAuthorization,
) {
  const [result, setResult] = useState<{
    session: string
    opened: string
    state: ConversationState
  } | null>(null)
  const active = useRef<AbortController | null>(null)
  const clear = useCallback(() => {
    active.current?.abort()
    active.current = null
    setResult(null)
  }, [])
  const belongs =
    result !== null &&
    result.session === session &&
    selected !== null &&
    (result.opened === selected ||
      (result.state.status === 'ready' &&
        result.state.conversation.messages.some((m) => m.id === selected)))
  // Forget it at once, so reopening a message starts from a new click.
  if (result && !belongs) setResult(null)
  useEffect(() => {
    if (!belongs) active.current?.abort()
  }, [belongs])
  useEffect(() => {
    window.addEventListener('pagehide', clear)
    return () => {
      window.removeEventListener('pagehide', clear)
      active.current?.abort()
    }
  }, [clear])
  async function load() {
    if (!selected) return
    active.current?.abort()
    const run = new AbortController()
    active.current = run
    const report = (state: ConversationState) => {
      if (active.current === run && !run.signal.aborted)
        setResult({ session, opened: selected, state })
    }
    report({ status: 'loading' })
    try {
      const conversation = await loadConversation(
        { authorization, signal: run.signal },
        selected,
      )
      report({ status: 'ready', conversation })
    } catch (error) {
      report({ status: 'error', message: safeGmailError(error) })
    }
  }
  return { state: belongs ? result.state : idle, load, clear }
}
