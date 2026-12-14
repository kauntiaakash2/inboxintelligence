# Phase 3B final release audit

## CI reproducibility follow-up after publication

The owner separately authorized publication of a7c810b and these follow-ups on the feature branch. PR #1 targets main. Merge and deployment require separate approval. The older approval and inventory below refer to the original checkpoint.

The [push](https://github.com/kauntiaakash2/inboxintelligence/actions/runs/49201795802) and [pull request](https://github.com/kauntiaakash2/inboxintelligence/actions/runs/49202175121) logs show npm ci EUSAGE on Node 24.22.3 with npm 11.19.1. The runner stopped before formatting, type checking, lint, coverage or build. This was dependency resolution, independent of minimatch.

### Why npm requested 1.11.3 but the fix records 1.11.1

The chain is @tailwindcss/vite → @tailwindcss/oxide → optional @tailwindcss/oxide-wasm32-wasi (all 4.3.3). Linux x64 glibc installs the native oxide-linux-x64-gnu binding. The lock must still describe the WASM package. Its bundle declares six dependencies including @emnapi/core and @emnapi/runtime at ^1.11.1. The original main lock had no nested bundle records. The feature checkpoint recorded four of six, including @napi-rs/wasm-runtime 1.1.4 whose two ^1.7.1 peers were missing.

On the same host, npm 11.19.1 logged attempted root placement of both peers at 1.11.3 and rejected the virtual lock. Main installed successfully. A disposable control omitting just the incomplete peer consumer from the original feature lock also installed successfully. That control was discarded as a solution. npm 11.6.2 accepted the partial lock and left the missing entries absent on a clean lock-only install. This establishes the triggering graph and npm-version dependence without attributing the original omission to a particular historical command. The cross-spawn security update remains at 7.1.2.

In an empty directory with the original two manifests, Node 24.22.3 and npm 11.19.1, run `npm install --package-lock-only --ignore-scripts --no-audit --no-fund`. The resulting lock passed both original toolchains. The repair retained only its two new nested records. The other output changed 25 peer flags and removed two root entries, which were unnecessary changes for this repair. Verified the published oxide WASM archive against its locked SHA-512 integrity and read both bundled manifests. Both contain 1.11.1. Core uses wasi-threads 1.2.2 and both use tslib ^2.4.0. These dev, optional, inBundle records inherit archive integrity. No standalone download URL, fabricated integrity or unrelated dependency update is needed.

Keep .nvmrc at 24 and the existing Node engine range to allow supported patch updates. Keep npm ci in CI. For lock maintenance use the CI npm reference 11.19.1 in isolation and test both toolchain pairs in [verification](VERIFICATION.md). Record exact versions when they change. A fixed old runtime would hide the mismatch. No global installation, workflow, application, OAuth or production dependency change is involved.

## Owner approval — local checkpoint only

The owner approved the reviewed 65 paths and the approval records in this report and VERIFICATION.md after reporting 22/22 real Gmail checks passed. The owner explicitly accepted GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4 under the lint-only exposure assumptions below. The full dependency audit remains a failure with 13 moderate entries. Reassess any new finding or change in exposure before proceeding.

Approval covers one verified local commit. Publishing, integration and deployment require separate authorization. The single-message result does not establish general MIME support, Gmail visual parity or accessibility conformance. CID and attachment images, external body parts, unsupported encodings and class stylesheets remain limitations.

## Current evidence — 2026-12-14

The owner reported **22 PASS, 0 FAIL, 0 pending** for the original Coursera email. This closes the functional blocker for that message. The agent used synthetic data exclusively. The report predates the audit corrections below. No repeat live test or private artifact was requested.

| Owner-operated group     | Passed items                                                                                                           |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Presentation (6)         | Formatted available, HTML/CSS, layout and alignment, typography and colors, paragraph readability, horizontal overflow |
| Facts (4)                | Prices, dates and deadlines, legal information, unsubscribe information                                                |
| External content (4)     | Link behavior, images initially blocked, image consent, image appearance                                               |
| Representations (3)      | Readable, Original, mode switching                                                                                     |
| Layout and lifecycle (5) | Desktop, mobile, reader cleanup, isolated image consent, Gmail disconnect                                              |

Earlier reports below preserve the initial plain-text early return, strict three-signal false negatives, unusable alternatives and insufficient term overlap checks reproduced synthetically. Seven real readability complaints survived intermediate fixes. No private structural record established which MIME branch failed. Original visual mismatch and OS clipboard retention were expected. Missing inspection controls did not demonstrate unintended navigation. The later isolated renderer addressed a separate layout limitation. The owner result cannot identify the earlier exact mechanism.

## Baseline and audit corrections

Branch feat/gmail-message-reader at acb16fbcbb82ec661527031a568d9963a4eb5070 in /home/kauntiakash2/AI-ML/inboxIntel. WSL2 Ubuntu 22.04.5, Node 24.13.0, npm 11.6.2. The index was empty. Initial scope was 33 modified and 31 new files. The audit also corrected an existing connection disclosure. The final proposal covers 34 modified and 31 new files.

- The generated-body limit counted UTF-16 units without the wrapper. A multibyte and escaped fixture under the input limit exceeded 2 MiB with the wrapper. Check generated UTF-8 bytes including the fixed wrapper separately for each document before retention. The trusted frame theme marker is added later. This is a retention limit, not peak heap usage.
- The new mixed-message test reproduced a hidden sibling deadline. The default showed a single HTML section even when a distinct plain section carried facts. Default to combined text when a separate visible sibling exists. The optional single visual section carries the existing omission warning. Do not apply alternative selection rules to independent siblings.
- Updated authorization, inbox source and Settings explanations to disclose selected FULL reads, isolated rendering and optional external image requests. No permission or provider logic changed.
- Expanded the existing four-width intercepted browser scenario with foreign elements, event handlers, form, object, iframe, refresh, CSS and alternate image sources, unsafe links, request referrers and second-message consent reset.

## Security and correctness review

The authorization service requests gmail.readonly alone with incremental inclusion disabled. The metadata path still selects up to 100 excluding Spam and Trash. Only opening a live message starts a separate GET under users/me with encoded validated ID, matching response ID, no store, no credentials, no redirects and no referrer. HTTP 401 invalidates authorization. Abort, keyed results, generation resets and session checks protect close, changes, retries and disconnect. Layout changes retain the current request. Numeric metrics have their own epoch. No Gmail write, attachment endpoint, persistent body store or telemetry was introduced.

The response stream stops above 8 MiB. MIME traversal enforces depth 16, 200 parts, 100 headers per part and 1 MiB aggregate decoded text. Base64URL validation precedes charset conversion. Supported text encodings are UTF-8, ASCII, UTF-16LE/BE, Windows-1252 and ISO-8859-1. Readable applies reversible text cleanup and conservative vocabulary and material-fact checks. These are heuristics. Original displays decoded selected text or HTML as inert text, with separators for multiple selected sections. It cannot reproduce raw MIME bytes or the sender's visual layout.

The parse5 serializer reconstructs allowed text, table and layout elements with escaped attributes. It drops active subtrees, unknown attributes, event handlers, stylesheet rules and alternate resource attributes. Inline style values pass property and character checks with resource functions rejected. Surface and text colors are remapped separately. The traversal checks 20,000 nodes and depth 100 after parsing. The opaque frame allows popups and escape for clicked destinations, without same-origin, script, form or top-navigation privileges. Its CSP denies default sources, scripts, connections, fonts, nested frames, forms and base changes. Inline styles are required. Images change from none to HTTPS only after consent.

Chromium observed no pre-consent image loads, no unwanted popup or parent mutation in the exercised paths, no opener or referrer on link navigation, no image referrer, one approved banner and no inherited permission on a second message. Both link and image parsing reject credentials and control characters and check canonical URL length. HTTP(S) validation cannot establish destination trust. Clicked pages operate outside the sandbox, can redirect or phish and may enter browsing history. Direct image requests can expose IP, timing and tracking identifiers or contact reachable hosts. App cleanup cannot guarantee erasure from clipboard, OS, caches or extensions.

Production does retain generic parser and repository instrumentation branches. The hook only supplies callbacks in development. Both success and failure reporting require a callback, and the parser allocates a record only when given one. The production app bundle has generic counter names but no callback option initializers or copy UI marker. Preview exercises opening synthetic messages with no diagnostic disclosure, copy action or manual field and an unchanged clipboard sentinel. Numerical aggregate reader metrics remain available by design.

Coverage review included mixed assembly and merged links (now exercised), unsupported images, invalid decoding paths, link deduplication and diagnostic guards. Coverage excludes some TSX by configuration. Diagnostic toggles and consent are exercised separately through Playwright. Synthetic personal, code, multilingual, price/deadline, newsletter and marketing samples do not establish live breadth, cross-engine support, formal accessibility, complete MIME support or visual parity. CID, data and attachment images, out-of-line bodies, encrypted content, arbitrary charsets, class stylesheets and complex mixed layouts remain limited or unsupported.

## Dependency disposition

Initial production audit returned 0. The full audit returned 1 with 11 critical and 3 moderate package entries. Five distinct advisories affected two pre-existing transitive development packages. The new production declaration promotes parse5 8.0.1 and entities 8.1.0 already in the lock. No advisory was reported in the runtime tree.

| Advisory                                                                 | Installed path and affected range                  | Exposure and decision                                                                                                                                          |
| ------------------------------------------------------------------------ | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) | ESLint 10.14.0 → cross-spawn 7.0.6, >=7.0.0 <7.1.0 | Windows batch invocation with attacker-controlled arguments. Fixed in the locked 7.1.2.                                                                        |
| [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh) | Same path, >=7.0.4 <7.1.0                          | Windows argument quoting with backslashes before a quote. Fixed in 7.1.2.                                                                                      |
| [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f) | Same path, >=7.0.0 <7.1.1                          | Non-program command input on Windows. Fixed in 7.1.2 within ESLint’s declared range.                                                                           |
| [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) | minimatch 10.2.6, >=7.0.0 <11.0.1                  | Untrusted glob patterns can amplify work. Fixed from 11.0.1 for this issue. Non-blocking with repository-controlled lint patterns.                             |
| [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) | minimatch 10.2.6, >=7.4.0 <=11.0.7                 | Escaped literals can match incorrectly. No authorization or application path uses this API. Require a version outside both ranges and test matching semantics. |

