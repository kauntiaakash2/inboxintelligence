# Gmail message reader — Phase 3B and HTML fallback

**Conversations (R2).** `loadConversation` makes two GETs after a click: the thread ID, then METADATA for its messages, keeping the newest 100 plus the opened one. `useConversation` holds one thread in memory and drops it when the selection leaves it. Bodies still go through the one-message reader.

## Release boundary — 2026-12-14

The owner reported 22/22 passing checks on the original Coursera message across Formatted, Readable and Original. This clears the single-message functional gate. Earlier failures are historical. No general Gmail parity or accessibility certification follows from this result.

Each generated frame document is checked as UTF-8 including the fixed wrapper before retention. The 2 MiB ceiling applies per representation before adding the trusted theme attribute. The 20,000-node and depth-100 serialization checks run after parse5 builds its tree. They do not bound all temporary allocation. A mixed container is additive. When a visual section has separate visible text siblings, the reader defaults to combined Readable with an optional partial Formatted view. Original preserves selected decoded sections with two newlines between mixed sections. The earlier text-only design below is historical.

## Isolated Formatted view

The earlier sections below describe the historical plain-text milestone. The current reader also offers **Formatted** for a usable inline `text/html` part. `parseGmailContent` still validates and decodes bounded Gmail FULL payloads. `formatEmailHtml` walks the detached parse5 tree, emits only allowlisted layout/text tags and narrowly validated presentation attributes and inline CSS, and constructs two sanitized documents in active message memory: one with remote images replaced by alt-text placeholders and one with HTTPS images. It drops scripts, forms, frames, stylesheet blocks, hidden preheaders, tracking pixels identified by 1–2px dimensions, CSS resource URLs and unsupported URL schemes. Alignment attributes, table relationships, headings, paragraphs, prices, dates and text survive in synthetic cases. The browser renders the sanitized document in an opaque-origin iframe with `sandbox="allow-popups allow-popups-to-escape-sandbox"`, no scripts or same-origin grant, no referrer, and an internal CSP denying all network/resource types except inline styles and, after explicit consent, HTTPS images. Validated HTTP(S) anchors open only on user click in a separate tab with `noopener noreferrer`.

Readable remains extracted inert text; Original remains the exact decoded selected MIME text. For a clean plain/HTML alternative, the HTML view is available, but becomes the default only when structural term overlap and the existing material-fact gate pass. If the HTML alternative may omit a price, date or condition, Readable remains the default and Formatted warns before the user relies on it. For HTML-only and already selected compatible HTML alternatives, Formatted is the default. The app never renders untrusted markup in its own DOM or adds an HTML source to the mailbox index, search, URL, storage, diagnostics or telemetry. Closing/switching/disconnecting drops the active representation with the same reader lifecycle.

Generated sanitized documents are separately capped at 2 MiB each because HTML escaping can expand a bounded source. If the cap is exceeded, the reader reports a bounded error instead of retaining an unbounded frame document.

**Compatibility boundary:** This is an approximation of an email's HTML layout, not Gmail pixel parity. Gmail has its own rendering, image proxy, CSS support and conversation presentation. Class-based `<style>` rules are intentionally dropped, so some branded layouts differ. Remote images may not load until explicitly permitted, and CID/attachment/data images are unavailable because this milestone does not retrieve or embed attachment bytes. Unsupported charsets, encrypted messages, out-of-line bodies and some nested/mixed representations remain limitations. The opaque frame scrolls independently; it cannot be automatically height-measured without weakening isolation. The owner has since confirmed 22/22 checks. See the current finalization report and synthetic browser tests.

**Historical investigation (2026-12-08):** Owner retest failed for seven Readable-content criteria after the prior synthetic repair. The actual MIME/selection boundary is still unknown. Diagnostic JSON is now selectable inside the reader without the Clipboard API, and a fixed development version marker helps identify the served UI. A synthetic source-review finding showed that the all-three contamination branch could choose HTML despite missing explicit price/date/legal facts; selection now requires structural vocabulary overlap plus a bounded material-fact preservation gate. This gate is conservative and cannot establish semantic equivalence or real-message compatibility. The older dated notes below are historical.

