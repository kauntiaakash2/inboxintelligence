# Real-world readability repair — reversible, synthetic verification

The owner reported 22/22 passing checks on the original Coursera message across Formatted, Readable and Original. This clears the single-message functional gate. Earlier failures are historical. No general Gmail parity or accessibility certification follows from this result. No private MIME or structural record was supplied. The exact earlier selection failure therefore remains unknown. See the [release review](PHASE_3B_FINALIZATION_REPORT.md) for mixed sibling preservation and current verification.

**2026-12-13 addition:** The previous Readable text transformation cannot preserve HTML tables, alignment or images by design. A separate Formatted view now serializes safe HTML, preserves allowlisted alignment/style, offers click-only HTTP(S) links and opt-in HTTPS images in an isolated iframe. It does not establish that the owner's original Coursera message is fixed; its MIME structure and owner acceptance remain unknown. See [finalization report](PHASE_3B_FINALIZATION_REPORT.md) and [reader design](../architecture/GMAIL_READER_DESIGN.md). Earlier text-only claims below are historical.

**Prior owner retest (2026-12-08):** The original Coursera message still fails Readable acceptance for CSS, invisible padding, tracking URLs, structure, price, deadline and unsubscribe. Its actual MIME/selection path is unknown; no approved structural JSON has been collected. Reported Original fidelity was a visual-layout expectation, not evidence of decoded-source mutation. Link inspection was unavailable, with no reported automatic navigation. Clipboard success is unverified; retained OS clipboard text after close is expected. The current pass adds a manual structural JSON field and a material-fact gate for HTML alternatives. Neither change establishes real-mail acceptance. See [finalization investigation](PHASE_3B_FINALIZATION_REPORT.md).

**Historical status (2026-12-08):** An owner-authorized independent run reproduced the original Coursera failure: CSS, invisible padding and long URLs remain visible in Readable; Original switching works. Its MIME/selection boundary is still unknown. New synthetic tests proved the old three-signal conjunction misses an unrecognized-query two-signal case, and plain-only contaminated content lacked a Readable path. The remediation uses anchored CSS plus a 128-character invisible run, requires meaningful overlap before choosing HTML, and conservatively cleans a plain-only candidate while preserving Original. Diagnostics now work inside dialog and pane at any tested width. This is **synthetic remediation only**, pending another owner-operated real-message run. See [Phase 3B finalization](PHASE_3B_FINALIZATION_REPORT.md).

Date: 2026-11-09. Branch: feat/gmail-message-reader. The working tree already contained uncommitted Phase 3B and parse5 HTML-fallback work. It was preserved; the exact task-specific list below compares content against a task-start hash snapshot, not the cumulative Git diff. No real Gmail/account access, commit, push or deployment.

## 1. Diagnosis: proof versus hypotheses

| Finding                                                                            | Evidence and confidence                                                                                                                                       | Implication                                                                                        |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Any decoded plain alternative returned before HTML fallback                        | Code inspection plus a pre-repair executable probe: the synthetic multipart fixture's output equaled its contaminated plain source byte-for-decoded-character | Proven bypass; improving HTML-only extraction cannot repair that selected plain part               |
| CSS/padding/tracking URLs in plain bypassed HTML cleanup                           | The before fixture preserved both CSS rules, 384 invisible/padding characters and two long URLs                                                               | Proven for this fixture; matches the reported symptom shape                                        |
| Earlier HTML cleanup left several invisible characters and weak table structure    | Code normalized NBSP and whitespace only, and inserted generic block/cell spacing                                                                             | Extraction needed bounded structural improvements too                                              |
| The old extractor appended hrefs to every label                                    | Disproved by inspection: it ignored hrefs and emitted labels; its blanket long-URL replacement applied only after HTML extraction                             | Long URLs could already be visible plain text or anchor labels; no invented href-append root cause |
| Actual Coursera MIME contains a contaminated plain part with a usable HTML sibling | Not inspected; no owner's message, address or tracking URL was collected                                                                                      | Plausible hypothesis, not a verified fact or production compatibility result                       |

Synthetic data uses reserved .example.test URLs, generated token strings, fabricated prices/dates and original copy. It is Coursera-like layout only, not Coursera message content or pricing. The pre-repair probe passed with the expected bad output; after implementing the fix that probe became a regression asserting the corrected selection and immutable input.

## 2. Selection decision rules