ESLint directly and through @eslint/config-array 0.23.5 plus typescript-eslint → @typescript-eslint/typescript-estree 8.72.1 share the same minimatch installation. All three require 10.x. Registry inspection found no patched 10.x. The 13 remaining moderate entries are this package and its lint dependents, not 13 independent vulnerabilities. Reassess when compatible parents accept patched minimatch. Avoid untrusted patterns and review CI config changes. Lint runs locally and on Ubuntu CI with fixed configuration. ESLint uses cross-spawn for CLI tooling and runtime information. No mail inputs flow to either dependency and neither is required by the browser, unit runner or Vite build path. No forced upgrade.

The first registry query hit a read-only home cache. Using the temporary npm cache succeeded. A trial omitting two optional WASI-related entries caused npm ci dry-run exit 1. Regenerating with the scoped update restored them. npm ls reports optional @emnapi/wasi-threads and tslib as extraneous on this platform. Both are required by npm’s lock validation here. A clean install in an isolated temporary directory using only the two manifests succeeded without modifying the workspace installation.

## Verification ledger

| Command                                                                                       | Exit         | Evidence                                                                                                                                                                                            |
| --------------------------------------------------------------------------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck` and `npm run lint`                                                        | 0 each       | PASS                                                                                                                                                                                                |
| `npm test -- src/tests/formattedEmail.test.tsx`                                               | 1 then 0     | Mixed regression reproduced with 9/10 passing, then 10/10                                                                                                                                           |
| `npm test`                                                                                    | 0            | 306/306 in 15 files                                                                                                                                                                                 |
| `npm run test:coverage`                                                                       | 0            | Intermediate 305 passing, final 306. Statements 93.98%, branches 90.11%, functions 95.73%, lines 95.83%. Statements previously 93.45%.                                                              |
| `npm run build`                                                                               | 0 twice      | Rebuilt after privacy notice changed. App JS 243.79 kB (71.33 gzip), entry 245.35 kB (78.05 gzip). Final Vite build phase 418 ms.                                                                   |
| `npm run test:e2e -- --workers=3`                                                             | 0, 1, 0      | 52 passed before mixed fix. After fix 51 passed, one page context destroyed during desktop contrast evaluation while editing an imported document. Full unchanged rerun 52/52. No timeout increase. |
| `npx playwright test --config playwright.preview.config.ts --workers=3`                       | 0 twice      | Production Chromium 49/49 in both runs. 320, 390, 768, 1440 formatted probes and 1024 workspace and diagnostics checks.                                                                             |
| `npm update cross-spawn --ignore-scripts --no-audit --no-fund --cache /tmp/ii-audit-cache`    | 0            | Narrow compatible lock update. A package-lock-only install alone did not restore optional entries.                                                                                                  |
| `npm ls --all` and `npm ci --dry-run --ignore-scripts --no-audit --cache /tmp/ii-audit-cache` | 0 each final | See intermediate lock failure above.                                                                                                                                                                |
| `npm ci --ignore-scripts --no-fund --no-audit --cache /tmp/ii-audit-cache`                    | 0            | Isolated manifest copy, 266 installed                                                                                                                                                               |
| `npm audit --omit=dev --json`                                                                 | 0            | PASS, zero runtime findings                                                                                                                                                                         |
| `npm audit --json`                                                                            | 1            | FAIL, 13 moderate development entries. Non-blocking under the reviewed exposure.                                                                                                                    |
| `npm run format:check` and `git diff --check HEAD`                                            | 0 each       | Formatting and tracked whitespace. Separate proposed-file scan covers untracked text.                                                                                                               |

Synthetic Chromium observed one user-initiated body request in the diagnostic-disabled scenario, no additional reader request on layout change, and one authorized image URL in the formatted fixture. No new real Gmail timing was collected. Build and test times do not measure Gmail performance.

## Proposed checkpoint inventory

Only after explicit approval, from the reviewed HEAD and unchanged worktree, run the exact path list below. Review the staged diff, rerun the ledger on the staged snapshot and stop on a new failure or scope change. The owner acknowledged the existing development audit exception. The inventory below records the approved scope.

```bash
git add -- AGENTS.md \
  README.md \
  browser-tests/fixtures/google.ts \
  browser-tests/fixtures/workspaceControls.ts \
  browser-tests/formatted.spec.ts \
  browser-tests/gmail.spec.ts \
  browser-tests/landing.spec.ts \
  browser-tests/readability.spec.ts \
  browser-tests/reader.spec.ts \
  browser-tests/workspace.spec.ts \
  docs/INDEX.md \
  docs/architecture/ADR/0009-on-demand-plain-text-reader.md \
  docs/architecture/ADR/0010-reversible-email-readability.md \
  docs/architecture/ADR/0011-isolated-formatted-email.md \
  docs/architecture/ARCHITECTURE.md \
  docs/architecture/DATA_MODEL.md \
  docs/architecture/GMAIL_READER_DESIGN.md \
  docs/design/DESIGN_SYSTEM.md \
  docs/design/SCREEN_INVENTORY.md \
  docs/design/UX_SPEC.md \
  docs/learning/EMAIL_READER_CONCEPTS.md \
  docs/learning/ENGINEERING_JOURNAL.md \
  docs/learning/INTERVIEW_PREPARATION.md \
  docs/product/PRD.md \
  docs/product/ROADMAP.md \
  docs/quality/GMAIL_HTML_FALLBACK_REPORT.md \
  docs/quality/GMAIL_READABILITY_REPORT.md \
  docs/quality/GMAIL_READER_CHANGE_REPORT.md \
  docs/quality/PHASE_3B_FINALIZATION_REPORT.md \
  docs/quality/TEST_STRATEGY.md \
  docs/quality/VERIFICATION.md \
  docs/security/PRIVACY.md \
  docs/security/SECURITY.md \
  docs/security/THREAT_MODEL.md \
  package-lock.json \
  package.json \
  playwright.preview.config.ts \
  src/app/App.tsx \
  src/domain/messageContent.ts \
  src/features/inbox/MessageContent.tsx \
  src/features/inbox/MessageDetail.tsx \
  src/features/landing/LandingPage.tsx \
  src/features/landing/ProductPreview.tsx \
  src/features/landing/landing.css \
  src/features/reader/ReaderBody.tsx \
  src/features/reader/formattedEmail.ts \
  src/features/reader/htmlToReadableText.ts \
  src/features/reader/parseGmailContent.ts \
  src/features/reader/readerErrors.ts \
  src/features/reader/readerLinks.ts \
  src/features/reader/readerStructure.ts \
  src/features/reader/textQuality.ts \
  src/features/settings/GmailConnection.tsx \
  src/hooks/useMessageReader.ts \
  src/repositories/gmailMessageContentRepository.ts \
  src/services/readerInstrumentation.ts \
  src/styles/workspace.css \
  src/tests/formattedEmail.test.tsx \
  src/tests/marketingFixture.ts \
  src/tests/readability.test.ts \
  src/tests/readabilityUi.test.tsx \
  src/tests/readerFixtures.ts \
  src/tests/readerMime.test.ts \
  src/tests/readerRepository.test.ts \
  src/tests/readerUi.test.tsx