**Historical observation (2026-12-08):** An owner-authorized independent run confirmed the original marketing message still fails Readable acceptance. Its precise MIME/selection cause remains unverified. The development-only structural record now lives inside either reader layout, is off by default and copies only bounded counts/enums on explicit action. Synthetic reproductions justified a narrower additional presentation-residue path; the real message has not been retested. See [finalization review](../quality/PHASE_3B_FINALIZATION_REPORT.md). The historical November and December 7 design notes below describe earlier decision stages; this current note supersedes their selection/diagnostic status where they differ.

Implemented 2026-11-08 on feat/gmail-message-reader. Verification evidence and open limits are in [VERIFICATION](../quality/VERIFICATION.md). Real Gmail has not been accessed by the agent. The original plain-text reader is extended with a conservative HTML-to-text fallback. Rich HTML display, threads, attachment downloads and caching remain future work.

## API and boundaries

Inbox synchronization remains unchanged: users.messages.list plus bounded METADATA gets for up to 100 messages, excluding Spam/Trash. Selecting one live domain message separately invokes GmailMessageContentRepository.getContent(id, signal). It uses GET /gmail/v1/users/me/messages/{encodedId}?format=full&fields=id,threadId,payload. The ID must match the existing restricted syntax; the response ID must match the request. The fixed users/me path uses the authorized account. Google enforces mailbox ownership; the UI only selects already-loaded records. No user-supplied account URL, scope change, attachment/thread call or write endpoint is added.

The existing private in-memory token accessor supplies a token per attempt and verifies validity again after reading the response. 401 calls the existing invalidation path; expiration/disconnect clears the source and selection. No silent authorization or token persistence. Fetch uses no-store, omit credentials, error on redirect, no-referrer and a combined parent/deadline AbortSignal. No server, new library or paid service is involved.

```mermaid
flowchart LR
  Row[Explicit live selection] --> App[App owns active message]
  App --> Hook[useMessageReader: active key and cancellation]
  Hook --> Repo[GmailMessageContentRepository]
  Auth[Existing memory token accessor] --> Repo
  Repo --> Google[GET message FULL]
  Google --> Bound[Stream size cap and JSON validation]
  Bound --> MIME[Bounded MIME traversal and Base64URL decoding]
  MIME --> Domain[MessageContent: text, recipients, attachment metadata, notices]
  Domain --> UI[Shared ReaderBody in dialog or pane]
  Close[Close, switch, expiry, disconnect, pagehide or unmount] --> Abort[Abort and discard content]
  Abort --> Hook
```

React components receive the domain result, not raw MIME or fetch clients. EmailMessage remains the metadata/classification contract; live bodies are never attached to the indexed collection, passed to classifiers or included in analytics/search. Mock mode continues to render its existing fixture content without FULL requests.

## Limits and failure policy

| Resource                          | Enforced limit                                   | Implementation                                                                                      |
| --------------------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Response JSON bytes               | 8 MiB                                            | Check advertised length and count streamed bytes before joining/JSON.parse; abort/cancel over limit |
| Decoded selected text bytes       | 1 MiB in aggregate                               | Estimate before Base64URL allocation; decrement shared traversal budget; never silently truncate    |
| MIME nesting                      | 16 child levels, root depth 0                    | Validate recursively before selection                                                               |
| MIME parts                        | 200 including root                               | Count every validated part, including discarded alternatives/resources                              |
| Headers                           | 100 per part; names 128 chars; values 8192 chars | Runtime type/length guards; first named header retained                                             |
| Filenames / attachment references | 1024 chars                                       | Metadata only; no filename-based URL/action                                                         |
| Attachment entries                | 100                                              | Bound metadata list                                                                                 |
| API ID                            | 1–128 ASCII letters/digits/underscore/hyphen     | Validate before dispatch; URL encode                                                                |
| Attempts                          | 3 per retrieval                                  | Retry network fetch failures, 429 and 5xx only; backoff 1s/2s, honor Retry-After up to 30s          |
| Attempt deadline                  | 15s including body read                          | Combined timeout/selection signal; cancel stalled stream                                            |

JSON transport bounds are not exact total JavaScript heap or wire-byte guarantees: parsing temporarily creates byte buffers, strings and objects, and browser/network layers have their own buffering. The selected text cap excludes small join separators. A limit violation rejects the body rather than displaying it as complete. No unlimited automatic retry loop. Explicit Retry starts another bounded operation; no authorization popup is opened by retry.

