# Verification record

## 2026-12-31 — Phase 8 preparation

The built app ran in Cloudflare's local runtime (wrangler 4.177.0) with fake Google services. Checks cover headers on every route, framing with a control, unpublished settings, uncached missing files, sign-in, storage and formatted mail. Not tested: a real deployment, Cloudflare Access, or Google's real sign-in window.

## 2026-12-31 — S2 optional sending

Fakes only. **No real message was sent.** Tests cover denied and partial permission, the wrong account, double clicks, every class of answer, a lost answer, a redirected Reply-To, threading, and a session that ends during a send. They found one defect, now fixed: the wrong-account warning disappeared at once.

## 2026-12-31 — Post-merge attack review

Synthetic data only. Reading the merged code as an attacker found five defects. Each got a failing test before its fix: a malformed sender address locked the cache, an impossible date blanked Insights, repeated Escape hid a draft, a refresh could exceed the saved limit, and names with joining characters were refused.

## 2026-12-31 — S1 compose, simulated

- Tests cover header injection, hostile addresses and sender names, Unicode subjects and bodies through an independent decoder, reply-all without yourself or Bcc, thread headers, double clicks and lost answers.
- Compose makes no network request, stores nothing and is absent in Gmail mode.

## 2026-12-31 — R2 conversation reader

Synthetic data only. No thread is requested without a click, listing one requests no bodies, a late reply never appears under another message, and closing forgets it. A hostile thread ID is rejected before it reaches a URL. Attachments and embedded (CID) images remain unsupported: decision D07 keeps attachment access behind its own review.

## 2026-12-31 — Phases 5, 6 and 7

Synthetic data only.

- Sender patterns are rebuilt from loaded mail. They flag new senders and unusual subjects. The adaptive reading policy (`shadow-1`) only reports what it would open. Nothing acts on it.
- No labelled holdout exists, so accuracy, precision, recall and high-priority misses are **not measured**. The Phase 5 and 6 gates that need one stay open, and the shadow policy must not be switched on before then.
- Corrections survive a reload, stay with one account, disappear with the cache and cause no Gmail write.
- A screenshot review found Insights overflowing on phones. A browser test now covers it.

## 2026-12-31 — Phase 4F incremental refresh

Synthetic data only.

- 150 seeded random mailboxes, each with four rounds of additions, deletions, label changes, expired history, crashes and outages. After the last refresh, saved mail matched the mailbox every time. Deliberately breaking the handling of restored mail made this test fail. Breaking the gap rule did not, so that rule has its own test, which does fail when broken.
- Chromium tests cover minimal requests, a reload in the middle, an expired history, a cache cleared from another tab and a lost connection.
- Not verified: real Gmail history retention, timing and quota.

## 2026-12-31 — Phase 4E.5 hardening review

Synthetic data only. The [owner acceptance checklist](PHASE_4E_ACCEPTANCE.md) is pending.

- A pattern scan of added lines in all Git history found no API keys, OAuth client secrets, access tokens or private keys. This is not a substitute for a dedicated secret scanner.
- The built page had no content security policy. It now has one. A browser test on the production build injects inline and remote scripts, a base URL change and an outbound request. All were blocked. Normal use, formatted mail and opt-in images cause no violation.
- Direction override characters could disguise a subject, sender or attachment name. They are now removed on arrival and when saved rows are read.
- Limits: `frame-ancestors` needs an HTTP header from the future host. Google sign-in and revocation under the policy were tested only with a fake Google script, so checklist step 9 covers the real one.

## 2026-12-29 — Phase 4E.4 reader stability and isolation

Branch feat/reader-import-isolation from `main` at d57a6c8, Node 24.24.0. Synthetic intercepted Gmail responses only. No real Gmail access.

- typecheck, lint, format check and build exit 0. npm audit reports 0 vulnerabilities. Coverage run: 486/486 tests. Statements 86.71%, branches 85.66%, functions 85.50%, lines 88.27%.
- Development Chromium: 129/129. Production preview: 88/88.
- During an import, an open message kept the same frame element, its image choice and its selection, with one FULL request in total.
- New cases also cover image permission between messages, view changes, unlocking again, account switching, and a FULL reply that arrives after disconnect, deletion or a missed broadcast.
- Before the fix, a message closed by a view change or a lock reopened by itself when its row returned. Two unit tests also failed because a replaced cache did not clear visible mail.
- An intermediate version broke Back in the demo reader. An existing test caught it and the fix was narrowed to live mail.
- The existing retention-expiry test failed 3 of 25 runs under load because it changed the database while the new cache was still being read. It now waits for that read and passed 25 of 25. Access was refused in either case.
- Not verified: browsers other than Chromium, and real Gmail.

## 2026-12-29 — Phase 4E.3 import controls

Branch feat/historical-import-controls from `main` at a1ad42c, Node 24.24.0. Synthetic intercepted Gmail responses only. No real Gmail access.

- typecheck, lint, format check and build exit 0. npm audit reports 0 vulnerabilities. Coverage run: 485/485 tests. Statements 86.70%, branches 85.64%, functions 85.47%, lines 88.25%.
- Development Chromium: 121/121. Production preview: 80/80.
- New browser cases use the Settings controls with mailboxes of 0, 100, 1,000 and 101 messages against a limit of 100. They also cover pause, repeated reloads, cancel, selective retry, 429, 403, 401, offline, a second tab, renewal and search during an import. The full-count cases request each message once and make no unexpected API call.
- Before their fixes, these cases failed for two defects: cancelling locked its own tab, and renewal changed the last import time.
- One temporary probe, not kept as a test, imported 5,000 of 5,001 messages through the interface in 16.8 seconds with 5,000 unique metadata requests. The longest main-thread task was 90 ms. Responses were local and immediate, so this is not a Gmail estimate.
- Not verified: real Gmail latency and quota, other browsers, and real low-storage conditions. The storage-full path has unit and coordinator coverage only.

## 2026-12-29 — Phase 4E.2 cached inbox restoration

Branch feat/cached-inbox-restoration from `main` at 3e09d16, Node 24.24.0. Synthetic data only. No real Gmail access. Browser tests insert saved rows directly into IndexedDB because the workspace has no import controls.

- typecheck, lint and build exit 0. Coverage run: 458/458 tests in 21 files. Statements 86.50%, branches 85.81%, functions 84.92%, lines 88.02%.
- Development Chromium: 105 of 106 in the full run. The one failure was the existing retention-expiry identity test, described below. Production preview: 65/65.
- That test also failed 16 of 40 runs on unmodified `main` under parallel load. The app's startup purge of expired data sometimes ran first, so access was refused as stale instead of locked. With the purge disabled in the test, 40/40 passed; the control copy failed 15 of 40 in the same run. The test now isolates the purge. Application code was unchanged.
- New browser cases cover reload and reauthorization, another account, damaged rows, a failed live sample, locking, opening one saved message, and 5,000 rows at 320px and 1440px. No FULL request occurs before a message is opened.
- Restore time for 5,000 synthetic rows in four measurements, two widths on each build: first batch 16–42 ms, all rows 678–960 ms. This measures local storage and classification on one container after verification. It excludes rendering and identity requests, and is not a Gmail or device benchmark.

## 2026-12-29 — Phase 4E.1 follow-up

Based on merged `main` at a0c3e70, Node 24.24.0. Synthetic data only. No real Gmail access.

- Before changes, `npm audit` reported 12 advisories: 1 critical (Vite development server), 1 high (parse5) and 10 moderate. After updates both `npm audit` and `npm audit --omit=dev` report 0. A clean npm 11 `npm ci` passed.
- typecheck, lint and build exit 0. Coverage run: 436/436 tests in 20 files. Statements 84.84%, branches 84.81%, functions 83.82%, lines 86.37%.
- Development Chromium: 99/99, run as three shards. Production preview: 58/58. After the final test-only edit, the 10 preview readability cases were rerun and passed.
- The narrow-screen structural-diagnostics test failed 12/12 before the fix, and also on 0e7b1e6. Related 320px and 390px cases failed 4 of 20 runs across all widths on unmodified a0c3e70. Playwright clicked in the same frame as its scroll and hit the email frame's previous position. A separate click after the scroll worked, so application code was unchanged. The affected cases then passed 60/60 repeated runs.
- Limits: the installed Chromium build (1243) is older than the one pinned by Playwright 1.64.1 (1248). Owner review of the 4E.1 controls and real-account checks remain open.

## Phase 4D — recovery hardening

Branch feat/historical-sync on Node 24.13.0 and npm 11.6.2. Approved 18-path 4C.3 snapshot committed locally as `d6a4008a5127988eca484beb4c30864f86e8ffd0` after staged inventory comparison, whitespace validation and npm ls --package-lock-only --all. Clean tree confirmed before 4D. No dependency, schema, scope or workspace activation changes. No dependency audit rerun or remote CI. All Gmail fixtures synthetic.

### Reproductions and fixes

- `npm test -- src/tests/mailCacheRepository.test.ts -t 'wall jump|budget is exhausted'` exited 1 with three failures. The wall-only scheduler skipped an 8 s delay after a +60 s jump and waited 68 s after a −60 s jump. Require both elapsed and wall eligibility in the active run, pausing rather than exceeding 30 s. At reservation 20,000 the budget transition cleared a five-second deadline. Preserve the recorded deadline at either budget stop. Subsequent file runs exited 1 (27/28, rollback crossed consent) and 1 (32/33, a small rollback caught up before storage access). Separate the in-window jump from a pre-consent rollback still present at storage access. Final file run exited 0, 33/33.
- `npm run test:e2e -- browser-tests/historical.spec.ts -g 'repeated interruption'` initially exited 1 because a listener attached after the adapter saw cancelled instead of locked. Register before adapter completion to simulate loss before publication. Second run exited 1 because the header type/length guard conflated a 32,769-byte subject with malformed structure. Split out the byte limit in gmailMetadata.ts. Both oversized rows now yield tooLarge while the session sample keeps partial-failure handling. `npm run test:e2e -- browser-tests/historical.spec.ts browser-tests/storage.spec.ts -g 'repeated interruption|CORS-hidden|stale 401|missed invalidation'` passed 4/4 exit 0.

### Local gates