git diff --cached --stat
git diff --cached --check
git diff --cached
```

The inventory includes the existing landing alignment and synthetic preview work, reader source and styles, Gmail adapter, tests, package and CI-preview configuration, design notes, ADRs and reports. The review included status, tracked patch and untracked paths, scope and storage searches and credential-pattern and URL checks. Long query samples were synthetic reserved test hosts. Exclude .env.local, .cache/, .tmp/, node_modules/, coverage/, dist/, output/ and tsconfig.tsbuildinfo. No screenshots, logs, traces, private identifiers or diagnostics are proposed. Pattern review cannot prove absence of every possible secret.

After review and explicit commit approval only, the proposed command is

```bash
git commit -m 'feat(gmail-reader): finalize formatted and readable email experience' -m 'Add bounded on-demand Gmail MIME decoding, isolated formatted rendering, structured readable text and decoded Original source. Validate links and gate remote images per message. Refine theme, responsive reader and landing alignment. Add development diagnostics, security regressions and owner-operated acceptance evidence.'
```

Record the resulting hash. Keep the checkpoint local. With separate authorization, review the branch against the then-current integration base, run CI and repeat browser checks on the integration candidate. Do not publish, merge or deploy implicitly. If a regression emerges, stop integration and prepare a reviewed revert of the checkpoint without discarding working files.

Next planned milestone is initial historical synchronization under the original Phase 3 roadmap after the data-retention and deletion design is approved. No work on it is included.

## Historical investigations and superseded gates

The following dated evidence includes earlier failed trials and pending verdicts. Only the release section above describes current acceptance.

## 2026-12-13 formatted reader implementation — owner acceptance still pending

A later full development run exited 1 with 49/50 passing after the existing 390px onboarding case timed out. That case passed in isolation, and an uninterrupted complete rerun passed 50/50. The timeout cause remains unconfirmed. The final production-preview rerun passed 47/47.

The owner asked for HTML-coded messages to appear as formatted email, with aligned layout, working hyperlinks and images. Source inspection confirmed the previous UI offered only extracted Readable text and decoded Original source; neither could retain HTML tables, alignment or images. The earlier Coursera Readable failures remain owner-reported symptoms with an unknown MIME boundary. No real email, screenshot, URL or structural record was accessed during this implementation.

**Implemented:** `formattedEmail.ts` serializes a bounded parse5 tree into a fixed HTML, attribute and inline-style allowlist. It drops active elements, head styles, hidden preheaders, large invisible-only padding, CSS URL-bearing declarations and 1–2px image pixels. Safe table/alignment/text content is retained. `parseGmailContent` carries the sanitized documents in the active `ReaderPresentation`; a clean plain alternative remains Readable, with Formatted available only when a visible HTML candidate exists. Formatted is the default when the alternative passes vocabulary overlap and material-fact preservation, or when HTML is the selected/only body. If a plain/HTML pair differs materially, Readable stays the default and Formatted warns. Original keeps its decoded source unchanged. `ReaderBody` shows the formatted document in an opaque sandboxed iframe, with click-only validated HTTP(S) links and remote HTTPS images blocked until an explicit per-message button click. Images use no referrer. The choice, body and sanitized documents remain in active memory and clear with the reader. Metadata sync, Gmail scope, FULL request timing, diagnostics, onboarding and write boundaries are unchanged.

**Synthetic before/after:** A table-based message with centered table, right-aligned cell, heading, ₹1,499 price, 30 November deadline, unsubscribe text, a link, image and hostile script was previously flattened to text in Readable or displayed as source in Original. The new Formatted frame preserves the table/cell alignment and meaningful text; the script/form/frame and pixel are absent; the link opens only after a click; the banner is a placeholder until image consent. This is fixture evidence, not the owner's actual message. A separate test proves that when HTML omits a plain-text price, Formatted is not chosen by default.

**Limits:** Exact Gmail rendering is unattainable with this safe subset: Gmail's own CSS handling and image proxy differ. Class-based stylesheet rules are intentionally removed; CID/data/attachment images and out-of-line bodies remain unsupported. The isolated frame has an independent scrollbar and cannot be auto-sized through the parent because it has an opaque origin. External image hosts can identify a viewer after consent; link validation does not establish trust. The original Coursera case must be reopened by the owner to determine whether its HTML candidate is available and whether Formatted actually resolves the reported symptoms. Phase 3B remains open; no checkpoint is approved.

**Files changed in this Formatted-view task** (the wider working tree also contains preserved, earlier uncommitted Phase 3B work):

| Area                                                      | Files                                                                                                                                                                                                                                                                 |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reader and domain                                         | `src/features/reader/formattedEmail.ts`, `parseGmailContent.ts`, `ReaderBody.tsx`, `htmlToReadableText.ts`, `src/domain/messageContent.ts`                                                                                                                            |
| Styling and browser configuration                         | `src/styles/workspace.css`, `playwright.preview.config.ts`                                                                                                                                                                                                            |
| Tests                                                     | `src/tests/formattedEmail.test.tsx`, `readabilityUi.test.tsx`, `browser-tests/formatted.spec.ts`, `readability.spec.ts`, `reader.spec.ts`                                                                                                                             |
| Product and operational documentation                     | `README.md`, `AGENTS.md`, `docs/INDEX.md`, `docs/product/PRD.md`, `ROADMAP.md`, `docs/quality/VERIFICATION.md`, `TEST_STRATEGY.md`, `GMAIL_READABILITY_REPORT.md`, `PHASE_3B_FINALIZATION_REPORT.md`                                                                  |
| Design, architecture, security and learning documentation | `docs/design/SCREEN_INVENTORY.md`, `UX_SPEC.md`, `docs/architecture/GMAIL_READER_DESIGN.md`, `ADR/0011-isolated-formatted-email.md`, `docs/security/PRIVACY.md`, `SECURITY.md`, `THREAT_MODEL.md`, `docs/learning/ENGINEERING_JOURNAL.md`, `INTERVIEW_PREPARATION.md` |

**Verification on this change:** `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run test:coverage` (304 passing tests; final coverage run 93.67% statements / 90.57% branches), `npm run build`, and `git diff --check HEAD` all exited 0. The first complete development Chromium run exited 1 with 46/50 passing because an image-only HTML alternative incorrectly became the default for a valid plain body. A targeted visible-text gate fixed that regression; the four failed cases passed in an isolated rerun, then the complete development suite passed 50/50 (exit 0). Production preview passed 47/47 (exit 0). Synthetic screenshots are under ignored `output/playwright/formatted-390.png`, `formatted-1440.png` and `formatted-images-*.png`. No real-mail screenshots were captured.

### Owner-operated Formatted acceptance

At `http://127.0.0.1:5173/`, start the current development app and hard reload before connecting through the existing read-only flow. Open the original failing message. Confirm whether **Message text** offers **Formatted**; if absent, report only that fact and use the existing structural diagnostic procedure below. If present, compare Formatted, Readable and Original for CSS residue, alignment, image placement, price, deadline and unsubscribe information. Report each criterion as pass/fail without copying content or screenshots. Remote images are blocked initially; choose **Load remote images for this message** only if you accept direct requests to the sender's image hosts. Inspect a link destination before opening it; click only if trusted. Close the reader, reopen and confirm image consent resets, then disconnect. Do not share raw MIME, addresses, URLs, account details, browser logs, screenshots or tokens. If the original message still fails, share only the approved structural JSON from the development diagnostic. Until this acceptance passes, Phase 3B stays open.

