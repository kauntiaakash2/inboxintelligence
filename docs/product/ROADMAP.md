# Roadmap and evidence gates

## Release sequence

The [PRD](PRD.md#approved-release-scope) defines V1–V4. Existing phase numbers identify engineering tasks within that sequence. Release placement supersedes earlier sequencing proposals.

1. **V1** starts next with historical synchronization and IndexedDB metadata caching after account isolation, retention and deletion review. Follow with incremental sync, adaptive organization, communication analytics and everyday mail workflows including S1/S2. Gate personal alpha and controlled public beta on privacy and reliability evidence. Review licensing before open-source distribution.
2. **V2** groups I1/I2 and conversational retrieval. Require indexing consent, source attribution and evaluation of accuracy, injection resistance, cost and latency.
3. **V3** adds integrations, permission-controlled automation, the extension and Workspace add-on. Verify least privilege and revocation per service.
4. **V4** advances SaaS feasibility to managed operations only after tenant isolation, compliance, metering and reliability reviews. Meet applicable OAuth requirements before any earlier rollout that requires them.

## Phase 4 delivery checkpoints

Phase 3B is integrated. Phase 4A–4G is the V1 delivery sequence for the original Phase 3 historical import and the storage portion of original Phase 4. The original numbered roadmap below remains a historical reference. Its complete-enumeration goal is outside this bounded slice. Incremental History replay retains its separate gate, followed by the original Phase 5 pattern work.

Each step requires the preceding review. The 4A design is approved. 4B is committed locally. 4C.1 adds an isolated identity and continuity adapter verified with synthetic responses. 4C.2 extracts bounded single-attempt requests and reuses them in the session sample. 4C.3 should compose durable reservations and bounded retries with synthetic services. Live cache integration remains deferred. [Verification matrix](../quality/TEST_STRATEGY.md#phase-4-verification-matrix).

| Step | Scope                                                                             | Exit evidence                                                                                           |
| ---- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 4A   | [Architecture and privacy](../architecture/HISTORICAL_SYNC.md)                    | Owner approves identity limitations, retention, deletion and scope                                      |
| 4B   | Native repository, strict codecs, migration and purge with synthetic handles only | Browser isolation, rollback, blocked upgrade, quota and deletion race tests. No connection to live mail |
| 4C   | Profile verification, bounded discovery and ingestion behind explicit consent     | Intercepted GETs only, page selection committed first, four-worker bound                                |
| 4D   | Resume, takeover, failure retry and deduplication                                 | Deterministic fault injection and two-tab replay without gaps                                           |
| 4E   | Cached workspace and controls                                                     | Authorized progressive search, stale indicators, reader and keyboard regression checks                  |
| 4F   | Performance and observability                                                     | Reproducible 5,000-row measurements and content-free audit                                              |
| 4G   | Security review and owner acceptance                                              | Review storage and network evidence, then separately authorized owner checks before release             |

## Prior decision — Phase 3B

The owner reported 22/22 passing checks on the original Coursera message across Formatted, Readable and Original. This clears the single-message functional gate. Earlier failures are historical. No general Gmail parity or accessibility certification follows from this result. The reader includes isolated Formatted display, replacing the earlier R2 proposal for that subset. Checkpoint approval remains separate. Next planned work is initial historical synchronization (original Phase 3), gated on account isolation, retention, deletion and quota design. Incremental synchronization remains original Phase 4. Neither is implemented here.

**2026-12-14** — The public demo now supports interactive message selection. Formatted email follows the application scheme in Chromium. Cross-engine checks for relative CSS colors and owner verification of real messages remain open.

**Historical 2026-12-13 reader update:** A limited, isolated Formatted HTML view is now implemented synthetically alongside Readable and Original, with click-only links and opt-in remote HTTPS images. The historical R2 row below describes the earlier proposal. Conversation/thread retrieval, CID/attachment images, broader CSS compatibility and owner real-message acceptance remain pending; this does not make Phase 3B complete.

**Historical Phase 3B gate (2026-12-07):** Reader tests pass, but owner-reported Coursera readability still fails. Local structural diagnostics now support a controlled investigation. Do not checkpoint Phase 3B as complete until the original message passes and the owner approves the cumulative diff. Historical import remains separate.

Status refers to implementation scope; consult ../quality/VERIFICATION.md for checks actually executed. No dates or user outcomes are promised. Phases 0 and 1 passed their documented local verification gates on 2026-10-31; Phase 2 code is implemented with mocked verification; the owner reported a successful 100/100 live metadata sample and measured attempts/timing; first disconnect/revocation, reconnection and final local disconnect were owner-confirmed; the app was reported absent from Google Account connections when final SDK confirmation was not observed. Live acceptance evidence is owner-reported, with browser/audit limitations retained. Phase 3A optional declared onboarding is implemented and locally verified as recorded below; historical sync (original Phase 3) and phases 4–10 remain planned.

| Phase | Milestone and dependency                                                  | Exit criteria                                                                                                          | Validation evidence                                                                               |
| ----- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 0     | Environment and architecture; empty repository                            | Compatible tools; domain contracts, privacy boundaries and ADRs                                                        | ENVIRONMENT.md, ADRs, lockfile; bootstrap implemented                                             |
| 1     | Mock-data dashboard; requires 0                                           | Four usable views, explanations, combined filters, responsive layout, checks and docs                                  | Logic/component tests, browser artifacts and VERIFICATION.md                                      |
| 2     | Gmail OAuth and latest 100; requires 1 and owner-approved Google setup    | In-memory GIS token, scope validation, bounded metadata retrieval, safe reconnect; initial coverage explicitly partial | Mocked checks plus owner-reported live observations; independent account audit remains unverified |
| 3     | Initial historical synchronization; requires 2                            | All pages enumerated, every discovered message indexed, checkpoints survive restart, partial failures retry            | Fake multi-page mailboxes, interruption/replay tests and owner-approved import diagnostics        |
| 4     | Incremental synchronization and caching; requires 3                       | IndexedDB schema, history replay, expiring checkpoint fallback, deletion/labels reconcile                              | Transaction/race/404-history tests; repeated real sync consistency checks                         |
| 5     | Pattern analysis and adaptive fetching; requires durable metadata         | Sender statistics, novelty and retrieval-depth policy; complete indexing maintained                                    | Baseline comparison including call counts, bytes and classification quality                       |
| 6     | User corrections and classification refinement; requires 5                | Local correction provenance, rule versioning and drift review                                                          | Correction UI tests; disjoint evaluation and training datasets                                    |
| 7     | Real metrics and optimization; requires 4–6                               | Defined denominators, genuine measurements and error analysis                                                          | Dated runs with source/version/mailbox coverage, precision/recall and call diagnostics            |
| 8     | Deployment and personal production use; requires security review          | Owner-approved static host, headers, revoke/delete controls, recovery and retention checks                             | Staging smoke tests, private personal-use acceptance and budget review                            |
| 9     | Small-user alpha; requires verification feasibility and privacy readiness | Consent, account isolation, feedback channel and operational ownership                                                 | Explicit recruited-user consent, measured retention, incidents and deletion tests                 |
| 10    | Multi-user SaaS feasibility; requires alpha evidence                      | Decide tenant architecture, restricted-scope compliance costs, billing and demand                                      | Documented go/no-go including real economics; no assumed commercialization success                |

₹0–₹300/month is the personal-use target. Restricted-scope verification or a future server may change feasibility; neither is assumed free. Background push requires additional architecture and approval.

## Phase 3A / recommended 3B insertion

The original numbered sync roadmap above is retained; **3A is a product-personalization milestone, not historical synchronization**.

| Milestone                                                                 | Dependencies                                                  | Exit criteria                                                                                                                                                                                   | Evidence / status                                                                                                                                       |
| ------------------------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3A: optional personalized onboarding                                      | Verified Phase 2, existing category contract                  | Three optional steps; goal precedence; strict versioned declared-only storage; reset/errors; all messages retained; Gmail state unchanged                                                       | Implemented; unit/component and intercepted desktop/mobile Chromium checks in ../quality/VERIFICATION.md; no real-account test or new performance claim |
| 3B: validate and make preferences portable (recommended, not implemented) | Owner review of 3A; agreed portability/privacy policy         | Observe consented usability tasks; define success independently of mandatory setup; explicit validated preference-only export/import; cross-tab behavior and version-conflict tests if approved | Proposed synthetic tests, small voluntary usability study, opt-in aggregate measurement design; no promised user outcome                                |
| Historical import / original Phase 3                                      | Phase 2 plus explicit email-cache retention/deletion decision | All discovery pages, resumable checkpoints and reconciliation as above                                                                                                                          | Still planned; preferences do not provide email persistence or synchronization                                                                          |

Phase 3B should first validate whether this ordering helps before adding more profile labels. No background account operation, cloud profile database or external telemetry is implied.

## Unified design checkpoint — after verified Phase 3A

Shared dark identity and public landing/workspace routing are implemented and locally tested; this is a presentation/navigation milestone, not Phase 3B synchronization or learning. Dependency: verified 5ad1b62 onboarding baseline. Exit evidence: unit/component, dev/production Chromium, build, contrast and synthetic screenshots in ../quality/VERIFICATION.md. No commit/push/deployment is part of this checkpoint.

Recommended next: owner visual/accessibility review, assistive-technology/zoom/non-Chromium checks and a lightweight consented usability study. Then agree Phase 3B preference portability/measurement scope. Before hosting, configure/review SPA fallback and security headers, legal/privacy readiness and OAuth origin eligibility. Historical import/IndexedDB require their separate retention/deletion decision; no feature status changes from visual presence alone.

## Revised email-workspace sequence

This sequence supersedes the suggested next-step priority while retaining the original sync phases as technical dependencies. Status is implementation scope; participant outcomes remain unmeasured.

| Milestone                                    | Status / dependency                                                   | Exit and evidence gate                                                                                                                                                                            |
| -------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W0: inbox-first workspace                    | Implemented on preserved Phase 3A/Clario work                         | Search/rows/density/default/pane with no new Gmail retrieval; synthetic regression, browser, build and before/after artifacts                                                                     |
| U1: formative comparative usability          | Proposed; owner-approved recruitment/materials                        | Execute EMAIL_UX_RESEARCH.md protocol; report anonymous observations, failures and uncertainty; fix serious keyboard/privacy-comprehension issues                                                 |
| R1 / Phase 3B: on-demand plain-text reader   | Implemented; verified foundation and existing read-only grant         | Existing readonly scope, bounded FULL/MIME adapter, inert HTML-to-text fallback, no attachment retrieval, session-only content, abort/source-race tests; manual body test requires later approval |
| R2: conversation and optional rich reading   | Planned; R1 and thread-ID/coverage/privacy design                     | Explicit thread expansion, chronology/quotation controls; sanitizer/isolation/network-block tests before optional HTML                                                                            |
| S1: compose/reply/forward prototype          | Planned; approved reader/addressing model                             | Synthetic-only compose/review/MIME validation; no live send until a separately approved incremental-scope/send milestone                                                                          |
| S2: explicit send integration                | Planned; independent security/consent review                          | Human-reviewed immutable draft, gmail.send only when enabled, partial grants, no ambiguous automatic retry, fake transport tests; owner-approved manual recipient plan                            |
| I1: opt-in single-message intelligence       | Planned; R1 + external provider/privacy/cost decision                 | Summary/action/deadline evidence, strict output validation, abstention, injection tests and independent evaluation; no default external transfer                                                  |
| I2: thread summaries / bounded deep analysis | Planned; R2 + coverage/caching/evaluation decisions                   | Approved read set, source links, full/partial disclosure, budget/cancel controls and no model action authority                                                                                    |
| Historical/incremental sync (original 3/4)   | Still planned; account-scoped retention/deletion and IndexedDB review | Resumable complete discovery/reconciliation; this UI and its preference keys do not implement caching                                                                                             |

Native Gmail Gemini is a separate Google product, not an inference endpoint provided by the Gmail REST API. Deployment, commercialization and multi-user gates remain unchanged. Recommended next implementation is R1 only after owner review and a clear scope; run U1 before claiming the workspace improves productivity. No research result, send permission or paid AI service is introduced by this roadmap.

## Workspace simplification review gate

Owner rejected the inbox-first composition. The current scoped revision consolidates navigation/Insights, adds a persistent rail and mobile drawer, and progressively discloses filters/source details without changing mail logic. Engineering verification and synthetic before/after artifacts precede owner review; visual acceptance remains pending. Next: owner walkthrough, then the unexecuted comparative usability protocol. Full-message retrieval remains a separately approved R1 milestone after this gate.

## Phase 3B reader — implemented scope, superseding portability proposal

The owner explicitly chose the on-demand Gmail plain-text reader for Phase 3B. The older proposed preference-portability milestone remains future work, not completed by this feature. R1 now includes separate FULL retrieval, bounded MIME/encoding validation, active-memory retention, cancellation/race protection, safe retries, plain text/recipients/file metadata and content-free operational counters. Validation uses synthetic unit/component and intercepted desktop/mobile/production Chromium; no real mailbox acceptance is inferred.

Next recommended: owner review of synthetic desktop/mobile reader and unsupported states, then a separately approved compatibility milestone for headers/charsets and out-of-line text. Do not silently enable attachments.get, HTML, sending or caching. If a later owner-authorized live test is requested, record aggregate-only reader counts/duration/retries and avoid content-bearing traces/screenshots/logs. R2 threads/rich rendering, S1/S2 sending, external AI, historical/import caching and portability remain separate approval/privacy gates. No deployment or commit is part of Phase 3B.

## Readability repair gate — 2026-11-09

Implemented a synthetic reproduction and reversible selection/extraction repair for formatting-contaminated alternatives: conservative evidence gate, structured text, original-source view and inert destination inspection. This preserves the existing read-only/active-memory feature scope; it is not rich HTML display, caching or external navigation. Next: owner review of synthetic output and, only under separate explicit authorization, aggregate-safe real-provider acceptance. Charset/header/out-of-line compatibility, complete CSS visibility/cascade, complex table/layout reading order and other-engine/accessibility review remain future validation; no universal marketing-email compatibility is claimed.

## Historical Phase 3B gate and proposed Formatted milestone — 2026-12-08

The owner retested the original Coursera message after the prior synthetic remediation and reported seven continuing Readable-content failures. Structural evidence is still missing. The current investigation improves manual diagnostic collection and protects explicit material facts in synthetic MIME alternatives; Phase 3B remains open until the original message passes and the owner approves the checkpoint.

**Formatted email mode is a separate proposed milestone, not Phase 3B work.** Dependency: a passing read-only reader baseline, approved HTML retention/privacy design and threat-model review. Candidate implementation: maintained sanitizer, isolated sandbox, restrictive CSP, default-blocked remote resources, explicit image consent and controlled link navigation. Exit evidence would include adversarial browser tests, accessibility review, real-mail consented acceptance and a documented fallback to Readable/Original. No scope expansion, attachment retrieval, caching or sending follows automatically.