1. Preserve valid genuine readable plain text exactly. MIME types do not establish readability, and CSS syntax or a URL alone is not contamination.
2. Outside fenced code only, require **all three** independent signals before considering HTML instead: at least two class/ID CSS blocks with two recognized style declarations each; a 64+ character padding run containing 64+ invisible format characters; and two URLs of 160+ characters with explicit tracking-shaped query keys (utm_*, tracking_id, click_id, token or redirect).
3. Search plain and HTML candidates through related/mixed wrappers separately. Prefer plain unless the conjunction holds. Empty/formatting-only plain can use HTML without being called contaminated.
4. Replace presentation only with usable visible HTML-derived text inside the unchanged shared decoded-byte budget. If optional HTML fails safe decoding/extraction limits and a valid plain part exists, keep that original plain part with a safe explanation. MIME structure validation still fails closed; invalid Base64/charset is not classified as formatting contamination.
5. No usable alternative means no guessed CSS/URL deletion from plaintext. Original source is never edited. This deliberately trades false negatives for compatibility and reversibility; false-positive/negative rates are not measured.

The check is deterministic and brand-independent, not a sender/category classifier or AI model. Tests protect normal plain messages, ordinary and long technical URLs, CSS examples and fenced CSS even with padding/tracking elsewhere.

## 3. Structured extraction and links

The existing parse5 dependency now parses a detached document context, excludes head/style/script/forms/frames/media/hidden content and pixels, and feeds a bounded text writer. It preserves heading/paragraph boundaries, bullet/ordered lists, nested table rows/cell relationships, prices/dates, meaningful alt/CTA labels and legal/unsubscribe information. Empty layout padding is omitted. Language-shaping ZWJ/ZWNJ and code indentation survive; no NFKC or broad format-character wipe. Explicit inline visibility/hidden attributes are supported, not a full stylesheet/layout engine.

Only adjacent identical anchor label/target pairs with no meaningful intervening text are suppressed. Nonadjacent repeated calls to action and different targets remain. Ordinary prose/code URLs are not blanket-replaced. A long bare URL used as an HTML anchor label gets a compact host label, with the underlying source/destination still inspectable.

One Message text select toggles Readable / Original text. Original is the faithful decoded plain part when present (even if Readable selects HTML); HTML-only uses decoded HTML source, and mixed body sections preserve their text with blank-line boundaries. It is not RAW RFC822/MIME headers. Both views use React text nodes. No duplicate toolbar, permanent panel or CSS/theme redesign was added.

Inspect link destinations is contextual and keyboard-accessible. Labels expand into inert text only: no href, Open action, automatic navigation, resource request or unsubscribe side effect. Only explicit HTTP/HTTPS destinations without ASCII whitespace/control characters/userinfo are accepted; invalid/relative/other schemes are unavailable. Raw and canonical destination length cap: 8192 characters; at most 200 unique entries, 512 displayed label characters. Protocol validation is syntax control, not sender/destination trust.

## 4. Before and after — synthetic

Before (annotations below stand in for invisible characters and repeated synthetic token data; the full decoded source is in the ignored artifact):

```text
.offer { color: #333; font-size: 16px; }
.email-table { display: block; padding: 24px; }
[384 invisible/padding characters]
Build your next skill
Explore courses https://click.example.test/course?utm_campaign=synthetic&token=[240 x characters]
Explore courses https://click.example.test/course?utm_campaign=synthetic&token=[240 x characters]
Learning plan ₹1,499 — offer ends 30 November.
Terms apply. Unsubscribe.
```

After (actual extracted output):

```text
Build your next skill

नमस्ते! Choose a learning plan.

Plan | Price
Learning plan | ₹1,499

Offer ends 30 November.

• Learn at your pace
• Keep access to your notes

Explore courses

Suspicious offer

Terms apply. Prices include applicable taxes.

Unsubscribe
```

Suspicious offer is an intentional malicious-scheme fixture: its visible label remains text and its destination is blocked. This does not suppress message content based on a safety verdict. Legal copy and the valid unsubscribe label/inspection remain available.

Local ignored artifacts: output/playwright/readability-before.txt; readability-after-1440.txt and readability-after-390.txt; readability-1440.png and readability-390.png. Original view was asserted equal to the decoded plain fixture, not a normalized/edited reconstruction. These are synthetic captures only.

## 5. Security, retention and bounds

OAuth scope/token handling, on-demand FULL/metadata API paths, cancellation/stale guards, memory-only lifecycle and content-free telemetry are unchanged. Modes and inspection add no Gmail/network request. Original strings and destinations stay in the existing active MessageContent result, not a global cache, store, URL/history or metric. Mode stores only a transient enum; message selection/loading/unmount resets it. Closing/source invalidation clears original/readable/link fields together. Browser heap/extension/OS/devtools recording and secure erasure remain outside guarantees.