## 2026-12-08 owner retest and this investigation

The owner retested the original Coursera message after the prior synthetic repair and reported **4 pass, 11 fail, 1 not applicable**. The seven continuing content complaints are CSS residue, invisible padding, dominant tracking URLs, structural readability, missing price, missing deadline and missing unsubscribe information. These are owner observations, not independently reproduced real-message defects. The exact MIME/selection stage remains unknown because no approved structural record has yet been collected.

The four other failed labels need narrower interpretation:

| Owner label        | Current assessment                                                                                                                                                                                                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Original fidelity  | **Expectation mismatch:** the owner expected Gmail-like visual formatting. Original means unchanged decoded MIME text, not the original HTML layout or raw MIME bytes. Synthetic exact-equality checks pass.                                                 |
| Inert links        | **Inspection unavailable:** no automatic navigation or executable link behavior was reported. The control only appears for extracted HTML anchors; a plain-text selection can have inert URLs with no destination list. The UI now explains that limitation. |
| Diagnostic copying | **Unverified:** the owner is unsure whether copying failed. The app previously depended on the Clipboard API. A read-only, selectable allowlisted JSON field now supports manual copy if the API is blocked or unavailable.                                  |
| Reader cleanup     | **Expected clipboard behavior:** copied text remained in the operating-system clipboard. Closing clears the app's active record, not the OS clipboard. Browser tests check those separately; the app does not silently overwrite the clipboard.              |

