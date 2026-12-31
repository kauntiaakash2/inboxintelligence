# Inbox Intelligence — agent instructions

## Mission and current state

Build explainable, privacy-conscious email intelligence: Understand → Classify → Prioritize → Optimize → Measure. Phase 3A adds optional, user-declared onboarding to the Phase 2 synthetic/Gmail dashboard. Preference and display allowlists persist in localStorage. Phase 4E adds opt-in, account-scoped IndexedDB storage of allowlisted message metadata (sender, subject, date, supported labels, IDs) and sync progress for 30 days. Tokens, bodies, snippets, attachments and diagnostics remain memory-only. No AI model or backend exists. Real account verification is separate and requires explicit owner approval; automated Google services must remain mocked. Never describe planned work as implemented. Inspect relevant files and Git status before modifying anything; preserve existing changes.

## Architecture

`domain/models.ts` is the application contract. `MockEmailRepository` validates and copies the fixture; `loadInbox` runs deterministic classification and session instrumentation; pure selectors and aggregators feed React. UI has Overview, Inbox explorer, Analytics, and Settings. Browser session memory holds the live sample, open message and authorization data. MailCache holds opted-in metadata; read docs/architecture/HISTORICAL_SYNC.md before changing it. PreferenceStore validates versioned declared choices in localStorage; pure personalization selectors reorder presentation without changing classification, retrieval or coverage. GmailEmailRepository maps METADATA responses through gmailMetadata and shared domain validation; no snippets, bodies, attachments or write operations. GmailAuthorization holds private in-memory tokens; useMailbox isolates sources/sessions and aborts obsolete work. Never put raw Gmail responses or tokens into components.

Hosting settings are wrangler.jsonc and services/hostingHeaders.ts; read docs/operations/CLOUDFLARE.md. Never deploy, or set workers_dev to true, without owner approval.

## Coding standards

Use strict TypeScript, explicit domain unions, functional components, and hooks. No unjustified `any`, non-null assumptions at untrusted boundaries, or broad type casts. Keep business logic pure and outside rendering. Use small named functions and meaningful boundary validation. Prefer feature folders; avoid empty abstractions. Use semantic controls, labeled inputs, visible keyboard focus, native modal focus containment, and reduced-motion support. Update design tokens rather than adding arbitrary one-off styles. Extract components as responsibilities grow.

## Dependencies

Use npm and commit its lockfile. Check official documentation before changing setup patterns; use the Tailwind Vite plugin. Add a dependency only for a foreseeable responsibility, inspect audit findings, and record unresolved advisories. No global installation, paid API, or dependency major upgrade merely to silence an audit without compatibility checks.

## Privacy and prohibited actions

Never request Gmail passwords; access actual mail in mock milestones; store tokens in localStorage, IndexedDB, source or logs; render raw email HTML; load remote email images before explicit per-message consent; send email content to external models; commit secrets; invent Google verification, accuracy, savings, user counts, or test results. VITE_ configuration is public. Metric events must be allowlisted and content-free. Ask before host changes, external account operations, publication, paid resources, deployment, destructive commands, or anything outside authorized scope. Do not modify Git identity. Do not push without approval.

## Local-first verification

Run the standard checks locally before opening a PR. Quality checks run on PRs targeting main and manual dispatch only. A branch push alone provides no CI evidence. Use CONTRIBUTING.md for commands. The manual release option runs the full test suite with coverage once, both synthetic Chromium suites and both dependency audits. Keep release gates, privacy review and owner approvals independent of the standard PR result. Investigate any new finding. Never use a real mailbox or upload browser traces for CI. Do not request AI review automatically.

## Testing and documentation

Run `npm run typecheck`, `npm run lint`, `npm run test:coverage`, and `npm run build` for relevant implementation changes. Use deterministic boundary, rule precedence, unknown, empty, and failure tests. Browser verification must exercise actual rendered interactions and narrow/wide viewports; record limitations honestly. Do not claim untested code works. Keep README, roadmap, screen inventory, engineering journal, and verification report synchronized with feature status. Record important decisions in ADRs. Metrics must specify synthetic versus real, formula, and limitations.

## Git workflow and review checklist