Existing 8 MiB response, 1 MiB aggregate decoded MIME bytes, depth 16/200 parts and HTML 20,000-node/depth 100 traversal limits remain. HTML input/output character and link bounds further limit derivation; parsing still allocates a tree before traversal, so these are not exact heap caps. Optional HTML cannot get a second unrestricted decoding budget. Original MIME objects are not mutated. FULL can already carry discarded inline file bytes; no attachment endpoint/bytes are decoded, downloaded separately or rendered. No new dependency was installed; preexisting parse5/package changes were preserved.

## 6. Actual verification

| Check                                                     | Result                                                  |
| --------------------------------------------------------- | ------------------------------------------------------- |
| npm run typecheck                                         | Passed                                                  |
| npm run lint                                              | Passed, no warnings                                     |
| npm run format:check                                      | Passed; reports rechecked after writing                 |
| npm run test:coverage                                     | 269 tests / 14 files passed; enforced thresholds passed |
| npm run test:e2e                                          | 41 development Chromium scenarios passed (3.0m)         |
| npm run build                                             | Passed                                                  |
| npx playwright test --config=playwright.preview.config.ts | 38 production-preview Chromium scenarios passed (58.3s) |
| git diff --check                                          | Passed                                                  |

Scoped coverage: statements 94.90%, branches 93.22%, functions 96.75%, lines 96.11%. Existing configured logic/reusable-component scope excludes much feature JSX/App/CSS; component/browser interactions verify the view controls separately. No coverage threshold or package setup was relaxed.

New cases cover contaminated dual alternatives, plain-only/failed optional HTML, correct/plain/CSS/normal URLs, fenced code, HTML-only and malformed HTML, nesting/budget/node/link limits, Unicode/rupee/language joiners, hidden preheaders/padding, nested tables, list/paragraph structure, adjacent versus nonadjacent links, legal/unsubscribe text, malicious schemes/source text, exact Original fidelity and explicit destination inspection. Desktop/mobile and pane tests assert no extra FULL during view/inspection changes, no unexpected resources/writes, no fixture content in logs/storage/history and cleanup/reset on selection/disconnect. Existing reader races/expiry and workspace/onboarding/search/filter/analytics/public-boundary tests pass.

Logs are ignored under .tmp/readability-unit.log, readability-coverage.log, readability-browser-full.log, readability-production.log, readability-build.log and readability-format.log. Passing synthetic behavior is not a performance/productivity/production-email compatibility measurement.

## 7. Remaining gaps

The actual reported MIME and output have not been verified. The narrow detector can miss other contamination and can still be imperfect; Source/Original is the recovery path. Plain-only contamination is preserved rather than guessed away. Visibility based on arbitrary stylesheet selectors/cascade/media queries, complex visual table reading order, every email/charset/header shape and other browsers/assistive technology remain gaps. Code-like text genuinely authored as visible HTML stays visible. Long meaningful promotional copy is retained; this is not an advertisement suppressor or summary model. Relative/mailto/other schemes have no action here. Out-of-line bodies, attachment downloads, rich HTML, caching, sending and AI remain separately scoped.

Next: owner review of synthetic Readable/Original/inspection flows; any real-message acceptance needs explicit authorization and private, nonpersistent handling. No actual message should be copied into the repository or test artifacts. No commit, push or deployment was performed.

## Exact files changed in this task

This inventory compares task-start hashes with final file content, so it excludes preexisting uncommitted work untouched by this repair.

29 files:

- README.md
- browser-tests/readability.spec.ts
- browser-tests/reader.spec.ts
- docs/INDEX.md
- docs/architecture/ADR/0010-reversible-email-readability.md
- docs/architecture/DATA_MODEL.md
- docs/architecture/GMAIL_READER_DESIGN.md
- docs/design/SCREEN_INVENTORY.md
- docs/design/UX_SPEC.md
- docs/learning/EMAIL_READER_CONCEPTS.md
- docs/learning/ENGINEERING_JOURNAL.md
- docs/product/ROADMAP.md
- docs/quality/GMAIL_READABILITY_REPORT.md
- docs/quality/TEST_STRATEGY.md
- docs/quality/VERIFICATION.md
- docs/security/PRIVACY.md
- docs/security/SECURITY.md
- playwright.preview.config.ts
- src/domain/messageContent.ts
- src/features/inbox/MessageContent.tsx
- src/features/reader/ReaderBody.tsx
- src/features/reader/htmlToReadableText.ts
- src/features/reader/parseGmailContent.ts
- src/features/reader/readerLinks.ts
- src/features/reader/textQuality.ts
- src/tests/marketingFixture.ts
- src/tests/readability.test.ts
- src/tests/readabilityUi.test.tsx
- src/tests/readerMime.test.ts
