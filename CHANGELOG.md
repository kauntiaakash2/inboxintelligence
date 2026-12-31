# Changelog

The format follows Keep a Changelog conventions; versions follow semantic versioning while pre-1.0 interfaces may evolve.

## [Unreleased]

### Security

- Builds include host headers that stop other sites from framing the app.
- The built page has a content security policy that blocks injected scripts and requests to unapproved hosts.
- Hidden text-direction characters are removed from senders, subjects and attachment names, where they could disguise the text.
- Updated direct dependencies within their current major versions, plus transitive packages, to clear published advisories. This includes a denial-of-service flaw in parse5, which parses email HTML.

### Fixed

- A sender with a malformed address can no longer lock the mailbox cache when you change that sender's category.
- One message with an impossible date no longer blanks Insights or its periods. Insights says how many it left out.
- Pressing Escape repeatedly no longer hides an unfinished draft or stops Compose from opening.
- A refresh keeps the saved limit even when no saved message is readable.
- Recipient names may contain the joining characters used in Persian, Hindi and other languages.
- A message closed by changing view or locking storage no longer reopens and downloads again by itself.
- If an import or unlock finds that another tab replaced or removed the cache, the open message, search and live mail are cleared.
- Cancelling an import no longer locks the tab that cancelled it.
- Renewing storage no longer changes the recorded last import activity.
- Landing page privacy text describes optional storage and imports.
- The status line no longer reports loading after the live Gmail sample fails.
- Daily counts in Insights scale to the busiest day instead of clipping above four messages.
- Privacy notice, in-app text and docs now describe the optional local mailbox storage added in Phase 4E.1.
- The narrow-screen structural-diagnostics browser test waits for its scroll to paint before clicking.

### Added

- Settings and instructions for a private Cloudflare deployment. Nothing is deployed.
- Optional sending from a connected Gmail account, off by default. It asks for a separate permission, checks that it is for the same account, sends one reviewed message at a time and never retries by itself. Tested with fakes only.
- Demo-only compose, reply, reply all and forward with a review step and simulated results. It cannot send email.
- Show conversation lists the other messages in a thread after a click, including ones outside the loaded set. It reads details only, and each message's content is requested when you open it.
- Change a message's or sender's category and priority, undo it, or reset every change. Gmail labels stay as they are.
- Sender history and unusual-subject notes in the category explanation.
- Insights covers a chosen period in local time, shows quiet days, separates sent mail, and gives each percentage its denominator.
- Check for changes in Settings brings saved mail up to date with Gmail: new messages, label changes and deletions. If Gmail's history has expired, the app asks before a full recheck.
- Gmail import controls in Settings: start, pause, resume, cancel and retry, with saved counts and stop reasons. Inbox and Insights update as messages are saved.
- Cached inbox restoration after an explicit unlock, with batched loading, live-first merging, coverage and freshness text, and separate first-batch and full timings.

- Phase 3A optional profile/goals/category onboarding, returning-user summary and settings edit/restart/reset controls.
- Strict version-1 declared-preference localStorage boundary with safe defaults, key-scoped reset and failure notices.
- Immutable display personalization, storage/form/Gmail-preservation tests, keyboard/mobile browser coverage and code-grounded learning notes.

- Session-only client duration/API-attempt/retry diagnostics, retained-live-state checks and partial-failure refresh recovery tests.
- Separate owner-reported live measurement record; account acceptance outcomes remain explicitly pending where unconfirmed.

- Explicit GIS read-only authorization with in-memory tokens, expiry, cancellation and disconnect/revocation.
- Paginated newest-100 Gmail metadata adapter with runtime validation, bounded concurrency/retries and partial coverage.
- Source-aware dashboard, progress/errors and mocked OAuth/API/component/browser verification.
- Phase 2 security/architecture/learning records and an owner-approved manual-test plan; live account test not executed.

### Changed

- Development defaults fixed to 127.0.0.1:5173 with strictPort; intercepted browser tests retain their explicit 4101 override.

- Shared runtime validator moved to domain; missing sender addresses can be represented as unavailable.
- Real-source instrumentation records metadata classifications without simulated body requests; mock behavior preserved.

## [0.1.0] - 2026-10-31

### Added

- Phase 3A optional profile/goals/category onboarding, returning-user summary and settings edit/restart/reset controls.
- Strict version-1 declared-preference localStorage boundary with safe defaults, key-scoped reset and failure notices.
- Immutable display personalization, storage/form/Gmail-preservation tests, keyboard/mobile browser coverage and code-grounded learning notes.

- Browser-first dashboard with 96 synthetic messages, four views, combined filters, and explanatory message details.
- Ordered rule classification, unknown fallback, sender/category/priority/date aggregation and bounded instrumentation.
- Strict TypeScript, lint, deterministic unit/component tests, coverage thresholds and a no-deploy CI workflow.
- Product, architecture, security, design, operations and learning documentation.

### Limitations

- No Google authorization, Gmail API, IndexedDB persistence, user correction workflow or external AI integration.
- Simulated retrieval decisions are not measured API savings. Verification and dependency audit findings are recorded separately.

## Unified design milestone — pending review

### Added

- Original Clario-inspired public landing page with synthetic product preview, honest capability/privacy/FAQ content and functional app links.
- Shared black/charcoal/off-white/lime semantic tokens, brighter control boundaries and dark dashboard/onboarding styling.
- Fixed workspace view URLs with Back/Forward, lazy app loading, skip links and unknown-route recovery.
- Landing/routing/privacy/contrast tests and a production-preview Chromium configuration; no new dependency.

### Preserved

- Verified Phase 3A declarations, mappings, display-priority algorithms, validation, preference format and persistence.
- Existing read-only Gmail authorization, adapters, mock/live switching, classification, filters, analytics and instrumentation.

## Email-workspace revision — pending review

### Added

- Inbox-first default with explicit Overview route, global local search, familiar message rows and unchanged read/unread state.
- Independent density/layout/default-view enums and reset, plus optional wide reading pane for already-loaded content with narrow dialog fallback.
- Sourced email UX evidence, an unexecuted comparative study protocol, and separate full-reader/send/AI architecture plans.
- Display/schema/keyboard/default-route and mocked Gmail pane-preservation tests; synthetic before/after artifacts.

### Preserved

- Uncommitted Clario landing/design work, Phase 3A schema/mappings/onboarding, read-only Gmail METADATA retrieval, existing source/session protection and no live writes/model transfer.