403 (including quota errors returned as 403), 404, invalid JSON/MIME/encoding and size failures stop for explicit recovery. Provider error bodies are discarded, never displayed or logged. A transport failure while reading an already-started body uses explicit retry rather than automatic stream replay. Retry counts include actual additional fetch attempts, not scheduled/cancelled waits. Long Retry-After stops instead of violating the provider's delay.

## MIME policy

parseGmailContent consumes Google's parsed MessagePart tree, not RAW RFC822 bytes. Base64URL is Gmail's transport encoding: validate URL alphabet, legal padding and canonical unused bits, decode to bytes, then decode character encoding with TextDecoder fatal mode. Do not apply another Content-Transfer-Encoding decode to Gmail-normalized data. Raw RFC822, arbitrary transfer encodings and a complete MIME parameter/header grammar are outside this implementation.

- text/plain: decode body.data, preserve line breaks; UTF-8 is the explicit default if charset is absent. Support UTF-8/utf8, ASCII/us-ascii (reject high bytes), UTF-16LE and UTF-16BE. Windows-1252 and ISO-8859-1 are decoded explicitly; other declared charsets and ambiguous UTF-16 are rejected with a safe encoding error. No replacement-character fallback or regex HTML stripping.
- multipart/alternative: prefer genuine readable inline plain text regardless of part order. Empty/formatting-only plain text or the narrow contamination case below can use a usable HTML-derived alternative. HTML is decoded only after direct plain siblings so it cannot exhaust the shared body-byte budget first. Out-of-line text remains unavailable.
- multipart/mixed: preserve selected plain-text part order with blank lines. If additional unsupported body parts exist, show Partial readable content and specific notices.
- multipart/related: use the declared start Content-ID root when present, otherwise the first part. Resource parts are not concatenated into the body. Missing root is disclosed. Inline images/CID references are not rendered.
- Files: filename, filename disposition parameter, attachment disposition or a non-text/non-multipart media type marks a file part. Even inline text-file bytes are excluded from the body. List only validated filename (or Unnamed attachment), media type and optional size; do not expose attachment IDs or data.
- body.attachmentId: the readable body itself can be out-of-line. This milestone does not call attachments.get, so show a specific unsupported notice. A file-only message has a distinct attachment-only notice. Missing data differs from an explicitly empty body.
- HTML-only content is converted to readable inert text with parse5. Signed/encrypted/unknown MIME, message/rfc822 attachment content and unsupported encodings are not rendered/decrypted. Attachment filenames and recipient headers remain untrusted text. RFC2047 encoded-word, RFC2231 filename/address decoding and full RFC address parsing are not implemented; To/Cc/Bcc display the first bounded header string when present. Sender/subject/date still come from the validated metadata shell.

**Attachment-transfer limitation:** FULL can include inline file-part data inside the returned payload. There is no attachment-download request, decoding, preview or execution, but zero attachment bytes on the wire cannot be guaranteed. Those fields are discarded by parsing; the 8 MiB response bound still applies. Separate attachment-body retrieval, even when it is the only readable text, is unsupported. No thread expansion or claim of full-mailbox coverage.

## Rendering and interaction

ReaderBody uses normal React text children with pre-wrap and word wrapping. HTML is parsed as a detached parse5 tree, never inserted into the browser DOM. The extractor discards head/style/script blocks, forms/frames/media, hidden content and pixels; meaningful image alt/CTA text is retained as text only. Paragraph/list/table structure is preserved. Anchor labels are text; destinations require explicit inert inspection. There is no blanket long-URL replacement in prose/code. No HTML sink, autolink, image, iframe, sanitizer or remote-resource loader exists. Selecting does not mark read or modify labels. The metadata shell and classification explanation remain visible while content loads. Loading is indeterminate, Close cancels, errors offer a single Retry action, and empty/partial/unsupported states are explicit. Wide selected-only reading pane and the shared native dialog are preserved; mobile dialog fills the screen. No duplicate navigation or compose/reply/forward control.

## Lifecycle and retention

