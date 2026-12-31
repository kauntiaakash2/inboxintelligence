# Inbox Intelligence

**Phase 4E.4 through S1.** Saved mail can be refreshed from Gmail's change history. Messages explain their sender's history, and you can change a category or priority without changing Gmail. Insights covers a chosen period. Conversations load on request. The demo can compose and review a message, and optional sending exists but is off by default and has never sent a real message. All of this is tested with synthetic data only. The [owner's real-Gmail test](docs/quality/PHASE_4E_ACCEPTANCE.md) is pending.

**Phase 4E.4.** Settings can turn on optional, account-scoped [local metadata storage](docs/architecture/HISTORICAL_SYNC.md) with an import limit, 30-day retention and separate lock, delete and revoke controls. It is off by default. After an explicit unlock and mailbox check, saved messages load beside the live sample of up to 100 messages. You can start, pause, resume, cancel and retry an import of up to 5,000 messages while the page is open. Message bodies are read only when you open one, and an import does not disturb an open message.

The landing page includes an interactive synthetic inbox. Formatted email follows the workspace color scheme, including messages with white tables. Image pixels stay unchanged. The current workspace uses dark mode and has no theme switcher.

**Reader status (2026-12-14):** A new sandboxed Formatted view displays supported HTML email layout, clickable validated HTTP(S) links and remote images after explicit consent. Readable and Original remain available. The owner reported 22/22 passing checks on the original Coursera message across Formatted, Readable and Original. This clears the single-message functional gate. Earlier failures are historical. No general Gmail parity or accessibility certification follows from this result. Exact Gmail visual parity is not guaranteed; see the [finalization investigation](docs/quality/PHASE_3B_FINALIZATION_REPORT.md).

An explainable, privacy-conscious email analytics product prototype. **Understand → Classify → Prioritize → Optimize → Measure.** The problem is attention overload: important messages compete with routine notifications, while naive integrations fetch more content than they need.

Phase 3A adds optional personalized onboarding. The app keeps **96 synthetic messages** as the default and adds explicit read-only Gmail authorization for the newest **up to 100 metadata records**. Live account access has not been exercised by the agent; automated verification uses mocked Google services. It explores sender and subject rules, priorities, category distribution, and a simulated retrieval policy. It is not a generic email client or an AI model.

## Capabilities

- Inbox-first workspace with an expandable desktop sidebar, accessible mobile drawer and contextual search/filter/source controls.
- Inbox explorer with sender/subject/snippet search, combined category and priority filters, labels and read status.
- Keyboard-accessible message details with plain-text content, rule ID, reasons, heuristic confidence, and priority score.
- Insights consolidates category totals, top senders, daily frequency, priorities and clearly labeled processing decisions; both legacy analytics URLs remain available.
- Connect → Authorize Gmail flow, safe error states, progress, partial coverage, explicit refresh, and disconnect/revocation.
- Source-aware dashboard and settings; all live charts describe only the loaded sample. Spam and Trash are excluded.

## Local setup

Use the Linux filesystem in WSL Ubuntu, Node 24 LTS (24.13.0 or newer in the 24 line), and npm. `.nvmrc` selects the compatible installed LTS line. No environment file is required for the demo. Gmail needs the public `VITE_GOOGLE_CLIENT_ID` in ignored `.env.local`; restart Vite after changing it. Never configure a client secret. Optional browser tests need `PLAYWRIGHT_BROWSERS_PATH=./.cache/ms-playwright npx playwright install chromium` on a fresh machine (download approval may be required).

```sh
npm ci
npm run dev
```

Open the printed localhost URL. `npm ci` reproduces the committed lockfile; the dev command starts Vite, not a production service. Do not expose it to a public interface.

| Script                                    | Purpose                                          |
| ----------------------------------------- | ------------------------------------------------ |
| `npm run dev`                             | Local Vite server                                |
| `npm run build`                           | TypeScript checks and static `dist/` output      |
| `npm run preview`                         | Preview a built bundle locally                   |
| `npm run lint`                            | ESLint code and hooks checks                     |
| `npm run typecheck`                       | Strict TypeScript checking                       |
| `npm test` / `npm run test:watch`         | Deterministic tests / interactive development    |
| `npm run test:coverage`                   | V8 coverage with enforced logic thresholds       |
| `npm run test:e2e`                        | Chromium browser workflows and local screenshots |
| `npm run format` / `npm run format:check` | Consistent source/document formatting            |
| `npm run check`                           | Types, lint, tests, production build             |

## Gmail usage and approval boundary

Open the exact local origin registered for the OAuth client on port 5173; `localhost` and `127.0.0.1` are distinct origins. Google Cloud project/client configuration is owner-managed and was not modified. Click **Connect Gmail** to load GIS, then **Authorize Gmail** to open Google's chooser/consent from a fresh user gesture. Only `https://www.googleapis.com/auth/gmail.readonly` is requested; included previous scopes are disabled. No silent authorization occurs on load or refresh.

The app follows message-list pagination until it selects 100 unique IDs or the listing ends, then retrieves `format=METADATA` with only From/Subject/Date headers, labels and internalDate. No bodies, snippets or attachments are requested during synchronization. Opening a live message separately retrieves a bounded FULL payload for formatted and text reading; no attachment download endpoint is used. Live search uses sender and subject; mock search retains snippets. Messages default to newest first by internalDate. When declared focus is enabled, display sorting keeps High/Medium/Low rule-priority bands first, then preferred category order and date; stored classifications stay unchanged. Partial failures are counted without exposing provider errors. Missing metadata may render Unknown sender/(No subject); complex encoded address headers are not fully decoded.

Tokens, messages and metrics stay in page memory. Disconnect aborts work, clears live state, returns to mock and requests Google grant revocation. Revocation can affect the app's entire Google grant; if confirmation fails, the UI explains how to remove access in Google Account permissions. Reload clears local authorization but does not itself revoke Google consent. Remote revocation is detected on the next 401 response or expiry, not through background polling.

The mocked implementation is verified. The latest owner-reported live run loaded 100/100 messages with zero failures in 17,061 ms, using 101 fetch attempts and zero retries. An earlier 17,609-ms run is recorded separately. The owner also confirmed first-disconnect revocation and reconnection. Final local disconnect was confirmed; after the final in-app revoke confirmation was not observed, the owner checked Google Account connections and reported this app absent. These are owner-reported results, not an independent browser/account audit. Do not run automated tests against a real mailbox. See [manual test plan](docs/quality/PHASE2_MANUAL_TEST.md) and [live measurements](docs/quality/LIVE_MEASUREMENTS.md).

## Architecture and stack

React + TypeScript + Vite, Tailwind via its official Vite plugin, Lucide icons, React hooks, Vitest and Testing Library. Either repository validates domain messages → `loadInbox` classifies and instruments with a synthetic/real source → pure selectors/aggregators → React views. `GmailAuthorization` holds the token privately; `useMailbox` cancels obsolete work and isolates source/session state. Metrics stay in bounded session memory. No router or charting library is needed for four local views and accessible CSS charts. IndexedDB/Dexie is designed for a later sync milestone, not installed speculatively.

```text
src/
  app/                    Four-view application shell
  components/common/      Reusable state feedback
  data/mock/              Reserved .example-address fixtures
  domain/                 Models and repository/instrumentation interfaces
  features/               Classification, inbox selection/list/dialog, analytics aggregation
  repositories/           Synthetic and Gmail metadata adapters
  services/               GIS, authorization, safe errors, loading and metrics
  styles/                 Responsive tokens and presentation
  hooks/                  Source-safe mailbox lifecycle
  tests/                  Mocked OAuth/API, logic and component tests
```

## Screenshots

Browser verification artifacts are stored locally under `output/playwright/` and ignored by Git. Add curated, owner-reviewed screenshots here before publication. No screenshots of a real mailbox should be committed.

## Status, privacy and limitations

Implemented: mock dashboard plus explicit GIS authorization, a bounded Gmail metadata adapter, source-aware explanations/analytics, cancellation, expiry and safe failures, plus opt-in IndexedDB storage controls. Historical import controls are connected to the workspace and tested with synthetic data only. Planned: incremental sync, corrections, evaluation corpus, deployment and SaaS. No private mailbox was accessed during automated verification. Raw HTML is never inserted into the app; supported email HTML is serialized through a strict allowlist into a sandboxed frame. Remote images require an explicit per-message choice. No external AI, telemetry endpoint, or persistent tokens are used. GIS loads only after an explicit click. See [privacy](docs/security/PRIVACY.md), [verification](docs/quality/VERIFICATION.md) and [security](docs/security/SECURITY.md).

## Roadmap and contribution

Earlier preference portability proposal (deferred). Historical import, history sync, adaptive retrieval and corrections remain separate planned milestones with persistence/privacy gates. [Roadmap](docs/product/ROADMAP.md) has dependencies and exit criteria.

Read [CONTRIBUTING](CONTRIBUTING.md) and [AGENTS](AGENTS.md) before changes. Run checks and document actual evidence. The owner has not chosen a license; **no LICENSE file is granted**. See [licensing decision](docs/LICENSING.md).

## Documentation

[Complete documentation index](docs/INDEX.md) · [environment](docs/ENVIRONMENT.md) · [implementation plan](docs/IMPLEMENTATION_PLAN.md) · [learning path](docs/learning/LEARNING_PATH.md) · [interview preparation](docs/learning/INTERVIEW_PREPARATION.md).

## Local origin and aggregate diagnostics

`npm run dev` uses http://127.0.0.1:5173 with strictPort enabled, preserving a stable OAuth origin. The owner confirmed this is the registered JavaScript origin; localhost is a different hostname. No Google configuration or credential was changed. The intercepted Playwright suite still explicitly uses port 4101 with a fake public client ID; it is separate from live acceptance.

After a Gmail run, the current-run diagnostics panel shows only monotonic load/classification duration and API/list/metadata fetch-attempt/retry counts. It excludes consent/paint, contains no private message/token fields, resets on refresh and clears on disconnect. A single run is not a benchmark or proof of optimization. The aggregate root attribute data-retained-live-message-count supports checking actual mailbox-result cleanup without exposing content.

## Optional personalized setup — Phase 3A

The dashboard opens immediately with a dismissible setup invitation. Choose **Set up your view**, optionally select one of five profiles and any of six goals, review the suggested existing categories, then confirm. You may leave everything blank, disable every suggestion or choose **Skip setup**. Goals replace role defaults; this deterministic mapping is explained in [the Phase 3A guide](docs/learning/PHASE3A_CONCEPTS.md). No email-derived profile is inferred.

Enabled focus categories reorder category charts/controls and messages within existing rule-priority bands. Every message and category remains available to search and filters; retrieval, classification scores, Gmail labels and OAuth scopes stay unchanged. Settings offers Change profile, Change goals, Manage suggested categories, Restart onboarding and Clear preferences. Editing uses a draft; skipping an edit preserves saved choices.

Only schema version, completed/skipped status, declared profile, goals and enabled categories persist in the origin-local `inbox-intelligence.preferences` key. No mailbox/account/token field is accepted. Preferences survive disconnect and reload; Gmail authorization and messages do not survive reload. Browser storage errors are explained and fall back to tab-local choices. Reset removes only this key; it does not disconnect Gmail. Unsupported schemas are ignored until explicitly reset or replaced. Preferences apply to this browser origin, not an account, device network or Google profile. No cross-tab synchronization or cloud portability exists.

See [Phase 3A change report](docs/quality/PHASE3A_CHANGE_REPORT.md), [verification](docs/quality/VERIFICATION.md) and [ADR 0005](docs/architecture/ADR/0005-optional-declared-preferences.md). No dependencies or OAuth settings changed. Phase 3A is checkpointed as 5ad1b62; the later unified design changes await review.

## Public landing and unified visual identity

The current design milestone adds a public landing page at **/** and retains the usable mock/Gmail workspace at **/app**. Inbox, Analytics and Settings are addressable at /app/inbox, /app/analytics and /app/settings. Back/Forward works between workspace views; direct loads restore the view. Normal links between public and app pages use document navigation; fresh loads start without authorization/mail, while browser back/forward cache may restore an earlier page. Navigation does not revoke Google consent; use Disconnect for explicit clearing/revocation. No SaaS login was added.

One semantic token layer supplies near-black/charcoal surfaces, off-white/gray text and lime actions across landing, dashboard and optional onboarding. Gmail authorization, scope, classifications, personalization mappings and version-1 preference persistence remain unchanged. Public preview counts come only from bundled synthetic fixtures, never connected state. Current and planned features are labeled honestly; no signup/waitlist backend, tracking service, pricing tier, remote font or copied template asset exists.

```text
src/app/Entry.tsx                    public/workspace/unknown boundary
src/app/useDashboardNavigation.ts   fixed view URLs and popstate
src/features/landing/               original page, synthetic preview, responsive CSS
src/styles/tokens.css               shared semantic theme
browser-tests/landing.spec.ts       public/routing/privacy/contrast checks
playwright.preview.config.ts       built-bundle verification
```

Run the usual checks and npm run test:e2e. After npm run build, npx playwright test --config playwright.preview.config.ts verifies the production bundle locally with fake Google responses. Static deployment remains unperformed and needs a reviewed SPA fallback, security headers and origin configuration.

[Design/reference/license note](docs/design/CLARIO_ADAPTATION.md) · [design system](docs/design/DESIGN_SYSTEM.md) · [complete design change report](docs/quality/CLARIO_CHANGE_REPORT.md) · [verification](docs/quality/VERIFICATION.md). Phase 3A was checkpointed by the owner as 5ad1b62; this design work is uncommitted pending review.

## Inbox-first workspace revision

/app now defaults to **Inbox**, or your saved display default. /app/overview retains the analytics-first Overview; /app/inbox, /app/analytics and /app/settings remain explicit links. The public Clario landing is unchanged. Search is prominent across app views and remains local substring matching; Gmail search operators/full-mailbox search are not implemented. Rows show sender, subject, category/priority, date and unchanged Gmail read status.

Choose Comfortable/Compact and optional Side-by-side reading in Settings. The pane works at >=1100px and falls back to the native dialog on smaller screens. It shows synthetic fixture content in mock mode, or separately fetched supported plain text when a live message is opened. Close/switch/disconnect clears the active content; reopening refetches. Opening mail does not mark it read. Analytics stays available from contextual navigation and its own view.

A separate version-1 inbox-intelligence.workspace localStorage record stores only density/layout/default-view choices. Existing onboarding preferences and algorithms are preserved. No tokens, email, identifiers or searches persist. Display reset and onboarding reset are independent; default-view changes apply on the next /app visit, not to explicit links or the active Gmail session.

[UX research and proposed study](docs/product/EMAIL_UX_RESEARCH.md) distinguishes published findings, official patterns, anecdotes and hypotheses. No participant outcome is claimed. Full [reader](docs/architecture/GMAIL_READER_DESIGN.md), [send](docs/architecture/GMAIL_SEND_DESIGN.md) and [AI](docs/architecture/AI_SUMMARIZATION_DESIGN.md) documents describe the implemented plain-text reader and separately planned sending/AI capabilities; scope and Gmail write restrictions remain unchanged. Review actual results in [verification](docs/quality/VERIFICATION.md) and [workspace change report](docs/quality/WORKSPACE_CHANGE_REPORT.md). No commit, push, deployment or real-mail test occurred.

## Workspace simplification review

Density, reading layout and default workspace are in Settings; desktop sidebar state is saved in the separate validated display key (v1 migrates to v2 without writing on load). The optional reader appears on selection. Onboarding mappings/storage and Gmail security/retrieval are unchanged. [Clutter audit](docs/design/UX_SIMPLIFICATION_AUDIT.md), [change report](docs/quality/SIMPLIFICATION_CHANGE_REPORT.md) and [learning notes](docs/learning/UX_SIMPLIFICATION_CONCEPTS.md) describe the changes. Owner visual acceptance remains pending; automated checks do not establish usability-study outcomes.

## Phase 3B — Gmail message reader

Opening a live message requests its content on demand under the existing gmail.readonly grant. Initial inbox sync still uses metadata. The shared dialog/optional pane has loading, safe errors/retry, recipient information, file metadata and explicit unsupported states. For supported HTML parts, Formatted uses a strict HTML/CSS allowlist inside an opaque sandboxed iframe with a restrictive CSP. Links require a click and open a separate tab; remote HTTPS images remain blocked until the user explicitly chooses to load them. Readable and Original render inert text. Attachment downloads, writes and AI processing remain disabled. No body content enters browser storage, URLs, metrics or logs. Active content is cleared on close, switch, view/source change, pagehide or unmount; this is memory-only retention, not guaranteed physical erasure.

Limits and unsupported cases are in [reader design](docs/architecture/GMAIL_READER_DESIGN.md): 8 MiB response / 1 MiB decoded text, depth 16 / 200 parts; supported UTF/ASCII and common Western charsets. HTML-only messages now default to the isolated Formatted view, while out-of-line text, CID/attachment images, unsupported charsets and encrypted content remain unavailable. External image hosts can learn that a message was opened after image consent; images are fetched directly, unlike Gmail's proxy. FULL may contain embedded file bytes which are discarded, so no claim of zero attachment-byte transfer. [Reader report](docs/quality/GMAIL_READER_CHANGE_REPORT.md) and [finalization report](docs/quality/PHASE_3B_FINALIZATION_REPORT.md) record verification. No scope, backend, deployment or commit.

## Reversible message readability

The reader now prefers genuine plain text and considers HTML-derived text only for a narrowly evidenced contaminated alternative. Readable preserves headings/paragraphs/lists/table text, prices, dates and legal/unsubscribe information. Original text preserves the decoded plain MIME part when available; HTML-only originals show decoded HTML source as inert text. A single view selector and optional destination inspection replace neither navigation nor reader controls. Destinations never open automatically. No body, destination or view preference is persisted or sent to telemetry.

The reported marketing-mail artifacts are reproduced with synthetic fixtures; the owner's actual MIME message was not inspected. [Readability report](docs/quality/GMAIL_READABILITY_REPORT.md) records the proven bypass, exact rules, before/after output and actual checks. This is not a claim of universal or production email compatibility. Existing uncommitted reader/parse5 work is preserved; this repair adds no dependency or Gmail request.