- `npm run typecheck`, `npm run lint` and `node_modules/.bin/tsc --ignoreConfig --noEmit --target es2022 --module esnext --moduleResolution bundler --skipLibCheck --types node --strict browser-tests/historical.spec.ts browser-tests/storage.spec.ts` exited 0.
- `npm run test:coverage` initially exited 1 with 423/424. The existing readerUi selection/reopen case exceeded its 5 s timeout during concurrent Chromium verification. Isolated rerun exited 0 in 15.49 s with 424/424 across 19 files. No timeout or threshold changes. Statements 88.20%, branches 88.35%, functions 85.83%, lines 89.54%, coordinator lines 93.75%. Contention is plausible, unproven.
- `npm run test:e2e -- browser-tests/historical.spec.ts browser-tests/storage.spec.ts browser-tests/identity.spec.ts browser-tests/requests.spec.ts browser-tests/gmail.spec.ts` exited 0, 43/43 (14 historical, 15 storage, 6 identity, 2 requests, 6 Gmail). [Fault matrix](TEST_STRATEGY.md#phase-4d-fault-matrix).
- `VITE_GOOGLE_CLIENT_ID=browser-test-public-client npm run build` exited 0. Production JS scan found no database name, recoveredInterruptedRun or profile query. `npx playwright test --config playwright.preview.config.ts browser-tests/gmail.spec.ts` exited 0 with 6/6. No reader changes.
- `npm run format:check`, `git diff --check`, `git diff --cached --exit-code` and `git diff --exit-code HEAD -- package.json package-lock.json` exited 0.

### Synthetic measurements

The 5,000-row normal sample reached provider exhaustion in 34,742.8 ms with 41.1 ms to first batch, 50 list, 5,000 metadata, 5,050 reservations and historical responses, four peak workers, one separate profile, zero pending, failed, duplicates or unexpected requests. Serialized control and entry payload measured 1,229,503 bytes.

Use 1,000 mixed rows to cross ten pages without allocating an entire worst-case mailbox. Every tenth subject is exactly 32,768 UTF-8 bytes, others mix multilingual and ordinary strings. Every fourth sender name is 1,024 bytes. Two separate fields exceed limits by one byte. Four admission losses at reservations 1, 103, 107 and 212 followed by reloads preserved 1,000 distinct keys with 998 indexed + 0 pending + 2 terminal tooLarge. No duplicate metadata dispatch. Ten list and 1,000 metadata requests vs 1,015 reservations (one lost list and four lost metadata reservations). Ten separate identity calls including final read admission. Entry shapes, stored JSON and console checks found no forbidden fixture canaries. No FULL or RAW requests.

Mixed payload measured 4,040,223 UTF-8 JSON bytes excluding engine overhead. Recovery admissions took 20.1/70.3/63.6/76.5 ms including identity and validation. Last resumed segment took 4,153.5 ms for 796 metadata requests and seven list requests, first batch 72.6 ms, 413 native readwrite transactions with median 3.8 ms and p95 6.1 ms from transaction creation to complete event. Final restore 92.9 ms, authorized summary with full validation 60 ms, bounded read of 100 rows 16.2 ms. Summary scans are linear and expensive if repeated per group. Keep current committed deltas, bounded reads and startup reconciliation. Key scans per page can grow superlinearly. These samples do not isolate key scan cost or justify new indexes.

Synthetic injection covers quota refusal and interrupted transactions, not actual disk exhaustion, power loss, arbitrary browser suspension or trustworthy time across reloads. Timings include browser scheduling and local contention. No live Gmail performance claim.

## Phase 4C.3

Local feat/historical-sync, Node 24.13.0, npm 11.6.2. Approved 18-path 4C.2 commit `18ad8b7f92a569d1d4bcae719da65e463b096c39` from 068efbf, 980 insertions and 163 deletions. Initial git add exited 128 on sandbox read-only .git. Authorized retry, staged inventory comparison, git diff --cached --check, npm ls --package-lock-only --all, commit and clean status succeeded. npm ls --depth=0 also reported extraneous local @emnapi/wasi-threads and tslib. No manifest or lockfile edits, audit rerun, real Gmail, remote CI or production enrollment. Previous development risk exceptions remain separate.

| Command                                                                                                                                                                          | Evidence                                                                                                                                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck` and `npm run lint`                                                                                                                                           | TypeScript passed. Initial lint exit 1 on two unused destructured fields. Replaced with explicit progress projection. Final checks exit 0                                                                                                 |
| `node_modules/.bin/tsc --ignoreConfig --noEmit --target es2022 --module esnext --moduleResolution bundler --skipLibCheck --types node --strict browser-tests/historical.spec.ts` | Exit 0                                                                                                                                                                                                                                    |
| `npm test -- src/tests/mailCacheRepository.test.ts`                                                                                                                              | Exit 0, 22 tests before additional interruption and budget cases                                                                                                                                                                          |
| `npm run test:coverage`                                                                                                                                                          | Exit 0 before and after abort fix, 416/416 in 19 files. Statements 88.13%, branches 88.15%, functions 85.95%, lines 89.52%. Coordinator lines 94.01%. Browser-only bridge and native database execution excluded from Vitest measurements |
| `npm run test:e2e -- browser-tests/historical.spec.ts -g '5,000'`                                                                                                                | Initial isolated run exit 0, 1/1, coordinator 25,184.3 ms                                                                                                                                                                                 |
| `npm run test:e2e -- browser-tests/historical.spec.ts --grep-invert '5,000'`                                                                                                     | Initial exit 1, 7/8. Cross-origin fixture did not expose Retry-After, so Chromium applied local backoff. Added Access-Control-Expose-Headers to model visible hints. Same file with `-g cooldown` passed 1/1 exit 0                       |
| `npm run test:e2e -- browser-tests/historical.spec.ts browser-tests/requests.spec.ts browser-tests/identity.spec.ts browser-tests/storage.spec.ts browser-tests/gmail.spec.ts`   | Exit 1, 37/38. Gmail 6/6, requests 2/2, identity 6/6, storage 14/14. Takeover raced browser lock cleanup. The page abort test rolled back but Vite also reported an unhandled rejection                                                   |
| `npm run test:e2e -- browser-tests/historical.spec.ts browser-tests/storage.spec.ts`                                                                                             | Affected rerun exit 0, 24/24 including 10 coordinator scenarios. Poll actual lock release. Collect synchronous add failures in async mapper alongside aborted IDB promises. No page error or unhandled rejection on repeat                |
| `VITE_GOOGLE_CLIENT_ID=browser-test-public-client npm run build`                                                                                                                 | Exit 0 before and after isolated storage fix, identical JS names. No database name, coordinator recovery marker or profile query found in built JS                                                                                        |
| `npx playwright test --config playwright.preview.config.ts browser-tests/gmail.spec.ts`                                                                                          | Exit 0, 6/6 synthetic production-preview Gmail scenarios. No reader or UI edits                                                                                                                                                           |
| `npm run format:check` and `git diff --check`                                                                                                                                    | Exit 0. New TypeScript paths checked separately for trailing whitespace                                                                                                                                                                   |

**Final synthetic Chromium sample.** Native IndexedDB and fetch through Playwright interception. One identity profile GET, zero continuity probes for fresh enrollment. 50 full list pages, 5,000 METADATA GETs, 5,050 reservations, 5,050 observed historical dispatches and responses, peak four workers. Zero FULL, RAW, retries, duplicates, pending and failures. Completed with provider exhaustion at exactly 5,000 indexed. Control and entry JSON measured 1,229,503 UTF-8 bytes, excluding database overhead. Canary scan found no fixture bearer, profile address, unknown label, snippet, body or payload markers.

Admission including profile and enrollment took 19.5 ms. From run start, first indexed commit 39 ms, list calls 341.2 ms, metadata groups 19,176.4 ms, timed repository operations 16,231.3 ms, total to final progress 35,782.7 ms. These are wall times including scheduling, validation and lock acquisition where applicable. They omit final lock release and external setup. The separate six-record takeover took 57.5 ms from run start, four replay attempts and two fresh metadata calls with no rediscovery. This includes ingestion, not a standalone estimate of recovery cost. The final run overlapped local verification. No live latency, quotas, cross-browser performance or speedup inferred.

The deterministic port tests cover 0/1/4/99/100/101/4,999/5,001 supplied messages, including the unique 5,000 cap. Native tests cover duplicate replay and one restart, delay across reload, tab closure and contention, grant rotation, clear-all, replacement, injected quota and page rollback. Browser suspension, unavailable provider headers, power loss and live account behavior remain unverified.

## Phase 4C.2 — single-attempt Gmail requests

Local branch feat/historical-sync after approved 14-path identity commit `068efbf997d93f5f39e6df6807a0b48c5cfdef09`. Clean tree verified before extraction. No dependency changes, remote jobs, real Gmail access or production storage activation.

| Command                                                                                                                                                                                                | Local evidence                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `npm test -- src/tests/gmailRepository.test.ts src/tests/gmailUi.test.tsx src/tests/gmailIdentity.test.ts`                                                                                             | Initial extraction 62/62, exit 0                                                                                                  |
| `npm test -- src/tests/gmailRequests.test.ts src/tests/gmailRepository.test.ts`                                                                                                                        | Intermediate request tests 74/74, exit 0 before final policy cases                                                                |
| `npm run typecheck` and `node_modules/.bin/tsc --ignoreConfig --noEmit --target es2022 --module esnext --moduleResolution bundler --skipLibCheck --types node --strict browser-tests/requests.spec.ts` | Exit 0                                                                                                                            |
| `npm run lint`                                                                                                                                                                                         | Initial exit 1, unused mock URL argument. Replaced with typed fetch mock, rerun exit 0                                            |
| `npm run test:coverage`                                                                                                                                                                                | Exit 0, 395/395 in 19 files. Statements 87.78%, branches 87.69%, functions 85.81%, lines 89.37%. Request module 98.44% statements |
| `npm run test:e2e -- browser-tests/requests.spec.ts`                                                                                                                                                   | First native checks 2/2, exit 0                                                                                                   |
| `npm run test:e2e -- browser-tests/requests.spec.ts browser-tests/gmail.spec.ts browser-tests/identity.spec.ts browser-tests/storage.spec.ts`                                                          | Exit 0, 28/28 in 50.4s. Two request, six Gmail, six identity and fourteen storage cases                                           |
| `VITE_GOOGLE_CLIENT_ID=browser-test-public-client npm run build`                                                                                                                                       | Exit 0. No database name, profile query or historical scope markers in production JavaScript                                      |
| `npx playwright test --config playwright.preview.config.ts browser-tests/gmail.spec.ts`                                                                                                                | Exit 0, 6/6 in 9.0s. Intercepted 1440px and 390px workspace and denial, missing scope, popup cancellation and unauthorized flows  |
| `npm run format:check` and `git diff --check`                                                                                                                                                          | Final documentation and working-tree checks                                                                                       |

The isolated 5,000-ID discovery test used 50 synthetic pages. Separately the native storage test measured 9,184 ms for 5,000 synthetic entries. No end-to-end historical import was performed. Read the [request contract](../architecture/SYNC_DESIGN.md#phase-4c2-request-contract) for retry ownership. A simulated invalid cursor reason is not evidence of the exact error Google will send on every expired token. Other browser engines, live quotas and provider behavior remain untested.

## Phase 4C.1 — isolated Gmail identity

Phase 4B approved checkpoint `3539f2ad2eae92602e4c6c5766522e294d502ac7` contains the 14 reviewed paths. Clean working tree confirmed before this phase. No manifest changes. Prior dependency exceptions remain unchanged. Only intercepted Gmail endpoints and synthetic browser databases were used.

| Command                                                                                                                                                                        | Result                                                                                                                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run typecheck`, `npm run lint`, `npm run format:check`, `git diff --check`                                                                                                | Exit 0 on final local review                                                                                                                                                                     |
| `node_modules/.bin/tsc --ignoreConfig --noEmit --target es2022 --module esnext --moduleResolution bundler --skipLibCheck --types node --strict browser-tests/identity.spec.ts` | Exit 0. Initial standalone check without --types node failed to resolve Buffer in the shared browser fixture                                                                                     |
| `npm test -- src/tests/gmailIdentity.test.ts`                                                                                                                                  | Exit 0, 25 synthetic cases                                                                                                                                                                       |
| `npm run test:coverage`                                                                                                                                                        | Exit 0, 349/349 in 18 files including existing authorization tests. Statements 87.05%, branches 86.90%, functions 85.12%, lines 88.75%. Native IDB and bridge integration execute outside Vitest |
| `npm run test:e2e -- browser-tests/identity.spec.ts`                                                                                                                           | Initial exit 1, 0/5 due to incorrect native fetch receiver. Fixed call site. Focused rerun with `-g 'explicit enrollment'` passed 1/1, exit 0                                                    |
| `npm run test:e2e -- browser-tests/identity.spec.ts browser-tests/storage.spec.ts browser-tests/gmail.spec.ts`                                                                 | Exit 0, 26/26 Chromium cases (6 identity, 14 storage, 6 existing Gmail). Synthetic 5,000-row enrollment and ingestion took 13,242 ms on this run, excluding network                              |
| `npm run build`                                                                                                                                                                | Exit 0. Production JS scan found no database name, historical scope marker or profile query                                                                                                      |

Browser checks cover explicit enrollment, empty view invalidation, sorted references, deletion, replacement, epoch change, retention expiry during admission, account rotation, caller abort, overlapping attempts and rate-limit delay. Synthetic canary checks examined storage and console. No provider integration, public deployment, broader cross-browser claim or real Gmail test. See [identity contract](../architecture/HISTORICAL_SYNC.md#phase-4c1-isolated-gmail-identity-bridge).

## Phase 4B storage

Local only, following Phase 4A documentation commit `f9d535d1af56880c41115b05fcf407a78a31eb08` on feat/historical-sync. Node 24.13.0, WSL2, synthetic data only. No storage import from the running application. Previous dependency exceptions remain unchanged. No new dependency audit or Gmail acceptance implied.

| Command                                                                                                                                                          | Evidence                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`                                                                                                                                              | Initial exit 1 on unknown entry fields, corrected record narrowing. Final exit 0                                                                                                                                                                                                                                                                                      |
| `node_modules/.bin/tsc --ignoreConfig --noEmit --target es2022 --module esnext --moduleResolution bundler --skipLibCheck --strict browser-tests/storage.spec.ts` | Exit 0. The first invocation without --ignoreConfig hit TS5112. The subsequent unknown catch value was narrowed. Browser specs are outside project tsconfig                                                                                                                                                                                                           |
| `npm run lint`                                                                                                                                                   | Exit 0                                                                                                                                                                                                                                                                                                                                                                |
| `npm test -- src/tests/mailCache.test.ts`                                                                                                                        | Exit 0, 14 codec and job tests                                                                                                                                                                                                                                                                                                                                        |
| `npm test -- src/tests/mailCacheRepository.test.ts`                                                                                                              | Initial exit 1 due to window-dependent teardown in Node environment. Reran in project jsdom with Web Crypto and transaction double, exit 0, four tests                                                                                                                                                                                                                |
| `npm run test:coverage`                                                                                                                                          | First run 320 tests passed but coverage exited 1 (73.76% statements). Added repository behavior tests without changing thresholds. Rerun 324 passed, exit 0. After adding writer recovery enumeration, final 324/324 in 17 files, exit 0. Statements 89.72%, branches 88.24%, functions 89.23%, lines 91.38%                                                          |
| `npm run test:e2e -- browser-tests/storage.spec.ts`                                                                                                              | 4/4 initially, exit 0. Expanded run 8/10, exit 1. Chromium lock release lagged page closure and a cancelled read returned aborted. Waited for actual lock release and made session abort return locked. Targeted rerun with `-g 'tab termination\|ordered deletion'` 2/2, exit 0. Expanded 13/13, then 14/14 after adding pending-ID recovery, exit 0 in 27.1 seconds |
| `npm run build`                                                                                                                                                  | Exit 0. Neither database nor durable scope marker in emitted JS                                                                                                                                                                                                                                                                                                       |
| `npm run format:check`, `git diff --check`                                                                                                                       | Final local style and whitespace gates, including separate checks for new unstaged paths                                                                                                                                                                                                                                                                              |

The 5,000-entry Chromium case measured 12,775 ms from synthetic enrollment through writer completion in the final run. It verified 5,000 indexed, zero pending or failed, 5,050 reservations, ordered retrieval, reload and isolation. Earlier development runs took 10,677, 16,264 and 12,698 ms with different code and concurrent local load. These are individual observations, excluding Gmail, UI restoration and subsequent summary validation. Reservations are simulated work, never network counts.

Chromium tested native transactions, two tabs, reload, cancellation, rollback, recovery, destructive replacement, blocked access and deletion ordering. Quota, open denial and blocked notification were fault-injected. Initial upgrade abort and version-change closure used disposable databases. No production v2 migration. Vitest reports zero for database.ts because native behavior runs in Playwright outside its coverage process. Production-preview and unrelated application browser suites were omitted for this isolated module. Firefox, WebKit, real account continuity, real quota exhaustion, provider sync and consent UI remain unverified.

## Phase 4A — design review only

Base `0e7b1e6` on `feat/historical-sync`. Reviewed session authorization, metadata projection, reader lifecycle, preferences, metrics and existing synthetic test boundaries against [the proposed contract](../architecture/HISTORICAL_SYNC.md). The first formatting pass flagged five Markdown files. Use `npm run format:check`, local link validation and `git diff --check` for documentation review. No new runtime verification is implied. Owner approved separate disconnect, deletion and revocation, up to three continuity references and explicit 30-day renewal. The [Phase 4 matrix](TEST_STRATEGY.md#phase-4-verification-matrix) is unexecuted. Prior Phase 3B results do not validate storage, multi-tab isolation or recovery.

## Local-first CI policy

The prior push and PR runs below are historical. Standard verification now runs on PRs targeting main or manual dispatch. It checks a clean npm ci installation, formatting, TypeScript, ESLint, the complete unit/component suite and a production build. Superseded runs cancel within a PR or manual ref and mode. Cached npm downloads never replace lock validation.

Use [release verification](../../CONTRIBUTING.md#release-verification) locally or select the release input after dispatch becomes available on the default branch. The same tests run once with coverage in release mode. Extended checks include intercepted Chromium in development and preview, hostile markup, external request and consent checks, lifecycle and diagnostics checks, plus explicit production and full dependency audits. Audit failures remain visible, including previously accepted advisories. Manual threat review, privacy and owner acceptance gates still apply. No workflow requests AI services, uses live Gmail or deploys.

The optional WASM lock repair in 22002c9 was verified on 26cf24d by [push](https://github.com/kauntiaakash2/inboxintelligence/actions/runs/49238726224) and [PR](https://github.com/kauntiaakash2/inboxintelligence/actions/runs/49238734388) before the trigger change. Keep those results separate from the new PR-only execution.

## Clean installation follow-up for PR #1

Reproduced with fresh directories containing only the two manifests, no node_modules, ordinary `npm ci` with scripts enabled, default hoisting, no omission or legacy peer flags and a shared temporary download cache. WSL2 Ubuntu 22.04.5 Linux x64 glibc matches the runner architecture, not its Ubuntu 26.04 image. The reference pair used a temporary node-linux-x64 binary and npm CLI. No global toolchain changes.

| Node    | npm     | a7c810b exit      | Repaired exit     |
| ------- | ------- | ----------------- | ----------------- |
| 24.13.0 | 11.6.2  | 0 (266 installed) | 0 (266 installed) |
| 24.22.3 | 11.6.2  | 0 (266 installed) | 0 (266 installed) |
| 24.13.0 | 11.19.1 | 1 (EUSAGE)        | 0 (264 installed) |
| 24.22.3 | 11.19.1 | 1 (EUSAGE)        | 0 (264 installed) |

Both failures reported missing @emnapi/core and @emnapi/runtime 1.11.3. The [dependency investigation](PHASE_3B_FINALIZATION_REPORT.md#ci-reproducibility-follow-up-after-publication) explains the two 1.11.1 bundle records. SHA-256 of package-lock.json before and after, respectively, was `3c3c98a309a881101d3c86b933f8aa71fd3ea7ce179da006f1053980af6fca0d` and `a19eba926cdcf9ed3b8fd809c512abd6c83e09c39cb50fc0abc42742028d0348`. All four installs preserved the repaired hash.

On both observed pairs, `npm ls --all` exited 0. Older npm also installed root wasi-threads and tslib as extraneous. The native GNU binding and cross-spawn 7.1.2 remained in both trees. `npm audit --omit=dev --json` exited 0 with no findings. `npm audit --json` exited 1 with nine moderate lint entries, zero high or critical, and only the two accepted minimatch advisories. A fresh audit of the unchanged checkpoint also returned nine, so the historical 13-to-nine difference cannot be attributed to this patch.

Regression on the clean 24.22.3 / 11.19.1 install used the tracked source from a7c810b and the repaired lock. Exit 0 for `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` (306/306), `npm run test:coverage` (306/306, statements 93.98%, branches 90.11%, functions 95.73%, lines 95.83%), `npm run test:e2e -- --workers=3` (52/52), `npm run build` and `git diff --check`. The prior owner-operated Gmail 22/22 result remains historical. No runtime dependency or application code changed.

A production build without a client ID succeeded but the intercepted preview suite exited 1. All 32 failures waited for Authorize Gmail and 17 passed. Unlike the development server, a static preview needs its synthetic client ID at build time. In a clean checkout without .env.local, use these commands for mocked preview verification.

```bash
VITE_GOOGLE_CLIENT_ID=browser-test-public-client npm run build
npx playwright test --config playwright.preview.config.ts --workers=3
```

Both commands exited 0 on rerun. All 49 production-preview scenarios passed with the dummy build value and intercepted Google services.

## Phase 3B release audit — 2026-12-14

The owner reported 22/22 passes for one real Coursera message. Synthetic final verification passed 306 tests, 52 development and 49 production-preview Chromium scenarios. Statement coverage was 93.98%. Production audit found zero advisories. The full audit exited 1 with 13 moderate development entries from two minimatch advisories. The [release ledger](PHASE_3B_FINALIZATION_REPORT.md#verification-ledger) records the scope, commands, interrupted browser context, lockfile retry, results and residual risks. The owner approved the local checkpoint only and accepted both minimatch risks under the documented lint-only assumptions. The full audit remains failed. The single-message result does not extend to unsupported MIME, image or stylesheet formats. No publication, merge or deployment is authorized.

## 2026-12-14 — reader palette and landing alignment

Synthetic fixtures only. The first palette test exposed an isolated document following the OS scheme. After passing the active root scheme explicitly, the Chromium checks exercised dark, light and dark again at 320, 390, 768 and 1440 CSS pixels. They sampled text, heading and link contrast on a white sender table, checked right alignment and overflow, and verified click-only navigation and image consent. Light mode was simulated through the document root. Public checks covered shared gutters and interactive preview rows. This evidence does not establish full accessibility, cross-browser compatibility or real-mail acceptance.

- `npm run typecheck`, `npm run lint` and `npm run build` passed with exit 0.
- `npm run test:coverage` passed independently with exit 0, 304 tests in 15 files, 93.45% statements, 89.91% branches, 94.96% functions and 95.23% lines. One reader UI test timed out during the earlier concurrent run. No timeout was increased.
- `npm run test:e2e -- --workers=3` passed 52 development tests with exit 0 after an earlier run ended with exit 143.
- `npx playwright test --config playwright.preview.config.ts --workers=3` passed 49 production preview tests with exit 0.

## 2026-12-13 — isolated Formatted email view

The owner-facing development origin `http://127.0.0.1:5173/` returned HTTP 200 after the final build. Its served `ReaderBody.tsx` module contained the latest image-only empty-state string (`No text was extracted`). This checks the local server's source response, not a previously open browser tab; owner acceptance still requires a hard reload.

A later complete development run exited 1 with 49/50 passing when the existing 390px onboarding case timed out waiting for its save button. The isolated case passed immediately (exit 0, 1/1). An uninterrupted complete rerun then passed 50/50 (exit 0). The timeout's exact cause was not established; it did not reproduce in the isolated or final complete run.

Status: **PASS — synthetic and intercepted-browser verification; owner real-message acceptance pending.** Source inspection showed that Readable flattened HTML and Original displayed decoded source, so neither could preserve sender layout, clickable links or images. A bounded parse5 allowlist serializer now emits sanitized HTML for an opaque sandboxed iframe. Links require explicit clicks and open a new tab; remote HTTPS images are blocked until per-message consent. Readable and Original remain. A material-fact/term-overlap gate prevents a mismatched HTML alternative from becoming the default over clean plain text. This does not prove the original owner-reported Coursera message is fixed or that output exactly matches Gmail.

Commands and observed results: `npm run typecheck` exit 0; `npm run lint` exit 0; `npm run format:check` exit 0; `npm run test:coverage` exit 0 with 304 tests in 15 files and 93.67% statements / 90.57% branches; `npm run build` exit 0 (App chunk 239.89 kB raw / 69.90 kB gzip); `npm run test:e2e -- --config playwright.config.ts` exit 0 with 50/50 Chromium scenarios; `npx playwright test --config playwright.preview.config.ts` exit 0 with 47/47 Chromium scenarios; `git diff --check HEAD` exit 0. The first full development Chromium run exited 1 (46 passed, 4 failed) because an image-only HTML sibling displaced valid plain text; a visible-text gate fixed it. An isolated rerun passed those 4 tests, followed by a 50/50 full pass. No failure is hidden by the final result. Screenshots under ignored `output/playwright/formatted-390.png`, `formatted-1440.png` and `formatted-images-*.png` contain only synthetic data.

Security browser evidence: computed table-cell alignment persisted; no remote image request occurred before consent; one synthetic image request followed consent; a validated link opened only after click in a separate tab; `javascript:` anchor did not become an active link; script did not execute; no Gmail write request occurred; closing removed the iframe. The frame has an opaque origin, no script permission and a restrictive CSP. These tests do not establish full WCAG conformance, cross-browser compatibility, sanitizer perfection or real-mail fidelity. CID/attachment images, class-based CSS, unsupported MIME/charsets and Gmail image-proxy behavior remain gaps.

## 2026-12-08 — owner retest investigation and diagnostic fallback

The owner retested the original Coursera message after the previous synthetic repair and reported 4 pass, 11 fail and 1 not applicable. Seven content complaints remain: CSS, invisible padding, tracking URLs, structure, price, deadline and unsubscribe. The actual MIME/selection boundary is unknown because no structural JSON has been collected. Original visual-layout expectations, unavailable destination inspection, uncertain clipboard operation and retained operating-system clipboard text are not independently confirmed data-integrity or security defects.

The local `127.0.0.1:5173` server returned HTTP 200 and served the latest reader modules; after this change its served module contained the `phase3b-diagnostic-v2` marker and manual-copy field. The repository has no service-worker registration. The owner's previously open tab could still have run an older module; that remains unverified until the visible marker is checked after a hard reload.

Focused synthetic evidence confirms the former all-three contamination branch could replace plain text with unrelated/incomplete HTML. New cases cover omitted/altered price, date/deadline, numeric condition, legal text and unsubscribe, plus a valid equivalent alternative. The diagnostic now provides a selectable read-only strict JSON field for blocked/unavailable Clipboard API paths. Browser tests check the field, version marker, Original exact equality after diagnostic refetch, inert plain-text URLs, record cleanup and expected clipboard persistence. None of these tests establish the real message's MIME structure or a successful owner retest.

| Command                                                     | Result                                                                                                                   |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `npm run typecheck`                                         | PASS, exit 0                                                                                                             |
| `npm run lint`                                              | PASS, exit 0                                                                                                             |
| `npm run format:check`                                      | PASS, exit 0; final documentation check passed                                                                           |
| `npm run test:coverage`                                     | PASS, exit 0: 296 tests/14 files; 94.07% statements, 91.07% branches, 95.85% functions, 95.55% lines in configured scope |
| `npx playwright test browser-tests/readability.spec.ts`     | PASS, exit 0: 10 focused development Chromium scenarios                                                                  |
| `npm run test:e2e`                                          | PASS on second complete run, exit 0: 48/48; first complete attempt exited 1 after screenshot timeout                     |
| `npm run build`                                             | PASS, exit 0: App 233.08 kB raw / 67.61 kB gzip                                                                          |
| `npx playwright test --config=playwright.preview.config.ts` | PASS, exit 0: 45 intercepted production-preview Chromium scenarios                                                       |
| `git diff --check HEAD`                                     | PASS, exit 0; final documentation check passed                                                                           |

This is a correctness and diagnostic-access pass; the original real-message acceptance remains **FAIL / diagnostic evidence pending**. See [finalization investigation](PHASE_3B_FINALIZATION_REPORT.md) for classification of the owner's observations.

The first final-code `npm run test:e2e` attempt exited 1: **47 passed, 1 failed**. The sole failure was a 30-second `page.screenshot` timeout in the pre-existing synthetic 1440px Gmail scenario, after the message-detail assertion had passed and fonts had loaded. `npx playwright test browser-tests/gmail.spec.ts --grep 1440px` then exited 0 (1 passed, 5.0s total). A second complete development run then passed 48/48 (exit 0). The capture timeout is not evidence of a reader-content regression; it remains recorded rather than hidden.

## 2026-12-08 — responsive diagnostic and synthetic readability remediation

Owner-authorized independent real-message acceptance **failed before this change**: the original Coursera message still showed CSS, invisible padding and long URLs in Readable. The exact MIME/selection boundary remains unmeasured. The independent metadata sync loaded 100/100 selected messages, 0 failures, in 24,091 ms excluding consent, with 101 attempts (1 list, 100 metadata) and 0 retries; Spam/Trash excluded and more mail exists beyond the sample. These are owner-provided observations. A real-message screenshot captured outside this session was not retrieved or used.

The old three-signal rule had a verified synthetic false negative for unrecognized tracking-query keys; a plain-only presentation-residue fixture also failed. Both were reproduced with failing tests before remediation. The new strong-residue/HTML-overlap and conservative plain-cleanup paths pass synthetic tests; real-mail acceptance remains pending. The diagnostic panel moved inside the active reader and browser tests reach it at 320, 390, 768, 1024 and 1440px.

| Command                                                     | Status and result                                                                                                        |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `npm run typecheck`                                         | PASS, exit 0                                                                                                             |
| `npm run lint`                                              | PASS, exit 0                                                                                                             |
| `npm run format:check`                                      | PASS, exit 0 after documentation formatting                                                                              |
| `npm run test:coverage`                                     | PASS, exit 0: 286 tests/14 files; 93.92% statements, 90.99% branches, 95.78% functions, 95.51% lines in configured scope |
| `npm run build`                                             | PASS, exit 0 after documentation; App 230.48 kB raw/66.75 kB gzip                                                        |
| `npm run test:e2e`                                          | PASS, exit 0: 47 development Chromium scenarios                                                                          |
| `npx playwright test --config=playwright.preview.config.ts` | PASS, exit 0: 44 production-preview Chromium scenarios                                                                   |
| `git diff --check HEAD`                                     | PASS, exit 0 after documentation updates                                                                                 |

Production preview has no structural enable/copy control and a synthetic clipboard sentinel stays unchanged. Source inspection confirms production does not pass the report callback through the hook/repository/parser; the helper code is partly bundled but inactive. Existing read-only, no-content-persistence, cancellation and inert-rendering tests pass. Real Coursera acceptance is **OWNER ACCEPTANCE PENDING**, so Phase 3B is not a finalized checkpoint. The [finalization report](PHASE_3B_FINALIZATION_REPORT.md) documents the owner steps and limitations.

## 2026-12-07 — Phase 3B finalization diagnostics (synthetic only)

Writable preflight passed on `feat/gmail-message-reader` at `acb16fb`; cumulative reader/readability work remained uncommitted. Before edits, typecheck, ESLint, formatting, 269 tests/14 files with coverage, build, 41 development Chromium and 38 production-preview Chromium scenarios all exited 0. The owner had separately reported that the real Coursera message still failed readability; no real mail was accessed in this run.

After development-only structural diagnostics and signal-combination regressions: `npm run typecheck` exit 0; `npm run lint` exit 0; `npm run format:check` exit 0; `npm run test:coverage` exit 0 with **279 tests/14 files**, 94.71% statements, 92.61% branches, 96.87% functions and 96.20% lines in the configured scope; `npm run build` exit 0; `npm run test:e2e` exit 0 with **42 development Chromium scenarios**; `npx playwright test --config=playwright.preview.config.ts` exit 0 with **39 production-preview Chromium scenarios**; `git diff --check HEAD` exit 0. A targeted readability browser run first failed because the test closed the reader before inspecting a correctly cleared diagnostic record; the corrected split-pane case passed 4/4 before the complete suites. No failure is hidden in the final pass counts.

The final production App chunk is 227.66 kB raw / 66.08 kB gzip versus 226.04 / 65.53 kB at baseline. This comparison includes the current changes and is not a performance outcome. `rg` found no development diagnostic label in `dist/assets`. Chromium browser suites cover 320/390/768/1024/1440px across representative views, existing reduced-motion/contrast/keyboard/zoom scenarios, source switching, OAuth mocks and reader races; formal screen-reader and Firefox/WebKit checks remain unexecuted. Project browser cache contains Chromium, not Firefox/WebKit.

Fresh `npm audit --json` exited 1: **14 development-tree advisories (11 critical, 3 moderate)**, centered on ESLint and transitive `minimatch`; `npm audit --omit=dev --json` exited 0 with **zero production dependency advisories**. The findings were not introduced by this finalization pass; no major upgrade or force-fix was attempted. Reachability from shipped browser code is unconfirmed and the affected packages are development tools. Review compatible fixes separately before broader CI/release use. Offline audit had reported zero from stale cache and is not used as the current result.

Synthetic intercepted FULL measurements refreshed by the development browser suite: 1440px two attempts/two successes/zero retries/failures/cancellations, 124 ms total and 63 ms last; 390px two/two/zero, 120 ms total and 61 ms last. Each fixture intentionally delays the response; values are browser-observed, not Gmail latency or optimization evidence. No separate parser/extractor timing is instrumented. Owner-operated original-message acceptance is **PENDING**. See [finalization report](PHASE_3B_FINALIZATION_REPORT.md).

Current: Phase 2 release checks refreshed on 2026-11-03. The owner supplied aggregate live timing/request measurements; the latest report confirms 100/100 metadata records and zero failures; account lifecycle confirmations remain tracked separately in LIVE_MEASUREMENTS.md. Historical mocked verification is retained below. Historical Phase 1 evidence is retained below.

## Phase 1 verification — 2026-10-31

## Actual results

| Command / check                                          | Result and evidence                                                                                                                                                                                                                                                                                                         |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Environment inspection                                   | Ubuntu 22.04.5 LTS / WSL2 kernel 6.6.87.2; Node 24.13.0; npm 11.6.2; Git 2.34.1; Codex 0.166.0; empty initial directory. See ENVIRONMENT.md.                                                                                                                                                                                |
| npm install (application/test tools)                     | Completed locally with lockfile; no global or system packages. Initial audit reported 12 moderate development-tool findings.                                                                                                                                                                                                |
| npm run typecheck                                        | Passed (exit 0); strict TypeScript and Vite client CSS declarations.                                                                                                                                                                                                                                                        |
| npm run lint                                             | Passed (exit 0); no errors/warnings after fixes. Downloaded browser cache and generated output excluded as third-party artifacts.                                                                                                                                                                                           |
| npm run test:coverage                                    | Passed (exit 0): 2 files, **36 tests**. Latest run 3.51 seconds; this is local test duration, not product performance.                                                                                                                                                                                                      |
| Scoped V8 coverage                                       | **100% statements/branches/functions/lines** across eight selected pure feature/service/repository/date-format modules and reusable StatusPanel. Counts 83 statements, 69 branches, 32 functions, 76 lines. App.tsx and message presentation are outside this coverage scope; browser tests cover important rendered flows. |
| npm run build                                            | Passed (exit 0): Vite production assets generated. Latest recorded sizes: HTML 0.62 kB, CSS 26.19 kB (gzip 6.76), JS 255.06 kB (gzip 79.84). Sizes are local build output, not transfer-cost or speed claims.                                                                                                               |
| npm run dev -- --host 127.0.0.1 --port 4101 --strictPort | Started successfully; Vite ready in 274 ms at http://127.0.0.1:4101/. Startup time is this local run only.                                                                                                                                                                                                                  |
| Project-local Playwright Chromium install                | Required revision 1248 downloaded into ignored .cache/ms-playwright after existing cached revisions proved incompatible. No sudo or system dependency installation.                                                                                                                                                         |
| npm run test:e2e                                         | Passed (exit 0): **3 Chromium scenarios**, 7.8 seconds on the recorded run. Desktop 1440×1000, mobile 390×844, loading/error/retry.                                                                                                                                                                                         |
| npm audit --omit=dev --json                              | Passed (exit 0), **0 known production dependency vulnerabilities** at execution. A clean audit is not proof of security.                                                                                                                                                                                                    |
| npm audit --json                                         | Exit 1: **12 moderate development-tool findings**, propagated from minimatch glob amplification advisory GHSA-g3hv-75wg-m249. No high/critical reported. No force downgrade or incompatible major override.                                                                                                                 |
| Frontend evidence checker                                | Passed: local report complete and referenced screenshots exist. This validates record completeness, not visual quality. Screenshots were separately inspected.                                                                                                                                                              |

Final formatting, document-link/required-file checks and local Git checkpoint evidence are recorded below. GitHub Actions configuration is created, **not executed remotely**. No push, deployment, cloud resource or actual Gmail request occurred.

## Browser assertions and inspected artifacts

The desktop flow verified trimmed/case-insensitive search with combined category/priority, six interview matches, zero conflicting Orders results, reset to 96, rule and confidence explanation, Enter activation, native modal state, close-button focus, Escape and restored trigger focus. Native modal focus can cycle through browser chrome; it must not activate page controls behind the modal. No unexpected external requests or page errors were observed in this flow. HTML-like search input produced no image elements; this is a narrow smoke assertion, not a comprehensive XSS proof.

The mobile flow navigated all four views with explicit accessible names, checked document width at 390px, opened/closed detail and refreshed under reduced-motion preference. No horizontal page overflow was observed. The delayed failing repository scenario captured loading and a sanitized error, withheld its private error text and verified retry through loading. Component tests additionally cover an empty source and safe failure handling.

Locally retained artifacts under ignored output/playwright/:

- desktop-overview.png and mobile-overview.png: inspected source disclosure, layout hierarchy, category counts and priority panels.
- message-detail.png: inspected body text, evidence, rule ID, priority and confidence caveat.
- desktop-analytics.png: inspected categories, tied sender ranking and uniform daily fixture chart.
- desktop-settings.png, mobile-inbox.png, mobile-analytics.png, mobile-settings.png: captured navigation/layout evidence.
- empty-state.png, loading-state.png, error-state.png: captured real rendered state feedback.
- design-evidence.json: local design/state contract and observations, checked by the installed skill's checker.

## Failures encountered and resolved

Initial type check lacked vite/client side-effect CSS import types; added vite-env.d.ts. Initial lint rejected mutable chart accumulation; changed to immutable count-derived segments. The first dev command used unsupported --hostname; corrected to --host. Playwright initially lacked its exact Chromium revision; approved project-local download fixed it. Real browser tests exposed missing accessible names on mobile and ambiguous exact filter labels; explicit names fixed both. One browser assertion incorrectly treated focus cycling through browser chrome as page focus leakage; it now tests native :modal state, background inertness and focus restoration. Downloaded browser JavaScript initially entered ESLint traversal; cache/output exclusions corrected the scope. All affected checks were rerun.

## Acceptance and limitations

AC1–AC14 passed in the described local scope. Documentation/content/link scan and Git checkpoint evidence for AC12/AC14 are recorded below. Responsive smoke evidence covers two viewports and Chromium only. No Safari/Firefox, screen-reader certification, formal WCAG audit, cloud CI execution, Gmail authentication, real API behavior, IndexedDB, real classification accuracy or production efficiency were tested or claimed. The synthetic classifier remains a simple ordered rule prototype. Development-only dependency risk remains open and documented in the security design.

## Final repository checks and checkpoint

- `npm run format:check`: passed; all matched files use the configured style.
- Required-file validation: 36 requested root/document/config files present and nonempty; intentional LICENSE omission confirmed.
- Markdown link validation: local links across all 37 Markdown documents resolve.
- Limited credential-pattern scan: no Google API key, access-token or private-key literals detected in checked source/config/docs; this is not comprehensive secret detection.
- `git diff --cached --check`: passed before checkpoint; 70 reviewed project files staged, with generated dependencies/build/browser/cache/coverage excluded.
- Git initialized on scoped branch `feat/bootstrap`; existing configured identity preserved. Repository-local settings: core.autocrlf=input, pull.ff=only, fetch.prune=true.
- Implementation checkpoint: **09b70c4**, `feat: bootstrap privacy-conscious inbox intelligence dashboard`. Commit succeeded; working tree was clean immediately afterward. This final evidence update is recorded in a follow-up documentation commit.
- Tracked-artifact inspection found no .env secrets, local token JSON, node_modules, dist, coverage, browser binary or output paths. No remote is configured; no push or deployment occurred.
- CI uses current official checkout/setup-node v7 examples with contents:read and credential persistence disabled. The workflow has not been executed on GitHub.

The Phase 1 foundation is ready for the separately authorized Gmail integration milestone. Remaining development dependency advisories and the scope of accessibility/browser testing remain explicit limits.

## Phase 2 — 2026-11-02: executed mocked verification

Starting branch: feat/gmail-oauth, clean working tree. Existing source and product/architecture/OAuth/security/Phase 1 records were inspected before changes. Official GIS token-model/JavaScript/error documentation and Gmail list/get guides were consulted. Google's current list guide explicitly states newest-first order; adapter also sorts hydrated metadata by internalDate. No account settings were modified.

| Check                                   | Actual result                                                                                                                                                                                                                                                                                        |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| npm run format and npm run format:check | Passed; final source/config/docs formatted.                                                                                                                                                                                                                                                          |
| npm run typecheck                       | Passed, exit 0.                                                                                                                                                                                                                                                                                      |
| npm run lint                            | Passed, exit 0.                                                                                                                                                                                                                                                                                      |
| npm run test:coverage                   | Passed: **93 tests in 5 files**, including the original 36 behavior tests (the obsolete disabled-placeholder assertion was updated for the working connection control).                                                                                                                              |
| Scoped V8 coverage                      | **97.53% statements, 94.82% branches, 100% functions, 98.19% lines**. Includes domain validation, pure feature logic, repositories/services, useMailbox and reusable StatusPanel; most App/message/settings JSX is excluded and covered by interaction/browser checks instead. Thresholds unchanged. |
| npm run build                           | Passed: Vite production build; JS 269.39 kB (gzip 84.60), CSS 26.86 kB (gzip 6.89), HTML 0.62 kB on the recorded run. This is bundle size, not a product speed/savings result.                                                                                                                       |
| npm run test:e2e                        | Passed: **9 Chromium scenarios**, recorded final run 15.1s. Local Vite started on port 4101 through Playwright.                                                                                                                                                                                      |
| git diff --check                        | Passed; no whitespace errors.                                                                                                                                                                                                                                                                        |
| Local configuration protection          | git check-ignore confirms .env.local ignored; git ls-files .env.local returned no tracked file. Its contents were not displayed, inspected, changed or staged; Vite loads the local public configuration as intended.                                                                                |
| Production source scan                  | No localStorage/sessionStorage/IndexedDB calls, console logging, dangerouslySetInnerHTML, client secret, gapi or Gmail write-scope references in production src. This is a limited static review, not an exhaustive security proof.                                                                  |

### Tested behavior and network isolation

Fake SDK cases: success, denied consent, popup cancellation, missing required scope, invalid/expired grant, SDK scope-check exception, duplicate/stale callbacks, canceled script preparation, expiry timer plus clock check, missing configuration, script network/timeout errors, revoke success/failure/deadline and reconnect blocked during pending revoke. Tests assert status snapshots contain no token and persistent storage remains empty.

Fake API cases: unique newest-100 cap, pagination/deduplication/repeated-token protection, METADATA/header-only fixed-origin GETs without request bodies, no credentials/cache/redirects, 401/403/429/5xx, Retry-After, network/malformed JSON, malformed metadata, missing optional fields, empty mailbox, per-record partial failure, cancellation and source-aware instrumentation. No full-body or attachment retrieval code was added.

Component/browser cases: original mock search/filter/explanation behavior, Connect→Authorize, source disclosure, partial coverage, empty/partial sample, disconnect and revoked-token mock fallback, ignored late discovery and no silent reconnect after reload. Browser Gmail fixtures intercept **all HTTPS requests**: fulfill only synthetic GIS/Gmail data and block anything else. Browser tests do not reach a real mailbox or perform actual revocation. No real Google credential is used by test fixtures; Playwright's launched server supplies a test public client ID.

### Rendered evidence

Inspected synthetic-interception screenshots at 1440×1000 and 390×844: output/playwright/phase2-live-1440.png, phase2-live-390.png, phase2-detail-1440.png. They show clear live-source/sample labels, 2 loaded of 3 selected with one deliberately malformed record, excluded Spam/Trash, metadata-only detail and no horizontal overflow. phase2-detail-390.png also captured. These are **fake metadata**, not evidence of a live account connection. Existing Phase 1 screenshots were regenerated by the passing suite. No formal WCAG/screen-reader or non-Chromium certification is claimed.

### Acceptance and remaining evidence

Implemented/mock-verified: explicit read-only GIS flow, no silent reconnect, memory-only authorization, up-to-100 metadata retrieval, source/partial/progress/error controls, mock mode, cancellation/disconnect, safe errors, no mailbox writes, and required local checks. Real OAuth client origin/consent/test-user configuration, actual Google grant/revocation and real newest-message display are **not verified**. The bounded manual test in PHASE2_MANUAL_TEST.md is ready for owner approval; it must not capture tokens, senders, subjects, IDs, screenshots or traces from real mail.

No dependency was added and package-lock.json is unchanged. Previous Phase 1 development-tool advisories remain historical known risk; no new audit outcome is fabricated. No deployment, push, paid resource, Google Cloud setting change, real mailbox read, or real product accuracy/savings metric occurred. Changes remain on feat/gmail-oauth for review; no new commit was created during this milestone. Full file inventory: PHASE2_CHANGE_REPORT.md.

### Final repository review

Local Markdown links resolved across 41 documents. PHASE2_CHANGE_REPORT.md covers all 51 added/modified files. A limited scan of changed source/config/docs found no Google API-key/access-token/private-key literals; synthetic grants in tests are deliberate fixtures. The ignored local environment file and generated bundle were excluded from that scan. Final format checking and git diff --check passed. No real account was contacted. The review server was then started in default mock mode at http://127.0.0.1:4101/ (Vite ready in 224 ms on this run); Google authorization remains user-triggered.

## 2026-11-03 — Aggregate live-test and release review

### Observed versus reported evidence

The assistant browser connector was unavailable. The owner confirmed the registered origin as http://127.0.0.1:5173. A local HTTP check independently confirmed the Vite application responds there and serves the same public client ID as local configuration, without displaying the ID or file contents. Google Console configuration was not independently inspected or changed.

The owner then reported **17,609 ms (17.609 seconds)**, **101 client API fetch attempts**, **1 list attempt**, **100 metadata attempts**, **0 retries** from the live diagnostics panel. These are owner-reported actual-account measurements, not fixture/test timings or theoretical arithmetic. The owner subsequently supplied a separate report: **100 selected, 100 loaded, zero failed**, more messages beyond the sample, **17,061 ms**, **101 / 1 / 100 API/list/metadata attempts**, **zero retries**. The earlier 17,609-ms report remains separate; its coverage was not supplied. The owner then confirmed that Disconnect reported Google revocation confirmed and restored the 96-message mock dashboard. The owner later explicitly confirmed reconnection succeeded, followed by a generic locally disconnected/mock status rather than a final remote revocation confirmation. The owner then checked Google Account connections and reported this app was not listed. This supplies owner-reported account-side grant-absence evidence; final SDK callback confirmation remains unobserved and no SDK/provider cause is inferred. Live retained React state was not independently inspected; the retained-result count is verified as zero by automated state-level checks. Detailed acceptance status and definitions: LIVE_MEASUREMENTS.md and PHASE2_MANUAL_TEST.md.

### Executed local checks

- npm run typecheck: passed.
- npm run lint: passed.
- npm run test:coverage: **94 tests in 5 files passed**. Scoped coverage: **97.59% statements, 94.49% branches, 100% functions, 98.23% lines**; excludes most application JSX rendering as previously documented.
- npm run test:e2e: **9 intercepted Chromium scenarios passed**, including desktop/mobile aggregate diagnostics, denial, missing scope, canceled consent, 401 fallback, disconnect state count zero and no silent reconnect. The reported suite duration (15.5s on this run) is a test-run statistic, not live sync performance.
- npm run build: passed; JS 271.37 kB (gzip 85.13), CSS 27.15 kB (gzip 6.97), HTML 0.62 kB on the recorded run.
- npm run format:check and git diff --check: passed.
- npm audit --json: refreshed, exit 1; **12 moderate development-tool findings** rooted in minimatch GHSA-g3hv-75wg-m249; no high/critical findings. No forced downgrade/major override applied.
- npm audit --omit=dev --json: refreshed, exit 0; **0 known runtime dependency vulnerabilities**. Audit is not proof of security.

The new regression case verifies a failed metadata record is recovered on explicit refresh, with the displayed selection moving from one success/one failure to two successes/no failures. API retry tests count actual fetch attempts and verify no request counter increments for unusable authorization. Post-disconnect tests inspect the aggregate count derived from retained mailbox-result state, not just hidden rows. Real denied consent/expiry/failure injection was not forced against the owner's mailbox; those remain isolated mocked tests.

### Privacy and Git review

Candidate tracked/untracked non-ignored files were scanned locally for Google access-token/API-key/client-secret, private-key and GitHub-token patterns, non-fixture email-address patterns and exact local-configuration value matches. No findings; scanned content/values were not printed. Historical review scanned **72 file blobs** with no credential/configuration matches. All 89 candidate files at that scan excluded .env.local, generated bundles, dependencies, browser artifacts/cache and coverage. Later staged checks repeat the review before committing. This is a limited pattern/content review, not a proof that all possible personal information is absent. Standard configured Git author metadata is intentionally preserved.

Production source has no content console logger, browser storage calls or raw HTML insertion. The only Gmail scope requested is gmail.readonly with prior-scope inclusion disabled and granted-scope validation. The fixed-origin transport invokes only GET on list/METADATA endpoints; no body/attachment or mailbox-write path exists. SDK grant revocation is a separate authorization action. Browser/Google logs cannot be independently audited through the unavailable connector; no real network dumps, screenshots or traces were captured by the assistant.

### Remaining gates

Live coverage, first disconnect/revocation and explicit reconnect were owner-confirmed. Final local disconnected state was reported; the owner subsequently reported the app absent from Google Account connections. Only received observations are recorded as completed. Local verified implementation may be checkpointed with these remaining manual acceptance items explicitly open; no full-release/live-lifecycle completion is claimed in advance. No deployment, push, paid resource or Google Cloud/credential change is authorized or performed.

### Local Phase 2 checkpoint evidence

This verification record accompanies the requested Phase 2 implementation checkpoint on feat/gmail-oauth. All 53 changed files were individually inventoried and staged only after branch/link/artifact checks. The exact commit is identified by Git history (`feat(gmail): add read-only OAuth, metadata integration and diagnostics`); the resulting hash is reported in the delivery response. No push or deployment is performed.

Final live result provenance: owner-reported 100/100 load with zero failures, latest 17,061 ms, 101 client fetch attempts (one list plus 100 metadata), zero retries. Earlier 17,609-ms run remains separate. First disconnect explicitly confirmed Google revocation; reconnection succeeded; final local disconnect was reported. Final in-app SDK revocation confirmation was not observed, and the owner confirmed this app was not listed in Google Account connections. No claim of an independent account inspection or a diagnosed provider failure is made.

## 2026-11-03 — Phase 3A optional declared onboarding

### Baseline and boundary

Initial inspection confirmed **feat/personalized-onboarding**, clean working tree and **4a06d27**. Read AGENTS, PRD/roadmap, design/UX, security/privacy, architecture, existing verification and actual React/mailbox state. React, MDN Web Storage and WAI form references are linked in ADR 0005 and PHASE3A_CONCEPTS.md. Existing source/configuration was preserved; no package, lockfile, Vite/OAuth configuration or credential file changed. This milestone uses only synthetic mail and intercepted Google services. Phase 2 owner-reported live measurements above are historical and are not Phase 3A test outcomes.

### Executed implementation checks

| Command               | Actual result                                                                                                                      |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| npm run typecheck     | Passed                                                                                                                             |
| npm run lint          | Passed                                                                                                                             |
| npm run test:coverage | **144 tests in 7 files passed**; final recorded run 5.68s                                                                          |
| Scoped V8 coverage    | **98.03% statements (450/459), 95.27% branches (363/381), 100% functions (114/114), 98.55% lines (409/415)**; thresholds unchanged |
| npm run test:e2e      | **15 Chromium scenarios passed**, final recorded run 22.2s; local fixture server on 4101                                           |
| npm run build         | Passed; 2073 modules; JS **283.89 kB** (gzip **88.59**), CSS **30.24 kB** (gzip **7.62**), HTML **0.62 kB** on the recorded run    |

Coverage includes pure domain/feature/repository/service/hook .ts files and reusable common components; most App/form/settings JSX is excluded from the percentage and covered through component/browser interactions. Test durations and bundle sizes describe this environment/run, not user performance, live Gmail sync time, classification accuracy or onboarding conversion. Existing 94 Phase 2 tests remain in the passing 144-test suite; nine original Chromium scenarios remain in the 15-scenario suite.

### Behavior and rendered evidence

Unit/component checks cover every role/goal mapping, goal-over-role precedence, canonical order/deduplication, category-subset validation, optional/blank/all-off choices, supported/unsupported schemas, malformed JSON, extra sensitive fields, immutable complete message sets, safe storage reads/writes/deletes, scoped reset and unchanged declarations preserving draft toggles. Applied preferences and unsaved draft are separate; skipping an edit retains previous saved values.

Chromium checks exercise first run, native radio arrow keys, checkbox Space, Tab/Enter, heading focus after step changes, review/save/reload, returning-user summary, skipped setup, all categories remaining accessible, invalid/blocked storage, unrelated-key preservation and unchanged mocked Gmail request/live-state counts through save/reset. Synthetic Gmail disconnect still clears retained live results. The extracted Google helper intercepts all HTTPS, fulfills synthetic SDK/API responses and blocks anything else. No automatic real OAuth, mailbox read, revoke or credential operation occurred.

Inspected local screenshots **output/playwright/phase3a-review-1440.png** and **phase3a-review-390.png**. The inline review uses existing tokens, clear optional/presentation-only copy, native toggles and responsive columns; all dashboard/Gmail controls remain present. Browser tests assert no horizontal overflow at these viewports and reduced-motion mode. Artifacts are ignored and contain only synthetic data. No screen-reader, non-Chromium, zoom or formal WCAG certification is claimed.

### Security, limits and review status

The sole new persistent application surface is the strict five-field preference allowlist. Tokens, email, Gmail identifiers and diagnostics remain memory-only. Preferences cannot change OAuth scopes, classifier output, labels, retrieval depth or indexing coverage. Defaults/skipped/all-off retain original order; active focus only orders existing priority bands/category/date. Same-origin XSS, shared-device/profile backup access, synchronous storage and browser eviction remain risks. No cross-tab updates, cross-device portability, encrypted settings, custom categories, inferred profiles or onboarding telemetry exists.

No new dependency/audit was run; Phase 2's recorded development-tool findings remain unresolved and are not presented as a fresh security result. Production Gmail/auth/mailbox/classifier implementations remain unchanged. No new commit, push, deployment, Google Cloud change, host installation, paid resource or real-account test was performed. **Owner code review is required before any commit**, per the Phase 3A instruction. Full changed-file inventory and proposed 3B scope: PHASE3A_CHANGE_REPORT.md.

### Final Phase 3A repository checks

- npm run format:check: passed; all matched files follow Prettier style.
- git diff --check: passed.
- Relative Markdown links: **45 documents checked, zero broken targets**.
- All **39 added/modified non-ignored files** are inventoried in PHASE3A_CHANGE_REPORT.md. A limited scan of those file contents for Google access-token/API-key/client-secret, private-key and GitHub-token literal patterns found zero matches. No environment files, build artifacts or dependencies were read by this scan. Pattern matching is not an exhaustive personal-information/security audit.
- git check-ignore confirms .env.local and synthetic browser screenshots remain ignored. No local credential/environment file was displayed, edited or staged. Production source scan found browser storage access only in PreferenceStore; no console logger, sessionStorage/IndexedDB call or raw HTML insertion was found.
- git diff confirms Gmail services/adapter, useMailbox, classifier, package/lockfile, Vite configuration and .env.example are unchanged. Scoped coverage includes the new preference store/hook/pure selectors. HEAD remains 4a06d27 on feat/personalized-onboarding; no staging, identity change or commit was performed.

## 2026-11-03 — Unified public landing and dark design milestone

### Baseline, scope and preservation

Inspected a clean **feat/clario-design** branch at **5ad1b62**, the owner-checkpointed Phase 3A baseline. This differs from the prompt's expected onboarding branch; the existing scoped branch was preserved. Read agent/product/design/security/architecture/quality instructions and actual components/styles/tests. Reference listing, public preview and linked current license terms were consulted; CLARIO_ADAPTATION.md records independent provenance. No proprietary source/assets, new dependencies, credential/Cloud changes, real mailbox test, commit, push or deployment occurred.

The public page is /; workspace paths are /app, /app/inbox, /app/analytics and /app/settings. Entry lazy-loads the existing App for fixed known paths and provides unknown-route recovery. History API view changes preserve the mounted app; normal public/app links navigate documents. Fresh loads reset session auth/mail, but browser back/forward cache may restore earlier memory; navigation is not deletion/revocation. Google consent remains governed by existing explicit controls.

Gmail services/adapters, useMailbox, classifier, domain preferences, onboarding components, preference hook/store/format/migration and personalization algorithms have **no source diff**. App changes are limited to view navigation, chart-token references, a public link and skip-link/main focus semantics. Existing browser suites now start at /app; Inbox reload assertions verify the retained path, mock data, zero retained live results and no silent reconnection. A preexisting browser helper Page annotation now imports its type explicitly.

### Executed verification

| Command                                                   | Actual result                                                                                                       |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| npm run typecheck                                         | Passed                                                                                                              |
| npm run lint                                              | Passed                                                                                                              |
| npm run test:coverage                                     | **155 tests in 8 files passed**; final complete run 12.65s                                                          |
| Scoped V8 coverage                                        | **98.03% statements, 95.27% branches, 100% functions, 98.55% lines**; scope/thresholds unchanged                    |
| npm run test:e2e                                          | **21 development Chromium scenarios passed**, including all 15 baseline scenarios; final complete run reported 1.0m |
| npm run build                                             | Passed; lazy app and public entry assets emitted, including the intentionally public development privacy document   |
| npx playwright test --config playwright.preview.config.ts | **18 production-preview Chromium scenarios passed**, recorded run 29.9s                                             |
| npm run format:check                                      | Passed after documentation formatting; final whitespace/link checks recorded below                                  |

Coverage continues to include domain/pure feature/repository/service/hook logic and reusable common components; it excludes most page/form JSX and the new app-boundary/navigation files. Those are covered by explicit unit/component/browser interactions. These durations are suite statistics, not user performance or Gmail sync benchmarks. Earlier failed attempts were corrected: disabled CSS import and transformed file URL in the contrast test; FAQ locator containing a decorative plus; stale reload/Overview-only assertions after view deep links were introduced. The first mobile header composition was refined and reverified. No failed gate is presented as passed before execution.

Production checks use loopback 4102 and all Google traffic remains intercepted. The normal 4101 suite includes three dashboard scenarios whose source-module error injection requires Vite development; these are deliberately excluded from the production configuration. No real OAuth flow or mail was contacted by automated tests. No LCP/CLS/core-vitals or user-benefit claim is made.

### Accessibility, rendering and privacy evidence

Token checks enforce 4.5:1 normal-text pairs and 3:1 meaningful control/focus/chart-to-surface pairs. Measured token ratios: on-brand/brand **16.15:1**; secondary text/hover surface **6.31:1**; control border/hover surface **3.21:1**. Warning/error/success/info text against their named backgrounds measure **9.80/9.49/9.60/9.53:1** respectively. White text is not used on lime-filled primary actions. Decorative divider borders are separate from brighter control boundaries.

Rendered solid-background text checks report no failures across / and all four app views plus onboarding profile/review. They do not analyze gradient pixels or replace full accessibility testing; public gradients use the same tested dark surface endpoints and were inspected visually. Native FAQ, mobile navigation disclosure, skip link, radio/checkbox keyboard use, modal Escape/focus, focus rings, reduced motion and no horizontal overflow are tested. Public widths: **1440, 768, 390 and 320**; workspace/onboarding retain 1440/390 evidence. Screen-reader, 200% zoom, non-Chromium, exhaustive state and formal WCAG certification remain open.

Inspected synthetic artifacts under ignored output/playwright: **clario-hero-390.png**, **clario-hero-320.png**, **clario-landing-1440.png**, **clario-landing-390.png**, **mobile-overview.png**, and **phase3a-review-1440.png**. Additional tablet/desktop hero, analytics/settings, dialog, loading/error and fake Gmail screenshots were generated by the suites. These contain only bundled/intercepted synthetic application data. The separately named clario-reference.png captures only the public reference site and is never shipped as an asset.

Public tests block external HTTPS, verify no storage reads or Google fetch/UI, and confirm an intercepted live fixture's email address/subjects/token do not appear after returning to /. ProductPreview accepts no connected data and calculates only synthetic counts; it does not publish private screenshots. Fixed view paths/history state contain no private fields. Gmail scope/GET-only, disconnect/state cleanup, mock switching and original denied/expired/partial-failure protection tests remain passing. Same-origin scripts/device access, browser history cache and unresolved historical development-tool audit findings remain risks; no fresh dependency audit was run.

### Review and next milestone

Implementation and documentation are ready for owner review; no commit or staging has been performed. Complete inventory: CLARIO_CHANGE_REPORT.md. Recommended next: visual/assistive-technology/zoom/non-Chromium review and consented usability feedback before agreeing Phase 3B portability/metrics. Deployment still requires separately approved host fallback, headers, legal/privacy and origin review. Historical cache/sync, adaptive processing, learned corrections, signup, payments and SaaS authentication remain planned.

### Final unified-design repository review

- Final production rebuild after the public privacy text update passed: HTML 0.68 kB (gzip 0.40), shared CSS 47.87 kB (gzip 10.16), public entry JS 251.66 kB (gzip 79.91), lazy App JS 53.53 kB (gzip 16.14), privacy Markdown 7.70 kB. These are emitted asset sizes, not real-user performance measurements.
- Final production-preview run: **18/18 passed in 30.4s**. The preceding complete development run passed 21/21, including all original workflows; no code changed between those checks apart from finalized public document content.
- npm run format:check and git diff --check passed. **49 Markdown documents** checked with zero broken relative links. All **39 changed files** are included in CLARIO_CHANGE_REPORT.md.
- A limited credential-literal pattern scan of the 39 non-ignored changed file contents found zero Google access-token/API-key/client-secret, private-key or GitHub-token matches. Environment files, ignored outputs and dependencies were not read by this scan. This does not certify absence of every possible personal detail or security flaw.
- .env.local and local screenshots are ignored; .env.local is not tracked or displayed/edited. Source scanning found no new console logger, raw HTML insertion or persistent token/mail storage path. The only production localStorage access remains the unchanged PreferenceStore; public prose mentions it accurately.
- git diff confirms no source change to domain preferences, onboarding logic/mappings, settings preference logic, preference hook/store, Gmail/auth/metadata services/adapters, useMailbox, classifier, package/lockfile, Vite or .env.example. Color literals reside in the centralized token file, with the HTML theme-color fallback matching it.
- HEAD remains **5ad1b62** on **feat/clario-design**. No staging/identity change/commit/push/deployment or actual Google account operation was performed. Formal accessibility, deployment headers/fallback and consented user feedback remain review tasks, not fabricated completed work.

## 2026-11-03 — Inbox-first email workspace revision

### Baseline and boundaries

Started on feat/clario-design at 5ad1b62 with the **39-file uncommitted unified Clario milestone already present**. That work was preserved; no clean-tree assumption, reset, branch switch, staging or commit. Before changing the workspace, npm run test:e2e passed **21/21 in 48.0s** and synthetic baseline screenshots were copied to workspace-before-* names. Public LandingPage/ProductPreview/landing.css were not edited in this revision.

Implemented: /app Inbox-first with saved display default, explicit /app/overview, global existing local search, familiar message rows/read state, category shortcuts, optional density/layout/default settings, contextual analytics and a wide pane using already-loaded text/metadata. Phase 3A profile/goals schema/mappings/store/wizard are unchanged. PersonalizationPanel gains only a compact presentation/copy option. Current Gmail OAuth, gmail.readonly constant, METADATA GET adapter, message discovery, token lifetime, source cancellation, classification, metrics and search selector are unchanged.

Reader/send/AI documents are designs only. No FULL, thread, attachment or write request; no external AI, new dependency, Google setting, real mailbox operation, user-study participant, paid resource, deployment or push occurred. Source and study evidence: ../product/EMAIL_UX_RESEARCH.md. Scope and cumulative-diff interpretation: WORKSPACE_CHANGE_REPORT.md.

### Executed checks and actual outcomes

| Command                                                   | Actual result                                                                                                                                                                                                 |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| npm run typecheck                                         | Passed after implementation fixes                                                                                                                                                                             |
| npm run lint                                              | Passed                                                                                                                                                                                                        |
| npm run format:check                                      | Passed; final report formatting checked again below                                                                                                                                                           |
| npm run test:coverage                                     | **174 tests in 9 files passed**; last recorded complete run 6.79s                                                                                                                                             |
| Scoped V8 coverage                                        | **98.21% statements (496/505), 95.64% branches (395/413), 100% functions (126/126), 98.68% lines (449/455)**                                                                                                  |
| npm run test:e2e                                          | **24/24 development Chromium scenarios passed** after final mobile connection fix; reported 1.0m                                                                                                              |
| npm run build                                             | Passed; 2085 modules; HTML 0.68 kB, public entry JS 251.92 kB (gzip 80.05), lazy App JS 63.05 kB (gzip 18.22), shared CSS 48.53 kB (gzip 10.29), app CSS 9.56 kB (gzip 2.17), public privacy Markdown 8.90 kB |
| npx playwright test --config playwright.preview.config.ts | **21/21 production Chromium scenarios passed in 35.8s**                                                                                                                                                       |
| git diff --check                                          | Passed                                                                                                                                                                                                        |

Coverage scope/thresholds remain unchanged: pure domain/feature/repository/service/hook .ts logic and reusable common components; most page/reader JSX and app navigation are verified through explicit interactions, not included in that percentage. The new display preference logic is included. Browser durations/bundle sizes are environment diagnostics, not usability improvements, sync timings, accuracy or AI performance. Production omits the three source-module-injection dashboard scenarios, which run on the development server; all landing/Gmail/onboarding/workspace suites run against dist.

### Behavior, privacy and accessibility

New unit cases cover strict four-field display validation, bad/unknown/oversized/expanded payloads, no initial write, read/write/delete failures, independent key reset, default/explicit route precedence, local search/filters, read/unread counts, pane activation/responsive change/cleanup and keyboard focus. Existing 155 tests remain in the passing 174. A read-only UI never marks a message read.

Browser cases preserve all earlier workflows and add comfortable/compact geometry, native Display options, pane heading/Escape/current-row focus, Analytics navigation without a surprise modal, Back restoring reading context, 390px dialog fallback, default/reload/reset independent of onboarding and fake Gmail display changes with **unchanged request count and METADATA-only GETs**. Disconnect clears retained live records and the private detail. No message content/identifier/token is serialized into either preference key or route history.

Visual QA exposed two real layout issues: mobile boilerplate pushed messages down, and a long connected-state Disconnect label overflowed its control. Concise Inbox-only summary/source copy, native progressive disclosure, adjacent reset and safe button wrapping fixed them. The normal first-run 390×844 test now asserts the first message starts within the viewport. This is a bounded layout check; long notices/expanded options can still require scrolling. A view/session selection guard prevents an already-open pane turning into an unexpected modal on Analytics navigation, and close focus uses current DOM lookup rather than retaining detached private row nodes.

Other corrected test/development failures: strict object-to-record narrowing required a real type guard; browser-style exact options were removed from Testing Library role queries; direct-App fixtures were given the actual /app path; display selects gained explicit accessible names; duplicated test-local variable/missing disclosure activation were corrected. No failed command is represented as a passing run. No untrusted-input cast or real account was used to bypass a gate.

### Inspected synthetic screenshots and comparison

- Before: output/playwright/workspace-before-desktop-overview.png, workspace-before-mobile-overview.png, workspace-before-mobile-inbox.png. These were captured from the actual pre-change uncommitted design, not reconstructed mockups.
- After: workspace-after-desktop-viewport.png, workspace-after-split-viewport.png, workspace-after-mobile-viewport.png; full-list variants workspace-after-desktop.png, workspace-after-split.png, workspace-after-mobile.png are also captured.
- Existing suites regenerated synthetic Overview/Analytics/Settings/loading/error/native dialog/fake Gmail/onboarding captures. Public landing snapshots remain synthetic and visually unchanged.

Actual desktop/mobile viewports were inspected. The default now prioritizes message access rather than KPI cards; header search and row hierarchy are visible, while Overview/Analytics remain available. All message/source labels remain explicit. Reduced motion, native keyboard controls and no horizontal overflow pass, including the repaired fake-live mobile state. Solid-background text/token contrast checks remain green; full screen-reader/zoom/non-Chromium certification is **not** claimed. No participant was studied and before/after speed or satisfaction improvements are **not measured**.

### Documentation, preservation and remaining gates

Research separates empirical papers, official capability docs, anecdotal complaints and product hypotheses. The proposed 6–8-person counterbalanced study has tasks, anonymous consented collection, denominators and proposed gates but no results. PRD/roadmap/design/architecture/security/OAuth/threat/test/journal/interview documents distinguish implemented workspace behavior from planned reader/send/AI capabilities. ADR 0007 explains the deliberate root-default change; the new display key does not migrate the original onboarding schema.

A limited scan of **60 cumulative non-ignored changed files** found zero Google access-token/API-key/client-secret, private-key or GitHub-token literal matches. **56 Markdown documents** had zero broken relative links. Environment files, dependencies and ignored artifacts were not read by that scan; pattern checks are not comprehensive PII/security certification. .env.local and synthetic screenshots remain ignored. No refreshed dependency audit was run; historical development-tool findings and same-origin/device/browser-cache risks remain.

The final diff is cumulative with the earlier uncommitted design. No source diff exists for Gmail services/repositories, useMailbox, domain preferences, profile/goal mappings, OnboardingWizard, original preference hook/store, classifier, selectMessages, package/lockfile, Vite or .env.example. Landing components/style are unchanged relative to the start of this revision. No tokens/mail persist; only separate declared preference allowlists do. HEAD remains 5ad1b62 on feat/clario-design.

Remaining work: owner review of the cumulative change, the proposed formative study, formal accessibility/other-browser checks and separately approved plain-text FULL/MIME reader implementation. Rich HTML, threads, file downloads, sending, external summaries, complete synchronization/caching and deployment are not implemented. No commit/push/deployment is authorized by this report.

## 2026-11-03 — UX simplification after owner rejection

Scope: presentation and separate display-state persistence on feat/clario-design. Preserved all preexisting uncommitted Phase 3A/Clario/workspace work. No commit, push, deployment, additional permission, real mailbox access or external service added. This is engineering verification; owner visual acceptance and user-study outcomes remain open.

| Check                                                     | Actual result                                                                                                                   |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| npm run typecheck                                         | Passed                                                                                                                          |
| npm run lint                                              | Passed, including temporary local verification scripts                                                                          |
| npm run format:check                                      | Passed                                                                                                                          |
| npm run test:coverage                                     | 179 tests / 9 files passed; enforced thresholds passed                                                                          |
| npm run build                                             | Passed; Vite static bundle generated                                                                                            |
| npm run test:e2e                                          | 29 Chromium tests passed, sequential final run (2.2m)                                                                           |
| npx playwright test --config=playwright.preview.config.ts | 26 Chromium production-preview tests passed (1.1m)                                                                              |
| Actual 200% Chromium zoom                                 | getZoom() = 2; 720 CSS px in a 1440px window, scrollWidth = 720; search, filters, drawer Escape/focus and message dialog passed |
| Rendered interaction/visual inspection                    | 320, 390, 1024, 1440px; first-run, rail, drawer, filter and reader states; no horizontal overflow in checked flows              |
| Supplemental drawer resize                                | Open at 320px → resize to 1024px closes drawer and focuses desktop toggle                                                       |
| Protected-file comparison                                 | 27 protected files compared byte-for-byte against the task-start snapshot; no changes                                           |
| git diff --check                                          | Passed                                                                                                                          |

Coverage scope is the existing configured domain/feature .ts, hooks, repositories, services and reusable .tsx components, not all App rendering or CSS. Statements 95.00%, branches 93.17%, functions 97.14%, lines 95.82%. Native drawer behavior is deliberately exercised in Chromium rather than claimed from jsdom coverage. The extra final source-control assertion is rechecked in the focused simplification suite; its log is listed below.

### Geometry and accessibility evidence

At 900px viewport height, synthetic first-run comfortable layout produced:

| Width | First row top (CSS px) | Complete rows within viewport | Document width |
| ----- | ---------------------- | ----------------------------- | -------------- |
| 320   | 317                    | 9                             | 320            |
| 390   | 281                    | 9                             | 390            |
| 1024  | 256                    | 11                            | 1024           |
| 1440  | 236                    | 11                            | 1440           |

These are measured layout properties, not time-saved or cognitive-load results. Baseline narrow screenshots show only the beginning of the first message near the viewport bottom. Checked flows cover named/titled rail destinations, keyboard summary activation, labeled filters, native modal containment, Escape/close/destination focus restoration, reduced-motion computed transitions, density, selected-only pane, dialog fallback, search and analytical routes. Rendered solid-text contrast checks passed in the exercised states; this is not full WCAG certification. Native title tooltips do not replace accessible names. Screen-reader, other engines/platforms and owner preference testing remain open.

### Failures found and resolved

- Background disclosure consumed Escape while a message modal was active: background handlers now defer to the active modal.
- A legacy fixed main width left unused space after rail collapse: sidebar and main sizing now use one variable, and browser tests compare actual row width.
- Legacy mobile nav selectors hid drawer text: explicit simplified navigation rules retain labels.
- Browser helpers needed to wait for the lazy-mounted app after reload before opening contextual controls.
- Overlapping development/production runs shared trace output and caused ENOENT during cleanup. That failed run is not counted as passing; preview-runs is now separate, and final suites ran sequentially.
- Playwright's default screenshot cropped actual browser zoom; the final zoom screenshot uses CDP's full visible-surface capture. The earlier before-zoom image is cropped and is not a complete comparison surface; the four normal-width before/after pairs are complete viewport captures.

### Artifacts and privacy boundary

All screenshots contain synthetic fixtures only. Local, ignored artifacts: output/playwright/simplification-before-{320,390,1024,1440}.png and simplification-after-{320,390,1024,1440}.png; simplification-rail-{1024,1440}.png; simplification-drawer-{320,390}.png; simplification-filters-320.png; simplification-after-zoom200.png; simplification-layout-results.json; simplification-zoom-after.json. Normal screenshots are 900px tall; zoom capture represents the actual Chrome window viewport. Existing workspace-after-split-viewport.png shows the selected-only reader.

Command logs (ignored .tmp): simplification-coverage-final.log, simplification-build.log, simplification-dev-passed.log, simplification-production-passed.log, simplification-final-assertions.log. Baseline hash comparison: simplification-baseline.json; per-task changes: simplification-changes.json. Temporary zoom extension has no declared permissions, operates only in its isolated local Chromium profile, and is not shipped. External requests were blocked for standalone visual/zoom inspection; Google behavior uses intercepted synthetic responses in integration tests.

Original onboarding schema/mappings/wizard, OAuth service/token lifecycle/scopes, repositories, metadata validation, search selector, analytical calculations, routing hook, dependencies, Vite setup and brand tokens were not changed. Mail/tokens still stay in memory; only allowlisted UI preferences persist. Automated Google checks retain denied/missing-scope/cancelled/401 and no-write coverage; service unit tests retain 403/429/5xx/expiry/retry cases. No new claim about real token revocation or mailbox reliability is made by this UI milestone.

Known trade-offs: filters and source diagnostics require an explicit disclosure; row badges now live in details; Overview and Analytics URLs share Insights. No full-body reader, sending, caching, cross-device UI preferences or new product feature is implemented. [Change report](SIMPLIFICATION_CHANGE_REPORT.md), [audit](../design/UX_SIMPLIFICATION_AUDIT.md), [learning notes](../learning/UX_SIMPLIFICATION_CONCEPTS.md).

## 2026-11-08 — Phase 3B on-demand plain-text reader

Started clean on feat/gmail-message-reader at acb16fb (verified design/simplification foundation). This entry supersedes older statements that FULL reading is only proposed; those describe their historical milestones. No real mailbox, additional scope, Gmail write, credential/config change, dependency installation, commit, push or deployment was used.

### Actual executed checks

| Command / evidence                                        | Result                                                                                                                                                                                                            |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| npm run typecheck                                         | Passed                                                                                                                                                                                                            |
| npm run lint                                              | Passed with no remaining warnings                                                                                                                                                                                 |
| npm run format:check                                      | Passed; final report formatting rechecked after writing                                                                                                                                                           |
| npm run test:coverage                                     | 232 tests / 12 files passed; configured thresholds passed                                                                                                                                                         |
| npm run build                                             | Passed; final build includes the updated public privacy asset                                                                                                                                                     |
| npm run test:e2e                                          | 37 development Chromium scenarios passed (1.6m)                                                                                                                                                                   |
| npx playwright test --config=playwright.preview.config.ts | 34 final production-preview Chromium scenarios passed (57.5s)                                                                                                                                                     |
| git diff --check                                          | Passed                                                                                                                                                                                                            |
| Scope / preservation diff                                 | No changes to Google scope/token services, metadata repository/mapper, useMailbox, original preferences/store/hook/wizard/mappings, classifier, selectors, analytics, dependencies/lockfile or Vite configuration |

Coverage: statements 95.52% (811/849), branches 94.01% (676/719), functions 96.19% (177/184), lines 96.58% (736/762). This is the existing configured .ts logic and reusable-component scope, not all feature JSX/CSS/App rendering. Reader hook/parser/request/instrumentation are included; ReaderBody JSX is exercised by component/browser workflows without claiming that percentage covers it.

All 179 baseline unit/component tests remain in the passing 232. New tests exercise strict Base64URL and Unicode, supported and invalid encodings, multipart alternatives/mixed/related roots, empty/missing/HTML/file-only/out-of-line/partial cases, headers/dispositions, ID mismatch, decoded/tree/header/file/stream bounds, recipient/file/text injection, 401/403/404/429/5xx/network failures, bounded retry/Retry-After, expiration before/after response, stalled streams, cancellation, stale metrics and fixed errors.

Component cases verify no FULL before selection, loading, literal malicious text, close/reopen/refetch, same-active deduplication, pane A→B races, retry, disconnect/expiry and unmount. JSDOM lacks native showModal in this environment; a local restored stub mounts content only. Real Chromium verifies dialog/pane behavior, not that stub. Browser checks include mobile full-screen fallback, explicit pagehide clearing, layout changes without extra FULL, delayed disconnect, unsupported HTML/out-of-line notices, no tracker request/HTML nodes/autolinks, no writes and no fixture-private text in console/storage/URL/history/diagnostics. Existing navigation, onboarding, search/filter, Insights, source switching and public/private routing suites pass.

### Observed synthetic reader performance

Final production-preview fixture run: each width connected to intercepted Google services, opened the same message, cleared it and reopened it. The synthetic FULL handler intentionally waits 40ms per request. These are client-observed timings with real browser transfer/parsing/render integration, not real Gmail results, quota units, accuracy, optimization, sync savings or a benchmark.

| Width | FULL attempts | Successes | Failures | Retries | Cancellations | Total retrieval duration | Last retrieval duration |
| ----- | ------------- | --------- | -------- | ------- | ------------- | ------------------------ | ----------------------- |
| 1440  | 2             | 2         | 0        | 0       | 0             | 105 ms                   | 55 ms                   |
| 390   | 2             | 2         | 0        | 0       | 0             | 101 ms                   | 49 ms                   |

Values are rounded to whole milliseconds in the diagnostics UI. Success means validated retrieval; unsupported/partial is separately counted as a subset. These two fixture messages are supported. Durations include transfer, validation/parsing and any backoff, exclude consent and inbox sync. Retries count attempted additional fetches. Other failure/race scenarios are separate tests, not silently included in this table. Real Gmail reader latency and compatibility remain unmeasured.

Aggregate-only artifacts: output/playwright/reader-measurements-1440.json and reader-measurements-390.json. Screenshots inspected with synthetic sender/recipient/file/body fixtures: reader-1440.png and reader-390.png, plus updated selected-pane/workspace and existing source/landing states. Raw fixture strings intentionally include script/event-handler/URL syntax to demonstrate inert rendering. No real content is captured. Local ignored logs: .tmp/reader-coverage-final.log, reader-browser-final.log, reader-preview-verified.log, reader-build-final.log and reader-format.log.

### Security review, corrections and remaining limits

Parser/resource limits, fixed users/me path, response-ID agreement, existing token accessor/invalidation, no-store/omit/no-referrer/redirect rejection, safe errors and three-attempt retry policy protect the request boundary. Selection signals and keyed results reject late completions. Pagehide clears active content synchronously to reduce BFCache restoration; no secure erasure, extension, compromised-origin or browser/OS recording guarantee is made. No existing cache/schema is expanded. Metrics accept only frozen numeric allowlists, with old authorization reporters invalidated on reset.

Failures corrected during implementation: combined idle/loading union did not narrow safely; split literal states fixed it. A legacy charset fixture exposed runtime inconsistency; supported UTF/ASCII decoding is explicit and legacy encodings are unsupported. JSDOM native modal behavior required a content-only local stub plus Chromium verification. Nested diagnostics made old descendant summary locators ambiguous; helpers now target the direct summary. All earlier failing runs are excluded from the passing results above.

Supported MIME is deliberately bounded. HTML-only, unsupported/signed/encrypted MIME, unknown/legacy charsets, complex encoded headers/addresses, raw RFC822, thread expansion and out-of-line text are not fully supported. No attachments.get call, download, preview or byte decoding. **FULL itself can carry inline file data; discarded file bytes may transfer, so zero attachment-byte transfer cannot be guaranteed.** Limits reject rather than silently truncate. User-initiated Retry can repeat a permanently unsupported/error case; there is no automatic unlimited loop. 403 quota errors use explicit recovery; interrupted body streams are not automatically replayed.

Manual real-mail reading, formal assistive-technology/non-Chromium review, broad compatibility datasets and owner UX acceptance remain open. No new audit/Google verification/commercial/privacy certification is claimed. A further compatibility milestone or controlled live test requires explicit owner scope; HTML, files, caching, sending and AI remain separate. [Reader change report](GMAIL_READER_CHANGE_REPORT.md), [architecture](../architecture/GMAIL_READER_DESIGN.md), [lessons](../learning/EMAIL_READER_CONCEPTS.md).

## 2026-11-08 — HTML-only reader repair

Synthetic Coursera-style HTML fallback: 236 unit/component tests with coverage and 35 intercepted production-preview Chromium tests passed; desktop 1440px and mobile 390px screenshots were captured. No real Gmail access. The earlier Phase 3B plain-text-only results below describe the baseline before this repair. See [HTML fallback report](GMAIL_HTML_FALLBACK_REPORT.md).

## 2026-11-09 — reversible real-world readability repair

Inspected feat/gmail-message-reader with existing uncommitted Phase 3B/parse5 work and preserved it. A pre-repair executable synthetic probe proved that contaminated text/plain bypassed HTML fallback. This is not proof of the actual Coursera MIME, which was not accessed. The previous HTML-only repair remains historical evidence; the new report distinguishes causes and hypotheses.

Implemented narrowly conjunctive plain-quality assessment, structured parse5 document extraction, faithful Original text and inert validated destination inspection. Genuine plain/technical/CSS/normal-URL cases remain preferred. Limits, source cancellation, metadata/FULL request separation, scopes, preferences and content-free instrumentation remain unchanged. No cosmetic CSS changes or new dependency in this task.

Actual checks: typecheck, ESLint (no warnings), formatting and production build passed; 269 tests across 14 files passed with coverage (94.90% statements, 93.22% branches, 96.75% functions, 96.11% lines in the existing configured scope). Complete development Chromium: 41 passed in 3.0m. Production preview Chromium: 38 passed in 58.3s. git diff --check passed. New component/browser cases verify exact decoded Original, no active markup/resources, explicit text-only destination inspection, no extra request on toggles and per-message mode/destination cleanup. Existing auth/source/race/onboarding/navigation/filter/analytics cases remain passing.

The pre-repair probe expected the original contaminated result and passed before implementation; it was replaced with a regression for the corrected selection. Initial development failures included a mismatched script character in a test, a stale import and ESLint-sensitive regex expressions. Corrected these without stripping language joiners, disabling validation or weakening checks. Full passing runs above exclude those failures.

Synthetic captures/output were inspected at 1440px and 390px: output/playwright/readability-before.txt, readability-after-{1440,390}.txt and readability-{1440,390}.png. The fixture uses reserved domains, generated opaque strings and fabricated pricing/date/legal text; no owner message, account, address or actual tracking URL was saved. Local ignored command logs are .tmp/readability-{coverage,browser-full,production,build,format}.log. View/link inspection remains one FULL request per explicit opening and creates no outbound action.

Known gaps: conservative heuristics/possible missed contamination, plain-only messages, arbitrary CSS cascade/responsive visibility, complex visual tables, other engines/assistive technology and actual reported-message compatibility. Original is decoded body text, not RAW MIME/RFC822. Original/derived/link data remains active memory, not secure physical erasure. Link validation is not a safety endorsement. No real Gmail, additional permission, write, commit, push, paid service or deployment occurred. [Full readability report](GMAIL_READABILITY_REPORT.md) includes exact task-specific files, decision rules, before/after output, preservation and security limits.