The local `127.0.0.1:5173` listener returned HTTP 200 and served current `textQuality.ts` and `ReaderBody.tsx` modules with `Cache-Control: no-cache`. After this edit the served reader module contained `phase3b-diagnostic-v2` and the manual-copy field. The repo has no service-worker registration. This establishes what the local server serves, **not** which code a previously open owner tab executed. The visible version marker and hard reload in the next acceptance run address that uncertainty.

Source review confirmed a **separate correctness defect**: the old all-three contamination branch could choose a semantically incomplete HTML alternative without any content-preservation check. Synthetic alternatives that omit or alter an explicit price, deadline, numeric condition, legal term or unsubscribe now reproduce that risk. The selector now requires three shared substantive terms **and** exact normalized preservation of detected material facts before replacing a visible plain part. When an alternative fails that gate, Readable keeps the conservatively cleaned plain candidate where supported and explains that the HTML alternative may omit details; Original remains unchanged. This is a bounded safety gate, not proof of general semantic equivalence or a fix for the owner's actual message. No further contamination thresholds were widened.

The diagnostic now shows collecting/ready states, a fixed implementation marker, Clipboard API success/unavailable/blocked states and the same strict JSON in a selectable read-only field. It remains opt-in, memory-only and unavailable in production. Synthetic tests cover successful copy, rejected/unavailable clipboard paths, selection of the manual field, exact Original after diagnostic refetch, record cleanup independent of clipboard persistence, and production absence. The previous report below is a historical account of the **earlier** synthetic pass; its real-mail acceptance-pending verdict has since become an owner-confirmed retest failure.

