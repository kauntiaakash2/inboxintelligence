import { MailCacheSettings } from '../features/settings/MailCacheSettings'
import { useMailboxCache } from '../hooks/useMailboxCache'
import { mergeMessages } from '../features/inbox/mergeMessages'
import { describeRestored } from '../services/restoreInbox'
import { flushSync } from 'react-dom'
import { useMessageReader } from '../hooks/useMessageReader'
import { ReaderDiagnostics } from '../features/reader/ReaderBody'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  useDashboardNavigation,
  type DashboardView,
} from './useDashboardNavigation'
import { Check, RefreshCw, Search, PanelLeft, ShieldCheck } from 'lucide-react'
import {
  type ClassifiedMessage,
  type EmailCategory,
  type EmailRepository,
  type Priority,
} from '../domain/models'
import { MockEmailRepository } from '../repositories/mockEmailRepository'
import { calculateMetrics } from '../services/metrics'
import { GmailAuthorization } from '../services/gmailAuthorization'
import { GmailConnection } from '../features/settings/GmailConnection'
import { GmailDiagnostics } from '../features/settings/GmailDiagnostics'
import { ComposeDialog, emptyDraft } from '../features/compose/ComposeDialog'
import type { ComposeKind } from '../features/inbox/MessageContent'
import {
  forwardDraft,
  replyDraft,
  type Draft,
  type Recipient,
} from '../features/compose/draft'
import { useSending } from '../hooks/useSending'
import { sendingEnabled } from '../services/sendingEnabled'
import { useConversation } from '../hooks/useConversation'
import { classify } from '../features/classification/classify'
import { useMailbox } from '../hooks/useMailbox'
import { selectMessages } from '../features/inbox/selectMessages'
import { summarize } from '../features/analytics/summarize'
import { InsightsView } from '../features/analytics/InsightsView'
import {
  describeSender,
  profileSenders,
} from '../features/patterns/senderPatterns'
import {
  applyCorrections,
  changeCorrections,
  type Correction,
  type CorrectionChange,
} from '../domain/corrections'
import { MessageList } from '../features/inbox/MessageList'
import { MessageDetail } from '../features/inbox/MessageDetail'
import { MessageReadingPane } from '../features/inbox/MessageReadingPane'
import { WorkspaceSettings } from '../features/settings/WorkspaceSettings'
import {
  useWorkspacePreferences,
  useWideReadingPane,
} from '../features/settings/workspacePreferences'
import '../styles/workspace.css'
import { StatusPanel } from '../components/common/StatusPanel'
import { PreferenceStore } from '../repositories/preferenceStore'
import { usePreferences } from '../hooks/usePreferences'
import {
  OnboardingWizard,
  type SetupStep,
} from '../features/onboarding/OnboardingWizard'
import { WorkspaceNavigation } from '../components/layout/WorkspaceNavigation'
import { Disclosure } from '../components/common/Disclosure'
import { PreferenceSettings } from '../features/settings/PreferenceSettings'
import {
  orderCategories,
  orderMessagesForDisplay,
  enabledFocus,
} from '../features/onboarding/personalize'
const repository = new MockEmailRepository()
const demoIdentity = { name: 'Demo User', address: 'you@inbox.example' }
const noCorrections: Correction[] = []
export function App({
  emailRepository = repository,
  authorization: suppliedAuthorization,
  preferenceStore: suppliedPreferenceStore,
}: {
  emailRepository?: EmailRepository
  authorization?: GmailAuthorization
  preferenceStore?: PreferenceStore
}) {
  const workspace = useWorkspacePreferences()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const closeDrawer = useCallback(() => setDrawerOpen(false), [])
  const { view, setView } = useDashboardNavigation(
    workspace.preferences.defaultView,
  )
  const usePane = useWideReadingPane(
    workspace.preferences.readingLayout === 'split',
  )
  const searchInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (
        event.key !== '/' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.defaultPrevented ||
        document.querySelector('dialog[open]')
      )
        return
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('input,textarea,select,[contenteditable="true"]')
      )
        return
      event.preventDefault()
      searchInput.current?.focus()
    }
    document.addEventListener('keydown', focusSearch)
    return () => document.removeEventListener('keydown', focusSearch)
  }, [])
  const [preferenceStore] = useState(
    () => suppliedPreferenceStore ?? new PreferenceStore(),
  )
  const personalization = usePreferences(preferenceStore)
  const [editor, setEditor] = useState<{
    step: SetupStep
    generation: number
  } | null>(null)
  const [editorGeneration, setEditorGeneration] = useState(0)
  const openSetup = (step: SetupStep = 1) => {
    setEditorGeneration((value) => value + 1)
    setEditor({ step, generation: editorGeneration + 1 })
  }
  const dismissSetup = () => {
    if (!personalization.preferences) personalization.skip()
    setEditor(null)
  }
  const [authorization] = useState(
    () =>
      suppliedAuthorization ??
      new GmailAuthorization({
        clientId: import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '',
      }),
  )
  const mailbox = useMailbox(emailRepository, authorization)
  const { isLive, clearLive } = mailbox
  const clearPrivate = useRef(() => {})
  const cache = useMailboxCache(authorization, () => clearPrivate.current())
  const restored = isLive ? cache.restored : null
  const refresh = () => {
    cache.forgetRefreshed()
    mailbox.refresh()
  }
  const loaded = useMemo(
    () =>
      restored
        ? mergeMessages(mailbox.messages, restored.messages, cache.refreshed)
        : mailbox.messages,
    [mailbox.messages, restored, cache.refreshed],
  )
  // Choices made while storage is locked last for this account session only.
  const session = isLive ? `gmail-${mailbox.auth.version}` : 'mock'
  const [choices, setChoices] = useState<{
    session: string
    list: Correction[]
  }>({ session, list: [] })
  const activeSession = useRef(session)
  useEffect(() => {
    activeSession.current = session
  }, [session])
  const unsaved = choices.session === session ? choices.list : noCorrections
  const saved = isLive ? cache.corrections : noCorrections
  const messages = useMemo(
    () => applyCorrections(loaded, [...saved, ...unsaved]),
    [loaded, saved, unsaved],
  )
  const changeCount = new Set(
    [...saved, ...unsaved].map((item) => item.target + ' ' + item.key),
  ).size
  const profiles = useMemo(() => profileSenders(messages), [messages])
  const correct = async (change: CorrectionChange) => {
    const stored = isLive && (await cache.correct(change))
    // The account changed while saving, so this choice is no longer relevant.
    if (activeSession.current !== session) return
    setChoices((old) => {
      const list = old.session === session ? old.list : []
      return {
        session,
        list: changeCorrections(
          list,
          stored
            ? { target: change.target, key: change.key, remove: true }
            : change,
        ),
      }
    })
  }
  // Saved mail is usable while the live sample loads or after it fails.
  const status = restored?.messages.length ? 'ready' : mailbox.status
  const refreshLabel =
    mailbox.status === 'loading'
      ? isLive
        ? 'Loading Gmail…'
        : 'Loading demo…'
      : isLive
        ? 'Refresh Gmail'
        : 'Refresh demo'
  const sourceLabel = !isLive
    ? 'Mock data'
    : restored?.messages.length
      ? 'Live sample + saved mail'
      : 'Live Gmail sample'
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<EmailCategory | 'All'>('All')
  const [priority, setPriority] = useState<Priority | 'All'>('All')
  const [selection, setSelection] = useState<{
    id: string
    key: string
    view: DashboardView
  } | null>(null)
  useEffect(
    () =>
      authorization.subscribe(() => {
        setSelection(null)
        setQuery('')
        setCategory('All')
        setPriority('All')
      }),
    [authorization],
  )
  const chosen =
    selection?.key === mailbox.key && selection.view === view
      ? selection.id
      : null
  const thread = useConversation(
    isLive ? chosen : null,
    mailbox.key,
    authorization,
  )
  const threadMessages = useMemo(
    () =>
      thread.state.status === 'ready'
        ? applyCorrections(
            thread.state.conversation.messages.map((message) => ({
              ...message,
              classification: classify(message),
            })),
            [...saved, ...unsaved],
          )
        : [],
    [thread.state, saved, unsaved],
  )
  // A conversation can hold messages outside the loaded set.
  const selected =
    [...messages, ...threadMessages].find((message) => message.id === chosen) ??
    null
  // Forget a live message once it leaves the screen. If it came back later, it
  // would request its content again without a click. Demo mail needs no request,
  // so Back can still return to it.
  if (isLive && selection && !selected) setSelection(null)
  const reader = useMessageReader(
    isLive ? (selected?.id ?? null) : null,
    mailbox.key,
    authorization,
  )
  const clearReader = reader.clear
  const clearThread = thread.clear
  useEffect(() => {
    clearPrivate.current = () => {
      clearLive()
      clearReader()
      clearThread()
      setSelection(null)
      setQuery('')
      setCategory('All')
      setPriority('All')
    }
  }, [clearLive, clearReader, clearThread])
  useEffect(() => {
    const leave = () =>
      flushSync(() => {
        clearReader()
        setSelection(null)
      })
    window.addEventListener('pagehide', leave)
    return () => window.removeEventListener('pagehide', leave)
  }, [clearReader])
  const setSelected = (message: { id: string }) => {
    if (selected?.id === message.id) return
    reader.clear()
    setSelection({ id: message.id, key: mailbox.key, view })
  }
  const sending = useSending(
    authorization,
    import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '',
  )
  const [compose, setCompose] = useState<{
    title: string
    draft: Draft
    from: Recipient
    session: string
  } | null>(null)
  const [composeNotice, setComposeNotice] = useState('')
  // A draft can quote private mail, so it ends with the account's session.
  if (compose && compose.session !== session) setCompose(null)
  useEffect(() => {
    const leave = () => flushSync(() => setCompose(null))
    window.addEventListener('pagehide', leave)
    return () => window.removeEventListener('pagehide', leave)
  }, [])
  const startCompose = async (
    title: string,
    draft: (from: Recipient) => Draft,
  ) => {
    setComposeNotice('')
    try {
      const from = isLive
        ? { name: '', address: await sending.identify() }
        : demoIdentity
      if (activeSession.current === session)
        setCompose({ title, draft: draft(from), from, session })
    } catch {
      if (activeSession.current === session)
        setComposeNotice('Your Gmail address could not be checked. Try again.')
    }
  }
  const opened = reader.state.status === 'ready' ? reader.state.content : null
  const composeFrom = (message: ClassifiedMessage, kind: ComposeKind) => {
    const original = {
      ...message,
      body: opened?.text ?? message.body ?? message.snippet,
      ...(opened ? { ...opened.recipients, ...opened.reply } : {}),
    }
    const missing = [
      opened?.status !== undefined &&
        opened.status !== 'text' &&
        'Some of the original could not be quoted.',
      kind === 'forward' &&
        opened?.attachments.length &&
        'The original’s attachments are not included.',
    ].filter(Boolean)
    void startCompose(
      { reply: 'Reply', 'reply-all': 'Reply all', forward: 'Forward' }[kind],
      (from) => {
        const draft =
          kind === 'forward'
            ? forwardDraft(original)
            : replyDraft(original, from, kind === 'reply-all')
        const notice = [draft.notice, ...missing].filter(Boolean).join(' ')
        return notice ? { ...draft, notice } : draft
      },
    )
  }
  const canCompose = !isLive || sendingEnabled
  const context = selected
    ? {
        sender: describeSender(selected, profiles),
        // A live reply quotes the opened message, so it waits for the content.
        onCompose:
          !isLive || (sendingEnabled && opened)
            ? (kind: ComposeKind) => composeFrom(selected, kind)
            : undefined,
        others: opened
          ? `${opened.recipients.to} ${opened.recipients.cc}`
          : `${selected.to ?? ''} ${selected.cc ?? ''}`,
        conversation: isLive
          ? {
              state: thread.state,
              onLoad: () => void thread.load(),
              onOpen: setSelected,
            }
          : undefined,
        correction: {
          saved: isLive && Boolean(cache.status),
          isLive,
          onChange: (change: CorrectionChange) => void correct(change),
        },
      }
    : {}
  const closeSelection = () => {
    reader.clear()
    const row = document.querySelector<HTMLButtonElement>(
      '.mail-row[aria-current="true"]',
    )
    setSelection(null)
    if (row) row.focus()
    else searchInput.current?.focus()
  }
  const stats = summarize(messages)
  const displayCategories = orderCategories(
    stats.categories,
    personalization.preferences,
  )
  const displayMessages = orderMessagesForDisplay(
    messages,
    personalization.preferences,
  )
  const focusActive = enabledFocus(personalization.preferences).length > 0
  const metrics = calculateMetrics(
    mailbox.events,
    isLive ? 'real' : 'synthetic',
  )
  const visible = selectMessages(displayMessages, query, category, priority)
  const resetFilters = () => {
    setQuery('')
    setCategory('All')
    setPriority('All')
  }
  const openCategory = (value: EmailCategory) => {
    setCategory(value)
    setPriority('All')
    setQuery('')
    setView('Inbox explorer')
  }
  return (
    <div
      className={`app-shell email-workspace ${view === 'Inbox explorer' ? 'is-inbox' : ''} density-${workspace.preferences.density} sidebar-${workspace.preferences.sidebarState}`}
      data-load-status={status}
      data-retained-live-message-count={mailbox.retainedLiveMessageCount}
    >
      <a className="skip-link" href="#main-content">
        Skip to workspace
      </a>
      <WorkspaceNavigation
        view={view}
        onNavigate={setView}
        collapsed={workspace.preferences.sidebarState === 'collapsed'}
        drawerOpen={drawerOpen}
        onClose={closeDrawer}
      />
      <div className="main-shell">
        <header className="topbar">
          <button
            className="button sidebar-toggle desktop-toggle"
            aria-expanded={workspace.preferences.sidebarState === 'expanded'}
            aria-controls="desktop-navigation"
            aria-label={
              workspace.preferences.sidebarState === 'expanded'
                ? 'Collapse sidebar'
                : 'Expand sidebar'
            }
            title={
              workspace.preferences.sidebarState === 'expanded'
                ? 'Collapse sidebar'
                : 'Expand sidebar'
            }
            onClick={() =>
              workspace.save({
                ...workspace.preferences,
                sidebarState:
                  workspace.preferences.sidebarState === 'expanded'
                    ? 'collapsed'
                    : 'expanded',
              })
            }
          >
            <PanelLeft size={20} />
          </button>
          <button
            className="button sidebar-toggle mobile-toggle"
            aria-label="Open navigation"
            aria-expanded={drawerOpen}
            aria-controls="mobile-navigation"
            onClick={() => setDrawerOpen(true)}
          >
            <PanelLeft size={20} />
          </button>
          <form
            className="workspace-search"
            role="search"
            onSubmit={(event) => {
              event.preventDefault()
              setView('Inbox explorer')
            }}
          >
            <label className="search-input">
              <Search size={20} />
              <input
                ref={searchInput}
                aria-label="Search messages"
                aria-describedby="workspace-search-help"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value)
                  setView('Inbox explorer')
                }}
                placeholder="Search loaded messages"
              />
              <kbd aria-hidden="true">/</kbd>
            </label>
            <span id="workspace-search-help" className="sr-only">
              Sender, subject and mock snippets · local search, no Gmail
              operators
            </span>
          </form>
          <Disclosure
            label={sourceLabel}
            className="source-disclosure"
            attention={
              mailbox.auth.status === 'error' ||
              mailbox.auth.status === 'expired'
            }
          >
            <GmailConnection
              authorization={authorization}
              state={mailbox.auth}
            />
            <p>
              {isLive
                ? 'Inbox sync reads metadata only, excluding Spam and Trash. Opening a message requests its full content. Remote images stay blocked until you allow them. Attachment downloads are not supported.'
                : 'All messages, insights and processing metrics are synthetic. Gmail is not connected.'}{' '}
              Live mail and tokens stay in session memory.
            </p>
            <ReaderDiagnostics metrics={reader.metrics} />
            {isLive && mailbox.diagnostics && (
              <GmailDiagnostics
                diagnostics={mailbox.diagnostics}
                durationMs={mailbox.durationMs}
              />
            )}
            {mailbox.status === 'ready' && (
              <p>
                <strong>
                  {isLive
                    ? 'Gmail sample processing complete'
                    : 'Demo processing complete'}
                </strong>{' '}
                · {metrics.indexed} indexed · {metrics.classified}{' '}
                classifications ·{' '}
                {mailbox.messages.filter((m) => m.classification.novel).length}{' '}
                need a closer look
              </p>
            )}
          </Disclosure>
        </header>
        <main id="main-content" tabIndex={-1}>
          <div className="page-heading">
            <div>
              <h1>
                {view === 'Inbox explorer'
                  ? 'Inbox'
                  : view === 'Settings'
                    ? 'Settings'
                    : 'Insights'}
              </h1>
              <p>
                {sourceLabel} ·{' '}
                {view === 'Inbox explorer'
                  ? `${stats.unread} unread · loaded set`
                  : 'Loaded messages only'}
              </p>
            </div>
            <div className="workspace-actions">
              {canCompose && view === 'Inbox explorer' && (
                <button
                  className="button"
                  onClick={() =>
                    void startCompose('New message', () => emptyDraft)
                  }
                >
                  Compose
                </button>
              )}
              <button
                className="button refresh"
                aria-label={refreshLabel}
                title={refreshLabel}
                disabled={mailbox.status === 'loading'}
                onClick={refresh}
              >
                <RefreshCw
                  size={16}
                  className={mailbox.status === 'loading' ? 'spinning' : ''}
                />
                <span className="refresh-label">{refreshLabel}</span>
              </button>
              {view === 'Inbox explorer' && (
                <Disclosure
                  label={`Filters${category !== 'All' || priority !== 'All' ? ' · active' : ''}`}
                  className="filter-disclosure"
                >
                  <div className="filter-toolbar">
                    <label className="select-label">
                      Category
                      <select
                        aria-label="Category"
                        value={category}
                        onChange={(event) =>
                          setCategory(
                            event.target.value as EmailCategory | 'All',
                          )
                        }
                      >
                        <option value="All">All categories</option>
                        {displayCategories.map(({ name }) => (
                          <option key={name}>{name}</option>
                        ))}
                      </select>
                    </label>
                    <label className="select-label">
                      Priority
                      <select
                        aria-label="Priority"
                        value={priority}
                        onChange={(event) =>
                          setPriority(event.target.value as Priority | 'All')
                        }
                      >
                        <option value="All">All priorities</option>
                        {['High', 'Medium', 'Low'].map((name) => (
                          <option key={name}>{name}</option>
                        ))}
                      </select>
                    </label>
                    <button className="text-button" onClick={resetFilters}>
                      Reset filters
                    </button>
                  </div>
                </Disclosure>
              )}
            </div>
          </div>
          {editor ? (
            <OnboardingWizard
              key={editor.generation}
              initial={personalization.preferences}
              startStep={editor.step}
              onSave={(preferences) => {
                personalization.save(preferences)
                setEditor(null)
              }}
              onDismiss={dismissSetup}
            />
          ) : !personalization.preferences ? (
            <div
              className="setup-invitation"
              aria-label="Optional personalization"
            >
              <span>Make this view yours.</span>
              <button className="text-button" onClick={() => openSetup()}>
                Set up your view
              </button>
              <button className="text-button" onClick={personalization.skip}>
                Skip setup
              </button>
            </div>
          ) : null}
          {personalization.notice && (
            <p className="preference-notice" role="status">
              {personalization.notice}
            </p>
          )}
          {isLive && (
            <p
              className="coverage-note"
              role="status"
              // Counts change every second while importing.
              aria-live={cache.importing ? 'off' : undefined}
            >
              {mailbox.hidden
                ? 'Live sample cleared. Choose Refresh Gmail to reload.'
                : mailbox.coverage
                  ? `${mailbox.coverage.loaded} of ${mailbox.coverage.discovered} selected messages loaded; ${mailbox.coverage.failed} failed. ${mailbox.coverage.hasMore ? 'More messages exist outside this sample.' : 'End of this listing reached.'} Spam and Trash excluded; this is not a full-mailbox sync.`
                  : mailbox.status === 'error'
                    ? 'Live sample unavailable. Choose Refresh Gmail to retry.'
                    : mailbox.progress
                      ? `Loading ${mailbox.progress.phase}: ${mailbox.progress.completed} of ${mailbox.progress.total}. Partial coverage only.`
                      : 'Preparing the newest-message sample.'}
              {restored && ` ${describeRestored(restored)}`}
            </p>
          )}
          {view === 'Settings' && (
            <MailCacheSettings
              key={mailbox.auth.version}
              cache={cache}
              auth={mailbox.auth}
              authorization={authorization}
            />
          )}
          {status === 'loading' ? (
            <StatusPanel
              title={isLive ? 'Reading Gmail metadata' : 'Preparing your demo'}
              description={
                isLive
                  ? 'Retrieving up to 100 messages with read-only requests. You can disconnect to cancel.'
                  : 'Loading synthetic messages and applying local classification rules.'
              }
            />
          ) : status === 'error' ? (
            <StatusPanel
              error
              title={
                isLive
                  ? 'Gmail metadata could not load'
                  : 'The demo could not load'
              }
              description={mailbox.error}
              action="Try again"
              onAction={refresh}
            />
          ) : (
            <>
              {view === 'Inbox explorer' && (
                <div
                  className={`inbox-reading-layout ${usePane && selected ? 'has-reading-pane' : ''}`}
                >
                  <section className="panel inbox-panel">
                    <div className="results-heading">
                      <strong>{visible.length} messages</strong>
                      <span className="unread-count">
                        {stats.unread} unread
                      </span>
                      <span>
                        {!isLive
                          ? 'Synthetic mailbox'
                          : restored?.messages.length
                            ? 'Gmail sample + saved mail'
                            : 'Gmail sample'}{' '}
                        ·{' '}
                        {focusActive
                          ? 'your focus within rule-priority bands'
                          : 'newest first'}
                      </span>
                    </div>
                    {visible.length ? (
                      <MessageList
                        workspace
                        items={visible}
                        selectedId={selected?.id}
                        onSelect={setSelected}
                      />
                    ) : (
                      <StatusPanel
                        title="No messages found"
                        description={
                          isLive
                            ? 'This sample may be empty or no messages match. Clear filters or refresh the Gmail sample.'
                            : 'Try another search or clear your filters to explore the demo mailbox.'
                        }
                        action="Clear filters"
                        onAction={resetFilters}
                      />
                    )}
                  </section>
                  {usePane && selected && (
                    <MessageReadingPane
                      message={selected}
                      isLive={isLive}
                      reader={reader.state}
                      onRetry={reader.retry}
                      diagnosticsEnabled={reader.diagnosticsEnabled}
                      structure={reader.structure}
                      onToggleDiagnostics={reader.toggleDiagnostics}
                      {...context}
                      onClose={closeSelection}
                    />
                  )}
                </div>
              )}
              {(view === 'Analytics' || view === 'Overview') && (
                <InsightsView
                  messages={messages}
                  isLive={isLive}
                  sourceLabel={sourceLabel}
                  preferences={personalization.preferences}
                  metrics={metrics}
                  onOpenCategory={openCategory}
                  onOpenHigh={() => {
                    setPriority('High')
                    setCategory('All')
                    setQuery('')
                    setView('Inbox explorer')
                  }}
                />
              )}
              {view === 'Settings' && (
                <div className="settings-grid">
                  <section className="panel">
                    <h2>Your category changes</h2>
                    <p>
                      {changeCount} saved for messages and senders.{' '}
                      {isLive && !cache.status
                        ? 'Changes saved earlier appear after you unlock storage.'
                        : 'Resetting restores the rule results.'}
                    </p>
                    <button
                      className="button"
                      disabled={!changeCount}
                      onClick={() => {
                        if (
                          !window.confirm(
                            'Reset all your category and priority changes?',
                          )
                        )
                          return
                        setChoices({ session, list: [] })
                        if (saved.length) void cache.correct('reset')
                      }}
                    >
                      Reset all changes
                    </button>
                  </section>
                  <WorkspaceSettings
                    preferences={workspace.preferences}
                    notice={workspace.notice}
                    onChange={workspace.save}
                    onReset={workspace.reset}
                  />
                  <PreferenceSettings
                    preferences={personalization.preferences}
                    onEdit={(step) => openSetup(step)}
                    onReset={() => {
                      personalization.reset()
                      setEditor(null)
                    }}
                  />

                  <section className="panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Data source</h2>
                        <p>A clear boundary between demo and personal data.</p>
                      </div>
                      <span className="mock-pill">{sourceLabel}</span>
                    </div>
                    <div className="setting-row">
                      <div>
                        <strong>
                          {isLive
                            ? 'Gmail metadata adapter'
                            : 'Synthetic repository'}
                        </strong>
                        <p>
                          {stats.total}{' '}
                          {isLive
                            ? 'loaded metadata records'
                            : 'generated messages'}
                          .{' '}
                          {restored?.messages.length
                            ? 'Includes saved mail from this browser.'
                            : 'Session memory only.'}
                        </p>
                      </div>
                      <span className="connected-label">
                        <Check size={15} /> Active
                      </span>
                    </div>
                    <div className="setting-row">
                      <div>
                        <strong>Gmail connection</strong>
                        <p>
                          Read-only authorization starts only with your explicit
                          action. The source menu disconnects and requests
                          Google revocation.
                        </p>
                      </div>
                      <span className="tag">{mailbox.auth.status}</span>
                    </div>
                  </section>
                  <section className="panel privacy-panel">
                    <ShieldCheck size={30} />
                    <h2>Privacy starts with less.</h2>
                    <p>
                      Mock data is the default. The live sample reads metadata
                      for up to 100 messages. An import you start can save
                      metadata for up to 5,000 in this browser. Opening a
                      message requests its full content. Messages and tokens
                      stay in application memory unless you turn on local
                      mailbox storage, which never includes tokens or message
                      bodies. Loading remote images can reveal an open to their
                      hosts. No external AI services are used.
                    </p>
                    <ul>
                      <li>Isolated formatted email and two text views</li>
                      <li>No browser token storage</li>
                      <li>In-memory instrumentation without message content</li>
                      <li>No analytics or tracking services</li>
                    </ul>
                    <p>
                      Reloading resets authorization and message state. Declared
                      personalization preferences persist locally until cleared.
                      The source menu disconnects and requests revocation.
                      Neither deletes local mailbox storage. Export remains
                      planned.
                    </p>
                  </section>
                </div>
              )}
            </>
          )}
          {composeNotice && (
            <p className="display-notice" role="status">
              {composeNotice}
            </p>
          )}
          {view !== 'Settings' && workspace.notice && (
            <p className="display-notice" role="status">
              {workspace.notice}
            </p>
          )}
        </main>
      </div>
      {compose && (
        <ComposeDialog
          title={compose.title}
          initial={compose.draft}
          from={compose.from}
          gmail={
            isLive
              ? {
                  state: sending.state,
                  allow: sending.allow,
                  transport: sending.transport,
                  onInterrupted: () =>
                    setComposeNotice(
                      'Your session ended while a message was being sent. Check your sent mail in Gmail.',
                    ),
                }
              : undefined
          }
          onClose={() => setCompose(null)}
        />
      )}
      {selected && !(view === 'Inbox explorer' && usePane) && (
        <MessageDetail
          message={selected}
          isLive={isLive}
          reader={reader.state}
          onRetry={reader.retry}
          diagnosticsEnabled={reader.diagnosticsEnabled}
          structure={reader.structure}
          onToggleDiagnostics={reader.toggleDiagnostics}
          {...context}
          onClose={closeSelection}
        />
      )}
    </div>
  )
}