useMessageReader owns one active result keyed by selected ID, source/session and retry revision. Same-row selection is deduplicated; rerenders/density changes/pane-to-dialog resizing keep the same request/result. No historical or reopen cache: closing clears and reopening refetches. Source refresh, navigation away, selection change, disconnect, invalid token and unmount abort/discard; responses check the abort signal before updating state. A discarded StrictMode effect cannot dispatch a fetch because dispatch is deferred one microtask and checked again.

App clears selection/content synchronously on pagehide to reduce back/forward-cache restoration of an active body. App-ending unmount cleanup aborts; returning to an old Inbox selection can start a fresh read only if a selected view is restored through explicit navigation. No body enters URL/history, browser stores, metric events, console/error logs or telemetry. Browser garbage collection, network/devtools recordings, extensions, same-origin compromise, OS memory/swap and browser screenshots are outside secure-erasure guarantees. A memory-only implementation is not cryptographic deletion. No separate sign-out feature exists; the current disconnect/invalidation paths end the live grant state.

## Measurements

ReaderInstrumentation retains frozen allowlisted aggregate numeric snapshots only: actual full-message attempts, retries, successful validated retrievals, failures, cancellations, unsupported/partial-result count, total and last duration. Durations use performance.now from start through transfer/validation/parsing/backoff. A supported empty or unsupported response can still be a successful validated retrieval; unsupported is a subset. Abort is separate from failure. A new/invalidated authorization resets counters and invalidates late metric callbacks. Close retains aggregate session diagnostics but clears content. No IDs, headers, subjects, text, filenames, tokens, error payloads or recipient data are accepted.

These counters are separate from inbox-sync and simulated adaptive-processing metrics. They establish neither classification improvement nor API savings, cost or real-Gmail latency. Automated timings are measured against intercepted synthetic responses; actual Gmail timings remain unmeasured.

## Sources checked 2026-11-08