### Next owner-operated structural evidence

1. At the registered local development origin `http://127.0.0.1:5173/`, hard reload the app before connecting Gmail. Open the original message if it is inside the bounded sample. Do not capture screenshots, traces, raw MIME, console output or message text.
2. Inside the open reader, expand **Reader structure (development only)**. Confirm the visible marker **Reader implementation: phase3b-diagnostic-v2**. If it is absent, stop and report a stale/unknown browser build rather than assessing readability.
3. Check **Enable structural diagnostics and reload this message**. Wait for **Structural fields ready for inspection**. If collection remains pending or shows a safe error, report only that state.
4. Use **Copy structural fields**. If the browser blocks clipboard access, focus **Approved structural JSON for manual copy**; its contents are selected and can be copied with the keyboard. Share only that allowlisted JSON. Do not paste private mail, URLs, message IDs, screenshots or authorization data.
5. Note whether Readable shows CSS/padding/long URLs. For each price, deadline and unsubscribe item, report only **present in Original? yes/no** and **present in Readable? yes/no**; do not send the actual words or values. Original is decoded text, not Gmail's visual layout. If **Inspect link destinations** is absent, note that fact; plain-text URLs remain inert and may have no extracted HTML link entries.
6. Close the reader and confirm the app diagnostic panel disappears. A previously copied OS clipboard value may remain; do not use it as a cleanup test. Disconnect Gmail and confirm mock mode.

The next code decision depends on the approved structural counts, selected representation and reason. If they do not identify a safe fix, leave Phase 3B open rather than widening cleanup rules speculatively.

### Current verification and checkpoint gate

| Check                             | Status and evidence                                                                                                                                                                    |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript                        | PASS — `npm run typecheck`, exit 0                                                                                                                                                     |
| ESLint                            | PASS — `npm run lint`, exit 0                                                                                                                                                          |
| Formatting                        | PASS — `npm run format:check`, exit 0; final documentation check passed                                                                                                                |
| Unit/component coverage           | PASS — `npm run test:coverage`, exit 0: 296 tests in 14 files; 94.07% statements, 91.07% branches, 95.85% functions, 95.55% lines in configured scope                                  |
| Development Chromium              | PASS — second complete `npm run test:e2e` exit 0: 48/48; first complete attempt exited 1 after a synthetic screenshot timeout                                                          |
| Production build                  | PASS — `npm run build`, exit 0; App chunk 233.08 kB raw / 67.61 kB gzip                                                                                                                |
| Production-preview Chromium       | PASS — `npx playwright test --config=playwright.preview.config.ts`, exit 0: 45 intercepted scenarios                                                                                   |
| Production diagnostic disablement | PASS for tested path — no marker, control or manual JSON in production assets/UI; clipboard sentinel unchanged; helper code remains bundled but production callback wiring is inactive |
| Git whitespace and staging        | PASS — `git diff --check HEAD` exit 0; `git diff --cached --name-only` empty, final documentation check passed                                                                         |
| Original Coursera message         | FAIL in owner-reported retest; owner structural evidence pending after diagnostic fallback                                                                                             |

No real Gmail content, credentials or screenshot was used in these synthetic checks. The cumulative 56-path inventory below remains uncommitted. Phase 3B is **not checkpoint ready**: actual owner acceptance failed, the structural boundary remains unknown and diff approval has not been given.

The first final-code development Chromium run exited 1 with 47 passed/1 failed. Its single failure was a 30-second Playwright screenshot timeout in the existing synthetic 1440px Gmail test, after the detail content assertion succeeded. The isolated scenario passed on immediate rerun (exit 0, 1 passed); a second full run then passed 48/48 (exit 0). The initial capture failure remains recorded.

## Historical previous synthetic pass

Date: 2026-12-08. Branch: `feat/gmail-message-reader`. HEAD at start: `acb16fbcbb82ec661527031a568d9963a4eb5070`. A create/remove write probe succeeded. The cumulative reader work was already uncommitted and remains preserved. No files were staged or committed; no real Gmail was accessed in this Codex session.

## Verdict and evidence boundary

**PASS — SYNTHETIC REMEDIATION VERIFIED; REAL-MAIL ACCEPTANCE PENDING.** The owner-authorized independent acceptance run confirmed that the original Coursera promotional message still displayed CSS rules, invisible padding and dominant tracking URLs in Readable mode. Original mode switched correctly and retrieval succeeded. The exact MIME structure, selected representation and failing pipeline stage remain unknown because the earlier structural control could not be reached below the 1100px split-pane threshold. A screenshot containing that real message was captured outside this session; it was not sought, viewed or used for implementation or fixtures.