Inspect diffs; work on a scoped branch; use conventional commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`). Preserve commits and user changes. A checkpoint requires checks to pass. Never invent identity. Review: correct source labels, safe rendering, input validation, no credentials, empty/error/loading states, responsive behavior, semantic controls, tests, lockfile, docs, and actual command evidence.

## Definition of done

Search and combined filters work; explanations and analytics are visible; mock labels are unmistakable; build, lint, types and meaningful tests pass; dev server and browser workflows are verified; docs distinguish limitations; no real account touched. Unmet criteria remain explicitly open.

## Teaching and uncertainty

Explain each milestone through its problem, concept, chosen approach, alternatives, trade-offs, code walkthrough, mistakes, tests, industry use, and interview framing. Keep permanent lessons in `docs/learning`. State assumptions and inspect code or primary sources to resolve uncertainty. Ask concise questions only when the answer materially blocks safe progress. Never fill gaps with fabricated evidence.

## Personalized onboarding boundary

Inspect domain/preferences.ts, preferenceStore, usePreferences and onboarding selectors before changing setup. Goals override role defaults using existing category IDs only. All choices are optional; keep Gmail and dashboard usable. Never add mail, account identifiers, tokens, inferred traits or free text to the preference schema. Unknown schema versions fall back safely; an explicit migration must precede accepting another version. Clear only the app preference key. Test read/write/delete failures, keyboard use and source-state preservation. Run format:check and intercepted Chromium checks alongside the existing gates. Phase 3A changes must remain uncommitted until owner review, per the current instruction.

## Public/workspace identity

Entry serves the public landing page at / and lazy-loads the existing workspace at known /app paths. useDashboardNavigation owns fixed view URLs/popstate; never put private IDs, search values or tokens into history. Public preview accepts no mailbox state and uses synthetic fixtures only. Shared dark/lime semantic tokens live in styles/tokens.css; preserve onboarding business logic/format and Gmail contracts during styling. Run public routing/privacy/contrast checks and production-preview Chromium after visual changes. Template references require documented license review; no proprietary assets were incorporated. No commit/push/deployment without owner approval.

## Email workspace revision boundary

/app is Inbox-first unless a valid separate display default is chosen; /app/overview preserves explicit Overview. Keep global local search, filters, source labels and metadata-only disclosure. Workspace density/layout/default use a separate allowlisted key; never migrate/expand the original onboarding schema merely for UI settings. MessageContent is shared by dialog/pane and accepts already-loaded domain records, never raw Gmail HTML or a fetch client. Phase 3B implements a separately scoped FULL reader with two text modes and isolated Formatted mode; sending exists behind VITE_GMAIL_SEND, which is off by default, and is tested only with fakes; read ADR 0015 before changing it, and never send a real message without explicit owner approval; AI remains a design requiring a separate scope of work; do not infer authorization from a reading pane or Gmail-like layout. User-study protocol is unexecuted; no participant outcomes may be invented. Preserve all preexisting uncommitted Clario work and do not commit/push/deploy without approval.

## Phase 3B reader boundary

Current 2026-12-13 implementation also includes a **bounded Formatted view**: parse5 allowlist serialization, opaque sandboxed iframe, restrictive CSP, click-only validated HTTP(S) links and explicit per-message HTTPS remote-image consent. Readable and Original remain text modes. This supersedes the historical no-HTML-rendering sentence below only for the sanitized isolated frame; never insert raw email HTML in the app DOM, grant frame scripts/same-origin access, auto-load remote resources, persist content or broaden Gmail scopes. Class-based styles, CID/attachment images and Gmail pixel parity remain unsupported. The owner reported 22/22 passes for the original Coursera message; no checkpoint, commit, push or deployment without approval.

The owner retested the original real marketing message after the 2026-12-08 synthetic remediation; seven Readable-content complaints were reported at that time and later passed owner acceptance. Its MIME/root cause remains unknown until an approved structural record is collected. The development diagnostic is reachable inside pane/dialog, is off by default, exposes only fixed numeric/enum fields through a selectable JSON fallback, and clears with reader/authorization state; production callback wiring is disabled. The strong-residue path and material-fact preservation gate are justified only by synthetic fixtures and must retain false-positive protections and exact decoded Original text. Do not claim real-mail acceptance from synthetic results. See `docs/quality/PHASE_3B_FINALIZATION_REPORT.md`. No checkpoint until owner acceptance and explicit approval.

GmailEmailRepository stays metadata-only. GmailMessageContentRepository separately performs selected-only FULL GETs under the unchanged read-only scope. parseGmailContent bounds JSON/text/tree/headers and supports only the documented inline text/plain and text/html MIME and charset subset. Raw MIME never enters components. useMessageReader owns one active memory result, cancels/discards on close/switch/source/view/pagehide/unmount and keeps it through layout changes; reopening refetches. ReaderInstrumentation is a separate frozen numeric allowlist with authorization epochs, never IDs/content/filenames. Do not add attachment requests, HTML sinks, persistent content, write scopes, prefetch or telemetry merely because FULL reading exists. Review docs/architecture/GMAIL_READER_DESIGN.md and reader tests before modifying this boundary. No live test, commit, push or deployment without owner authorization.