- [Google users.messages.get](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/get): GET, format, users/me and accepted authorization scopes.
- [Google Message and MessagePart](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages): parsed payload, headers and recursive parts.
- [Google MessagePartBody](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages.attachments): data, size and out-of-line attachmentId.
- [Google error handling](https://developers.google.com/workspace/gmail/api/guides/handle-errors): response classes and retry guidance. Our narrower retry policy is stated above.
- [RFC 2046](https://www.rfc-editor.org/rfc/rfc2046): multipart/media semantics; this is a bounded subset, not a full standards-compliance claim.

Future separately scoped work: broader charset/header compatibility, approved out-of-line text retrieval, conversation coverage, attachment downloads, isolated sanitized rich HTML and durable caching. Sending and AI still require independent product/security/consent decisions.

## 2026-12-08 — responsive diagnostics and bounded candidate quality

The first diagnostic control lived outside the native reader dialog and was inaccessible under its modal focus containment below the 1100px split threshold. ReaderBody now renders the disclosure within its active pane or dialog. Enabling it while a message is open intentionally refetches that message to collect one current structural record; closing, switching or disconnecting clears it. The clipboard serializer constructs an exact literal with bounded numeric values and predefined enums. Production App passes no diagnostic callback, the hook cannot turn on its gate, and the repository/parser create no diagnostic record without that callback. Some structural helper code remains in the production bundle but the collection path is inactive.

The original three-signal rule still applies for its established case. A second strong-residue path requires at least two presentation CSS rules anchored at the start of plain text and 128 invisible padding characters outside fenced code. A decoded HTML alternative is chosen only if extraction is valid, yields 30+ characters and shares three substantive terms with conservatively cleaned plain text. This limits the chance of selecting an unrelated alternative. When no valid matching HTML exists, Readable can suppress only the anchored CSS and large format-only padding. Two long query URLs are compacted to inert host labels only if together they dominate the remaining visible text by more than 2:1. Original preserves every decoded character. Invalid or over-limit HTML extraction falls back to original plain with a limitation notice rather than treating a partial extraction as complete.

Synthetic fixtures prove the old false negative for unrecognized tracking query keys and plain-only contamination. They also protect code, ordinary URLs and multilingual formatting from broad stripping. This does not prove the owner-reported Coursera message uses this path. The active structural record is needed to locate its actual candidate and selection boundary in the next owner-operated test.

## 2026-11-09 — reversible selection and extraction repair

A MIME type declares representation, not readability. The previous selector returned any available plain part before HTML could run. Synthetic marketing MIME reproduces CSS declarations, invisible padding, repeated labels and tracking URLs bypassing the HTML-only repair. The actual Coursera message was not read; its MIME shape remains unverified.

plainTextEvidence is a conservative deterministic view-selection gate. Outside fenced code, require all three: (1) at least two class/ID selector CSS blocks with at least two recognized style declarations each; (2) a run of at least 64 padding/format/space characters containing at least 64 invisible format characters; (3) at least two URLs of 160+ characters carrying an explicit tracking-shaped query key (utm_*, tracking_id, click_id, token or redirect). No single CSS example, invisible character or ordinary URL is enough. This is not a learned classifier or a proven detector of every marketing template.

Prefer valid visible plain text unless all signals hold. Search plain and HTML alternatives through related/mixed wrappers separately. Use HTML only if extraction produces visible text within the shared decoded budget. Empty/format-only plain uses HTML without a contamination claim. If an optional HTML decode/extraction fails safely while plain already exists, retain that plain part with a safe notice; structural MIME validation still fails closed. Plain Base64/charset failures are not redefined as formatting contamination. If no usable HTML exists, do not destructively strip plaintext. No received MIME object is modified.

The existing parse5 dependency now parses a document context so head content is excluded structurally. A bounded writer records paragraph/heading breaks, ordered/bullet lists and row/cell boundaries, suppresses empty layout padding and preserves pre/code indentation. ZWJ/ZWNJ within words and emoji remain; formatting-only nodes and nonsemantic break marks outside literal code are cleaned without NFKC or global language-shaping removal. Explicit hidden attributes and common inline visibility rules are recognized. Head CSS is not a full computed-style engine; class-based visibility, CSS cascade, responsive copies and complex visual tables remain limitations. Adjacent identical anchor labels with the same raw target are suppressed only when no meaningful text intervenes. Nonadjacent actions, differing targets, prices/dates and legal/unsubscribe text remain.

MessageContent.presentation holds decoded originalText/originalFormat, readableSource, a static reason and bounded ReadableLink entries. Original chooses the plain source when present, even if Readable uses HTML; otherwise it is decoded HTML source. Mixed body sections preserve their individual decoded text joined with blank-line boundaries. It is not RAW RFC822 or a second MIME API call. All strings stay in the existing active-memory lifetime; mode state stores only an enum and resets with message selection/loading/unmount. No stored preference format changes.

HTTP/HTTPS destinations are parsed without a base URL, must contain no ASCII whitespace/control characters or userinfo and fit 8192 characters both before and after canonicalization. Other schemes, relative/invalid/overlong targets produce an unavailable/blocked destination. At most 200 unique label/destination inspection entries; labels are bounded to 512 displayed characters. Exceeding the entry bound rejects the optional HTML candidate (or the HTML-only read) rather than retaining an unbounded list. Destinations remain text, with no href/Open action, navigation, fetch or side effect. Only a long bare URL used as an HTML anchor label is compacted to a destination-host label; prose/code URLs are retained. Original retains the actual source.

Existing 8 MiB response, 1 MiB shared decoded-byte, depth 16/200 MIME-part, 20,000 HTML-node/depth 100, cancellation, no-store, scope and metric protections remain. Extracted HTML text is additionally capped at 1 MiB characters. Parsed trees, original/readable strings and bounded URL metadata create overhead; this is not an exact heap cap or secure-erasure guarantee. Turning an email into text does not authenticate its sender, claims or destinations.

## Proposed separate milestone: Formatted email mode

Formatted is **planned, not implemented in Phase 3B**. It would join Readable and Original only after an independent product, privacy and security review. The design must sanitize an explicitly retrieved HTML part with a maintained allowlist, then render it in an isolated sandbox with a restrictive CSP. Scripts, forms, frames, styles that escape the sandbox, active URLs and browser navigation must remain blocked. Remote images, fonts and tracking pixels must be blocked by default; any image-loading control needs separate informed consent and a clear disclosure that a remote sender may learn the viewer's address or activity. Links require validated destinations and an explicit user action with safety context. The milestone must test hostile MIME/HTML, CSP behavior, sandbox escapes, tracking requests, attachment references, keyboard/screen-reader use and safe fallback to Readable/Original. It must not inherit acceptance from this plain-text reader.
