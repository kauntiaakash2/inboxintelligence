# Phase 3B Gmail reader change report

Implemented the smallest bounded on-demand plain-text reader on feat/gmail-message-reader from clean acb16fb. Verified with synthetic services; real mailbox acceptance is unexecuted. No commit, push, deployment, scope/config change or paid service.

## Implementation and API flow

App owns useMessageReader above responsive dialog/pane layouts. Selecting one already-loaded live message starts GmailMessageContentRepository.getContent; metadata sync remains unchanged. The separate request is GET users/me/messages/{id} with format=full and fields=id,payload under the existing gmail.readonly grant. Fixed path, validated/encoded ID, response-ID agreement, private token getter, no-store/omit/no-referrer/redirect rejection, deadline and bounded attempts protect this boundary. Raw MIME stops at the parser; MessageContent is a reader-only result and never enters indexed messages/search/classification.

Parser: canonical Base64URL → bytes → fatal UTF/ASCII decoding. Prefer plain text across alternatives, preserve mixed section order, use related root and exclude file/resources. Limits: 8 MiB JSON, 1 MiB decoded text, 200 parts/depth 16, bounded headers/file names/references and 100 file entries. To/Cc/Bcc and file name/type/size are text metadata. Shared ReaderBody renders React text nodes and explicit loading/retry/empty/partial/unsupported states; no HTML sink, links, remote images or file action. Mobile uses a full-screen native dialog; desktop keeps optional selected-only pane, original classification explanations and simplified navigation.

Close, another selection, view/source change, refresh, invalid authorization, pagehide or unmount clears and aborts. Same-row/rerender/layout transitions do not duplicate the active request. Reopening refetches; no historical body cache. ReaderInstrumentation retains frozen numeric request/outcome/duration aggregates separately from sync/simulated events, with authorization epochs preventing stale reporters after reset. No content, IDs, headers, subjects, addresses, filenames or token fields in metrics/logs/storage/history.

## Actual verification and performance

- TypeScript, ESLint (no warnings), formatting, build and whitespace checks passed.
- 232 unit/component tests passed, preserving the baseline 179; coverage thresholds passed (96.58% scoped lines, 94.01% branches).
- 37 development and 34 final production-preview Chromium scenarios passed, including existing onboarding/navigation/search/filter/analytics/Gmail source flows.
- Final synthetic production reader observations: desktop two FULL requests / two successes / zero failures/retries, 105ms total and 55ms last; mobile two / two / zero, 101ms total and 49ms last. Each intercepted response intentionally waits 40ms; rounded timings are not Gmail performance or optimization claims.

Complete commands, scope and failure corrections: [verification](VERIFICATION.md). Synthetic screenshots and aggregate-only JSON are ignored under output/playwright/reader-{1440,390}.png and reader-measurements-{1440,390}.json. No automated or manual real-mail access occurred.

## Security review and limitations

Tests cover hostile markup/URLs as literal text, malformed/oversized/deep MIME, ID mismatch, stalled streams, status/network errors, retries, expiration, stale close/switch/disconnect results, pagehide, no writes, no private fixture text in logs/storage/diagnostics and no tracker loads. Read status/labels and all OAuth contracts stay unchanged.

No application persistence of active content; app references are dropped on defined lifecycle boundaries. Garbage collection and browser/devtools/extensions/same-origin compromise/OS memory or recordings prevent secure-erasure promises. Existing preference keys remain independent. No new dependency or backend.

HTML-only, encrypted/unknown MIME, legacy charsets, encoded-word/address decoding, out-of-line body data, RAW/thread reading, attachment downloads/previews, persistent caching, sending and AI remain unsupported/future. **FULL may already include inline file bytes that are discarded; no attachment endpoint is called, but zero file-byte network transfer cannot be guaranteed.** Google controls account ownership; the app does not authenticate sender claims from headers. 403 and stream failures use explicit recovery. Screen-reader/other-engine checks, owner UX acceptance and real-provider latency/compatibility remain open.

## Learning and next milestone

[Reader concepts](../learning/EMAIL_READER_CONCEPTS.md) covers all requested API/MIME/Base64URL/Unicode/rendering/state/cancellation/retention/instrumentation/testing topics with code walkthroughs, alternatives, mistakes and industry use. Five implementation-based answers are in [interview preparation](../learning/INTERVIEW_PREPARATION.md). [ADR 0009](../architecture/ADR/0009-on-demand-plain-text-reader.md) records the separate-port/active-lifetime decision.

Recommended next: owner review of synthetic desktop/mobile and unsupported-content flows, followed by a separately approved charset/header/out-of-line-text compatibility milestone. Only if requested later, run a controlled real-mail test with aggregate-only diagnostics and no content-bearing traces/screenshots. HTML, attachments, caching and sending retain independent privacy/security gates.

## Exact files changed

The branch started clean. List below includes every tracked modification and non-ignored new file relative to HEAD; local build/test artifacts and environment files are excluded. Protected OAuth/metadata/onboarding/classification/selector/analytics/dependency/configuration files have no diff.

42 files:

- AGENTS.md
- README.md
- browser-tests/fixtures/google.ts
- browser-tests/fixtures/workspaceControls.ts
- browser-tests/gmail.spec.ts
- browser-tests/reader.spec.ts
- browser-tests/workspace.spec.ts
- docs/INDEX.md
- docs/architecture/ADR/0009-on-demand-plain-text-reader.md
- docs/architecture/ARCHITECTURE.md
- docs/architecture/DATA_MODEL.md
- docs/architecture/GMAIL_READER_DESIGN.md
- docs/design/SCREEN_INVENTORY.md
- docs/design/UX_SPEC.md
- docs/learning/EMAIL_READER_CONCEPTS.md
- docs/learning/ENGINEERING_JOURNAL.md
- docs/learning/INTERVIEW_PREPARATION.md
- docs/product/PRD.md
- docs/product/ROADMAP.md
- docs/quality/GMAIL_READER_CHANGE_REPORT.md
- docs/quality/TEST_STRATEGY.md
- docs/quality/VERIFICATION.md
- docs/security/PRIVACY.md
- docs/security/SECURITY.md
- docs/security/THREAT_MODEL.md
- playwright.preview.config.ts
- src/app/App.tsx
- src/domain/messageContent.ts
- src/features/inbox/MessageContent.tsx
- src/features/inbox/MessageDetail.tsx
- src/features/landing/LandingPage.tsx
- src/features/reader/ReaderBody.tsx
- src/features/reader/parseGmailContent.ts
- src/features/reader/readerErrors.ts
- src/hooks/useMessageReader.ts
- src/repositories/gmailMessageContentRepository.ts
- src/services/readerInstrumentation.ts
- src/styles/workspace.css
- src/tests/readerFixtures.ts
- src/tests/readerMime.test.ts
- src/tests/readerRepository.test.ts
- src/tests/readerUi.test.tsx
