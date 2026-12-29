# Architecture

**Phase 4C.2.** The active session repository now composes [single-attempt discovery and metadata operations](SYNC_DESIGN.md#phase-4c2-request-contract). The [isolated foreground coordinator](HISTORICAL_SYNC.md#phase-4c3-isolated-foreground-coordinator) reuses these without inheriting session retries. Only pure label and validation helpers are shared with storage. No production database opening or profile bridge activation.

**Phase 4B storage boundary.** The [isolated native repository](HISTORICAL_SYNC.md#phase-4b-implemented-subset) is exercised with synthetic test data only. Its injected session resolver is a test seam. The [4C.1 identity bridge](HISTORICAL_SYNC.md#phase-4c1-isolated-gmail-identity-bridge) now supplies a separate verified session resolver. The cache UI and connection to useMailbox remain future work.

## Phase 4A approved design

[ADR 0012](ADR/0012-account-scoped-metadata.md) and the [historical import contract](HISTORICAL_SYNC.md) specify the next local boundary. Existing mailbox state remains in memory. The isolated coordinator accepts a verified session, schedules bounded requests outside storage transactions and publishes only authorized committed projections. The reader and preferences remain separate.

```mermaid
flowchart LR
  GIS[Active read-only grant] --> V[Profile and continuity verifier]
  V --> H[Private session handle]
  H --> C[Foreground coordinator]
  C --> G[List and METADATA]
  G --> N[Normalize and project]
  N --> D[(Atomic control and entries)]
  H --> R[Authorized restore]
  D --> R
  R --> I[Classify and search inbox]
  I -->|Explicit selection| F[Memory-only FULL reader]
```

The selected-message FULL reader has an optional development diagnostic path: fixed repository status/size buckets and MIME parser counters flow to a memory-only disclosure. It starts off and clears with reader/authorization state; the production UI omits it. See [reader design](GMAIL_READER_DESIGN.md) and [finalization review](../quality/PHASE_3B_FINALIZATION_REPORT.md).

## Implemented browser boundary

The static Vite bundle contains synthetic fixtures, domain models, repository adapter, deterministic rules, event instrumentation and React presentation. The only server in development is Vite serving assets. No application backend, remote telemetry or browser database exists. Phase 2 implements explicit GIS authorization and direct Gmail metadata requests; default mode and all automated verification remain synthetic.

```mermaid
flowchart LR
  Fixture[96 synthetic messages] --> Repo[MockEmailRepository
validate and copy]
  Repo --> Load[loadInbox service]
  Load --> Rules[Ordered deterministic rules]
  Rules --> State[React session state]
  Load --> Events[Allowlisted in-memory events]
  State --> Select[Search and combined filters]
  State --> Aggregate[Sender/category/date/priority aggregation]
  Select --> Inbox[Inbox and plain-text dialog]
  Aggregate --> Dashboard[Overview and analytics]
  Events --> Metrics[Simulated processing summary]
```

## Responsibilities and flow

`domain/models.ts` defines the provider-independent contract and planned sync/correction types. Shared domain validation and gmailMetadata reject malformed records before rendering; the mock adapter still validates/copies its fixture. `loadInbox` coordinates one job, classifies each message, records simulated retrieval policy decisions and generic failure events. `selectMessages` composes filters; `summarize` calculates totals from the entire loaded set. App owns navigation, filters and selected message ID. useMailbox owns source/session-safe data, progress, load status and coverage. The dialog uses native modal semantics and text nodes. StatusPanel announces loading, empty and error states.

Each refresh creates a fresh metrics collector. React effect cleanup prevents obsolete jobs updating UI after replacement; Gmail operations additionally use AbortController, request timeouts and source/session keys. Disconnect/expiration invalidates visible data immediately, clears retained mailbox results and aborts obsolete work. loadInbox labels runs as synthetic or real and records deeper-fetch simulation only for synthetic data.

## External dependencies

Runtime: React/React DOM, Lucide icons. Build/test: Vite, Tailwind Vite plugin, TypeScript, ESLint, Vitest, Testing Library Playwright and Prettier. Application assets are bundled; no font CDN or remote email image is requested. GIS is the only dynamically loaded third-party script and loads only after Connect. npm dependencies are a supply-chain boundary; known advisories are in SECURITY.md.

## Implemented Phase 2 authorized data flow

```mermaid
flowchart TB
  Connect[Connect click] --> SDK[On-demand GIS script]
  SDK --> Authorize[Authorize click and Google consent]
  Authorize --> Auth[Scope validation / private in-memory token]
  Auth --> Adapter[GmailEmailRepository / GET-only list and METADATA]
  Adapter --> Google[Google Gmail API]
  Google --> Normalize[gmailMetadata / shared runtime validation]
  Normalize --> Session[useMailbox session memory + coverage]
  Session --> Views[Existing selectors / classifier / React views]
  Auth --> Expire[Disconnect / expiry / 401]
  Expire --> Abort[Cancel requests / clear live state / mock fallback]
```

The browser is a public client and cannot keep a client secret. Identity and Gmail authorization are distinct; a mailbox token is not a SaaS session. No long-lived token storage is allowed. In future phases IndexedDB should hold minimized metadata, profiles, corrections and checkpoint state; sensitive bodies are on-demand with explicit retention controls. See storage ADR.

## Deployment and scaling

Planned: static assets over HTTPS on an owner-approved low-cost host, CSP and security headers, no always-on backend. Client-side navigation currently needs no server routes. Static hosting serves code and must not receive private mailbox events.

Future multi-user operation changes the trust boundary: require application identity, tenant-scoped authorization and keys, encrypted server-side credential custody if offline access is introduced, deletion/retention enforcement, operational monitoring and Google verification review. Do not bolt shared user data onto the current in-memory adapter. Feasibility and cost are unvalidated.

## Phase 2 adapter and state contracts

GmailEmailRepository implements EmailRepository.list(), exposes content-free coverage/progress, follows list pagination for at most 100 unique IDs, and performs at most four concurrent metadata GETs. The request origin/path are fixed; credentials/referrers/cache are suppressed and redirects refused. Each request has a 15-second deadline. 429/5xx retry up to three attempts with bounded jitter and Retry-After; long waits, 401/403 and network failures stop safely. Malformed/failed individual metadata records can yield a labeled partial sample. The metadata adapter requests no snippets, bodies, attachments or writes; Phase 3B adds a separate on-demand FULL read path below.

Google's list guide documents newest-first results. The adapter additionally sorts successful metadata by internalDate. There is no mailbox snapshot transaction: changes during pagination may affect the sample. Unique IDs deduplicate results; durable checkpoints/history/reconciliation remain later work. Spam/Trash are explicitly excluded, and even an exhausted small listing is described as partial coverage of the mailbox.

GmailAuthorization exposes only safe status snapshots to React. Its token never enters hook state or metrics. Versioned snapshots via useSyncExternalStore let useMailbox switch sources safely; selected details store only a message ID plus source key. Refresh reuses the current valid token without opening OAuth automatically. The SDK itself is a new trust boundary; private fields are not protection from same-origin compromise. No additional npm dependency was needed.

## Aggregate measurement boundary

GmailEmailRepository now counts actual fetch invocations by list/metadata operation and actual retries. useMailbox measures the load/classification duration with a monotonic clock and passes numeric summaries to GmailDiagnostics. Per-run data is session-only, replaced on refresh and cleared on disconnect. A retained-live-result count provides privacy-safe state-clearing evidence; no private data/debug/token accessor is exposed. The live owner-run measurement record is separate from fixture metrics and automated test durations.

## Phase 3A declared preference flow

```mermaid
flowchart LR
  User[Explicit setup or Settings action] --> Draft[Controlled form draft]
  Draft --> Validate[Strict version 1 validation]
  Validate --> Store[PreferenceStore / one localStorage key]
  Store --> Hook[usePreferences / safe in-memory fallback]
  Hook --> Display[Pure display-order selectors]
  Classified[Existing classified messages and full aggregates] --> Display
  Display --> UI[All messages and categories remain available]
```

`domain/preferences.ts` defines declared choice unions and the versioned schema. `features/onboarding/personalize.ts` owns documented role/goal mappings and immutable sorting. `PreferenceStore` is the storage boundary; `usePreferences` owns applied choices/notices. `OnboardingWizard` isolates unsaved drafts; `PersonalizationPanel` and `PreferenceSettings` render summaries/actions. App integrates these without replacing useMailbox, auth, classifier or repositories.

Read preferences lazily on mount; do not write in a React effect or auto-connect Gmail. Save/skip/reset are explicit events. Schema errors use defaults; read/write/delete exceptions remain content-free. Unsupported versions are preserved but ignored until explicit save/reset; a future migration must validate input and output. Version 1 is the first preference schema, so there is no legacy migration to invent.

Browser localStorage is the sole durable exception for declared preferences, separate from session-only mail/token/metrics. No IndexedDB, server/profile API, external transfer, cross-tab listener or account association is implemented. One small synchronous string is appropriate here; transactional mail/checkpoint storage remains the responsibility of a future account-scoped IndexedDB layer. See ADR 0005.

## Public/workspace routing and shared design

```mermaid
flowchart TD
  Browser[Document URL] --> Entry[Entry route boundary]
  Entry --> Public[LandingPage at /]
  Public --> Preview[Bundled synthetic fixture only]
  Entry --> Chunk[Lazy App chunk for known /app paths]
  Chunk --> Workspace[Existing App / auth / useMailbox / preferences]
  Workspace --> Views[History API view paths]
  Tokens[Shared semantic CSS tokens] --> Public
  Tokens --> Workspace
```

Entry uses normal document links for public↔workspace transitions and a small useDashboardNavigation hook for four known in-place app views. This is deliberately not a general router framework: no nested route graph, URL-encoded filters or cross-boundary retained mailbox store is needed. popstate restores the view without remounting App. Private values never enter pushState (state is null and paths contain only view names). Direct loads/reloads restore a view while existing auth/data lifecycle rules still apply. Unknown paths render recovery UI; deployed hosts must supply an SPA document fallback.

LandingPage has no auth/mailbox/preference dependency; ProductPreview accepts no data props and derives only synthetic counts with existing pure classify/summarize functions. App is lazy-loaded with an accessible loading status. The public privacy notice is the existing Markdown file emitted as a static URL, not a new policy/service. No server, account authentication, tracker, remote font, template asset or third-party routing dependency was added.

src/styles/tokens.css is shared via the existing Vite/Tailwind CSS pipeline. Semantic theme utility aliases reference runtime custom properties. Existing component selectors are adapted instead of replacing the dashboard or onboarding. Chart gradients reference chart tokens; business mapping/priority algorithms and storage formats are unchanged. See ADR 0006 and ../design/CLARIO_ADAPTATION.md.

## Email workspace revision: presentation and future capability boundaries

The existing metadata pipeline, OAuth service, source/session key, classifier and selectors remain unchanged. App now defaults /app to Inbox (or a saved display default); /app/overview remains a legacy URL for consolidated Insights. useDashboardNavigation still holds only fixed view paths/null history state. Global search and contextual category filters use the existing selector; no Gmail q operator or wider mailbox request is added.

features/settings/workspacePreferences.ts validates the separate versioned display record (v2 includes sidebar state) and provides a bounded, failure-safe local hook. WorkspaceSettings edits density/layout/default; the Phase 3A preference schema/mappings/store remain untouched. MessageContent extracts the existing text-only detail body/explanation; both native MessageDetail and MessageReadingPane use it. Responsive matchMedia decides whether the selected layout can be shown as a pane. Neither renderer owns an API client; Phase 3B supplies a separate app-owned reader state to both. Selection still references message ID plus source/session key; disconnect/expiry clears it.

```mermaid
flowchart LR
 Metadata[Existing METADATA repository / validated records] --> Classify[Unchanged classify/select pipeline]
 Classify --> List[Inbox message rows / local search]
 List --> Selection[Session-bound selection]
 Selection --> Content[Shared text-only MessageContent]
 Content --> Dialog[Native dialog]
 Content --> Pane[Optional wide pane]
 Display[Separate declared display enums] --> Layout[Density / default / layout only]
 Layout --> List
 Layout --> Pane
```

Phase 3B implements the separate content port described below; MessageList remains a selection-only component. Sending adds a separate capability-gated write transport, not new methods on the current GET-only adapter. Future AI receives only an explicitly selected approved set after transfer consent and has no action tools. Designs: GMAIL_READER_DESIGN.md, GMAIL_SEND_DESIGN.md, AI_SUMMARIZATION_DESIGN.md. Sending and AI remain unimplemented. Decision/routing trade-offs: ADR/0007-inbox-first-workspace.md.

## Simplification composition

WorkspaceNavigation renders one visible destination set (desktop sidebar or native mobile drawer). App retains source, selection, search and view ownership; no private state enters navigation/storage. Overview and Analytics URLs now present the same consolidated Insights content with original aggregators. Disclosure provides native form/source expansion, outside-pointer and Escape handling; background disclosures leave modal Escape untouched. Settings is the sole owner of density/layout/default editing. Sidebar state extends only the separate display record through an exact v1-to-v2 migration. Split columns exist only while a selected message is present. No service, repository, classification, onboarding mapping or message retrieval contract changes.

## Phase 3B implemented reader boundary

useMessageReader owns a single active body and ReaderInstrumentation; App passes its domain state/retry callback to MessageContent, shared by MessageDetail and MessageReadingPane. GmailMessageContentRepository is independent of GmailEmailRepository and uses the existing token getter/invalidation callback without changing scope or synchronization. parseGmailContent validates a bounded unknown JSON payload and selects supported MIME sections. ReaderBody renders two inert text modes or the separately allowlisted document in a sandboxed frame. No raw Gmail object, token or fetch client is passed into rendering.

Close/switch/view change/source refresh/unmount aborts and discards. App pagehide flushes selection/content clearing before possible browser back/forward caching. Late completions are signal-guarded; authorization epochs also invalidate old metric reporters. Pane/dialog layout changes keep the same active request/result; reopen refetches instead of caching. Reader numeric diagnostics appear separately within the existing source disclosure. Initial sync and classification still see only metadata.

[Reader design](GMAIL_READER_DESIGN.md) specifies the 8 MiB JSON / 1 MiB decoded-text / depth 16 / 200-part limits, charset subset, retries and unsupported cases. FULL may carry inline file bytes even without attachments.get; discard them and do not claim zero wire transfer. No backend, durable cache, thread expansion, sending or model capability is added.