Owner-provided real Gmail metadata measurements: **100/100 selected loaded, 0 failures, 24,091 ms excluding consent, 101 API attempts (1 list, 100 metadata), 0 retries**. Spam and Trash were excluded; additional messages exist beyond the sample. These are owner observations, not measurements independently made here and not reader-performance or full-mailbox claims.

## Confirmed synthetic failure mechanisms and remediation

The existing selector required CSS, invisible padding **and** recognized tracking query keys. A synthetic multipart message with two anchored presentation CSS rules, 128+ invisible padding characters and long URLs with an unrecognized query key passed through as plain text despite a matching, valid HTML alternative. Another synthetic plain-only example retained all presentation residue because the selector had no cleanup path. These two tests failed before remediation and pass afterward. This establishes a false-negative mechanism in the code, **not** that the owner message has the same MIME structure.

`textQuality.ts` now recognizes strong presentation residue only when at least two anchored CSS rule lines and 128 invisible padding characters coexist. It does not use a broad OR rule. If a safe HTML extraction has at least 30 characters and shares three substantive terms with the conservatively cleaned plain candidate, Readable uses it. Empty plain can use valid HTML. If HTML is missing, empty or unrelated, Readable suppresses only the anchored presentation CSS and very large format-only padding run. It compacts URL text only when at least two query URLs are 160+ characters and their combined length exceeds twice the rest of the visible text. Original retains the unchanged decoded source. If HTML extraction throws under the existing bounds, the original plain text remains visible with an explicit limitation. This deliberately leaves some contamination unresolved instead of silently dropping content.

Tests preserve a genuine fenced CSS tutorial, a normal long URL, ZWJ/ZWNJ in multilingual text, prices, dates, legal terms and unsubscribe information. The 127/128 padding boundary, unrelated/out-of-line HTML and existing all-eight signal combinations are covered. Safe HTML extraction remains inert text with bounded traversal; no active HTML, remote resources, attachment fetches or navigation were added. The live Coursera content has not been retested and may fail for another reason, including MIME discovery, charset, extraction or render handoff.

## Responsive structural diagnostics

The opt-in structural control now lives **inside the active reader** in both the split pane and native dialog, including 320, 390, 768, 1024 and 1440px browser checks. It starts disabled. Enabling it explicitly refetches the open message so its record describes that retrieval. It is cleared when the reader closes, selection changes, authorization changes or Gmail disconnects; request cancellation and stale-result guards also apply. The copy button requires a click and serializes a newly built literal object of fixed enums and bounded numbers. No arbitrary object properties, message text, IDs, URLs, headers, token or exception strings are copied. Synthetic clipboard canaries and cleanup checks passed.

Production guards prevent the hook from enabling the diagnostic gate or passing a reporting callback to the FULL repository. The repository constructs a record only when a callback is supplied; MIME parser diagnostic construction likewise requires a callback. The production App chunk still contains some structural helper code (`plainCandidates` was found), so the claim is **inactive collection/state path**, not complete code elimination. Production-preview Chromium verifies that no diagnostic UI or copy control is available and that a clipboard sentinel is unchanged. A unit test verifies that a disabled gate never calls the reporter. This is runtime path evidence, not a formal proof against a compromised same-origin script or browser extension.

## Verification record

| Check                                  | Status                   | Evidence                                                                                                                                                     |
| -------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Pre-remediation synthetic reproduction | PASS                     | `npx vitest run src/tests/readability.test.ts` exit 1 with the two expected failing examples; later corrected.                                               |
| TypeScript                             | PASS                     | `npm run typecheck` exit 0.                                                                                                                                  |
| ESLint                                 | PASS                     | `npm run lint` exit 0.                                                                                                                                       |
| Formatting                             | PASS                     | `npm run format:check` exit 0 after documentation formatting.                                                                                                |
| Unit/component coverage                | PASS                     | `npm run test:coverage` exit 0: 286 tests / 14 files; 93.92% statements, 90.99% branches, 95.78% functions, 95.51% lines in configured scope.                |
| Production build                       | PASS                     | `npm run build` exit 0; App chunk 230.48 kB raw / 66.75 kB gzip, index 252.01 / 80.09. Final build after documentation updates.                              |
| Development Chromium                   | PASS                     | `npm run test:e2e` exit 0: 47/47, including five responsive diagnostic widths and previous OAuth/onboarding/workspace/reader paths.                          |
| Production-preview Chromium            | PASS                     | `npx playwright test --config=playwright.preview.config.ts` exit 0: 44/44, including five production-width diagnostic absence and clipboard-sentinel checks. |
| Git whitespace                         | PASS                     | Final `git diff --check HEAD` exit 0 after documentation update.                                                                                             |
| Original owner Coursera message        | OWNER ACCEPTANCE PENDING | Owner-confirmed prior failure; no retest after synthetic remediation.                                                                                        |

An intermediate unit run failed two stale expectations after the initial cleanup change; both were corrected and the full 286-test suite passed. The original pre-remediation 279-test/42-development/39-preview results are historical, not current evidence. Prior online audit reported 14 development-tree advisories (11 critical, 3 moderate) and zero production-tree advisories; no forced upgrades or new dependencies were made in this pass. Those advisories remain a separate dependency review.

## Owner-operated acceptance, at any viewport width

1. Run `npm run dev` and open the exact registered local origin, `http://127.0.0.1:5173/`. Connect using the existing read-only Gmail flow. Do not share a token, ID or message screenshot.
2. Open the original failing message if it is in the bounded 100-message sample. The reader may be a dialog or pane; the steps are identical. If absent, report **NOT TESTED** rather than expanding discovery.
3. Within the **open reader**, expand **Reader structure (development only)**, enable **structural diagnostics**, and wait for the explicit refetch to finish. Click **Copy structural fields**. Share only that JSON if desired; it contains predefined counts/enums. Do not copy browser logs, email text, destinations or raw MIME.
4. Compare **Readable** and **Original text**. Mark PASS/FAIL for CSS/padding removal, bounded URLs, and preservation of headings, price/currency, dates, legal terms and unsubscribe text. Inspect a destination only with the explicit text disclosure; it must not open or fetch automatically.
5. Close the reader and confirm the active structural record is gone. Disconnect Gmail and confirm mock mode. Optional additional owner checks: personal, university, recruitment, receipt, newsletter, technical code/URL and multilingual mail. Report only PASS/FAIL/NOT TESTED and approved structural fields.

If the Coursera message still fails, keep Phase 3B open. The fixed record can distinguish candidate counts, quality evidence, extraction/selection reason and safe failure code without collecting content. Use the result to build another synthetic reproduction. A production build has no diagnostic control; use the development server for this acceptance procedure.

## Security, limitations and checkpoint

Gmail remains `gmail.readonly`; metadata discovery is unchanged and FULL requests remain selected-only GETs. Tokens and active bodies remain in memory; bodies do not enter browser storage, telemetry, URL/history, logs or diagnostics. No new HTML sink, link click action, external model, attachment retrieval or Gmail write request was introduced. Memory clearing drops application references; it does not erase browser/OS copies or protect against extensions, screenshots or compromised same-origin code. Synthetic browser artifacts may contain fixture content only; no real-mail artifact is part of the proposed checkpoint.

The heuristic may miss non-anchored CSS, smaller padding, non-query trackers or other MIME shapes. The overlap gate can reject a valid but differently worded HTML alternative. Plain cleanup can falsely suppress a rare technical message beginning with CSS and a large invisible run; Original is reversible. HTML extraction does not implement a full visual CSS cascade. Other charsets, out-of-line content and rich HTML remain limited by the existing reader design. No broad provider compatibility or actual reader-latency claim follows from synthetic tests.

Checkpoint readiness: **blocked by owner-operated real-message acceptance and explicit diff approval**. The proposed commit message after those gates is `feat(gmail-reader): finalize safe MIME readability and regression coverage`. No staging occurs until the owner reviews the cumulative diff. Intended inventory is every reviewed application, test, browser, dependency and documentation path in `git status`; exclude `.env.local`, `dist`, `coverage`, `output`, `node_modules`, caches, traces, screenshots containing real data and temporary logs. A future rollback would use a normal revert of an approved local commit, preserving the current uncommitted work now.

## Cumulative changed-file inventory

The following 56 paths are the complete modified/untracked working-tree inventory at this review. All require owner diff review before staging. No path is currently staged.

```text
AGENTS.md
README.md
browser-tests/fixtures/google.ts
browser-tests/fixtures/workspaceControls.ts
browser-tests/gmail.spec.ts
browser-tests/readability.spec.ts
browser-tests/reader.spec.ts
browser-tests/workspace.spec.ts
docs/INDEX.md
docs/architecture/ADR/0009-on-demand-plain-text-reader.md
docs/architecture/ADR/0010-reversible-email-readability.md
docs/architecture/ARCHITECTURE.md
docs/architecture/DATA_MODEL.md
docs/architecture/GMAIL_READER_DESIGN.md
docs/design/SCREEN_INVENTORY.md
docs/design/UX_SPEC.md
docs/learning/EMAIL_READER_CONCEPTS.md
docs/learning/ENGINEERING_JOURNAL.md
docs/learning/INTERVIEW_PREPARATION.md
docs/product/PRD.md
docs/product/ROADMAP.md
docs/quality/GMAIL_HTML_FALLBACK_REPORT.md
docs/quality/GMAIL_READABILITY_REPORT.md
docs/quality/GMAIL_READER_CHANGE_REPORT.md
docs/quality/PHASE_3B_FINALIZATION_REPORT.md
docs/quality/TEST_STRATEGY.md
docs/quality/VERIFICATION.md
docs/security/PRIVACY.md
docs/security/SECURITY.md
docs/security/THREAT_MODEL.md
package-lock.json
package.json
playwright.preview.config.ts
src/app/App.tsx
src/domain/messageContent.ts
src/features/inbox/MessageContent.tsx
src/features/inbox/MessageDetail.tsx
src/features/landing/LandingPage.tsx
src/features/reader/ReaderBody.tsx
src/features/reader/htmlToReadableText.ts
src/features/reader/parseGmailContent.ts
src/features/reader/readerErrors.ts
src/features/reader/readerLinks.ts
src/features/reader/readerStructure.ts
src/features/reader/textQuality.ts
src/hooks/useMessageReader.ts
src/repositories/gmailMessageContentRepository.ts
src/services/readerInstrumentation.ts
src/styles/workspace.css
src/tests/marketingFixture.ts
src/tests/readability.test.ts
src/tests/readabilityUi.test.tsx
src/tests/readerFixtures.ts
src/tests/readerMime.test.ts
src/tests/readerRepository.test.ts
src/tests/readerUi.test.tsx
```
