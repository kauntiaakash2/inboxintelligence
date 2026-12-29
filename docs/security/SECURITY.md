# Security design and current limits

## Phase 4D stale operations

A delayed broadcast is not a permission check. Tests suppress delivery during replacement, hold a writer and read from another tab. Subsequent reads, summaries and late settlement must fail by transactional checks. A previously returned JavaScript value can remain visible until its consumer clears it. Suspension can delay notifications and Web Lock release. Phase 4E must lock UI state on invalidation and revalidate on resume. Neither local partitioning nor timers defend against malicious same-origin code or deliberate clock manipulation.

## Phase 4C.3 historical boundary

Import sessions are separate from the workspace. Profile and continuity verification precede writer access. Session rotation aborts active requests. Revalidate grant, epoch, generation, retention and run at writes even if invalidation messages are missed. Reject obsolete responses. Progress contains aggregate numbers, states and timing only. Never forward request URLs, provider errors, cursors, message fields or permits to progress observers. A same-origin attacker or browser profile user can access local storage. Cross-tab locks coordinate activity and cannot establish mailbox ownership.

## Phase 4C.2 GET boundary

The session adapter captures the authorization version when constructed. It checks connected status, version, token clock and caller signal before dispatch, after response and decoding, before retry and before returning data. A stale 401 cannot invalidate a later grant. Only fixed Gmail paths and allowlisted IDs reach GET. Redirects are rejected, cookies omitted, referrers suppressed and caching disabled. Never log request URLs, authorization headers, IDs, cursors or provider errors. [Response bounds and retry policy](../architecture/SYNC_DESIGN.md#phase-4c2-request-contract) cover list and metadata. Identity shares the bounded JSON reader with its original 4 KiB limit. The FULL reader remains separate.

## Release audit — 2026-12-14

The [release review](../quality/PHASE_3B_FINALIZATION_REPORT.md) covers the allowlists, adversarial Chromium checks and lint-only advisories. Only the generated document enters srcdoc. Keep scripts and same-origin access disabled. The frame can open unsandboxed external tabs through validated links. Treat every destination as untrusted even with opener and referrer isolation. No production diagnostic callback is supplied.

**2026-12-13 formatted view update:** Supported email HTML is now rendered only after a strict parse5 allowlist serialization in an opaque sandboxed iframe. The frame has no script or same-origin permission. Its CSP denies network requests by default; the only optional exception is direct HTTPS image loading after an explicit per-message click. Links are limited to absolute HTTP(S) without credentials/control characters, open in a new tab only on a click, and carry `noopener noreferrer` and no-referrer. Stylesheet blocks and CSS resource URLs are dropped. This supersedes the historical text-only boundary below. Allowlist and sandbox/CSP are layered controls, not a guarantee of Gmail parity or complete protection against browser bugs, phishing destinations or image-host tracking after consent. CID/attachment images are unavailable. Synthetic Chromium network and navigation tests cover these paths; no real Gmail content was accessed.

Reader diagnostics are development-only, off by default and restricted to fixed counts/status/reason codes. They are available inside the active reader at narrow or wide widths. A button copies only a reconstructed numeric/enum allowlist after a click; a read-only field exposes the same approved JSON for manual selection when the Clipboard API is unavailable. No arbitrary MIME value, exception object, message content, URL, ID or token enters the record. The production hook cannot enable collection or supply a reporting callback; the UI is absent in production preview. Some helper code remains in the bundle, so absence of labels alone is not the security argument. Closing the reader clears application state, not a previously copied operating-system clipboard. Structural values can still reveal some information about a message, so share them deliberately and never save real-mail records in Git or logs. Same-origin script and extension risks remain.

## Threat model, assets and boundaries

Real message headers/bodies, sender profiles, corrections, OAuth access and future checkpoints are sensitive. Default mode is synthetic; Phase 2 can read a real metadata sample only after explicit user consent. Automated verification remains synthetic. Boundaries are untrusted mailbox input → normalized domain → React text nodes, browser code → installed dependencies, and browser token → allowlisted Google API. See THREAT_MODEL.md for STRIDE analysis.

## Authentication, access control and sessions

Gmail delegated authorization is implemented; separate SaaS authentication is not. Gmail authorization uses GIS with gmail.readonly and explicit owner approval for account setup. A public browser client has no client secret. Keep short-lived access tokens only in memory; no localStorage/IndexedDB/logs/URLs. Do not add refresh tokens to browser persistence. Clear token references on disconnect, require user-driven renewal, and treat expiration/revocation separately. Future SaaS login requires its own authenticated session, server-side tenant checks and secure credential storage; a Google API token is not a shared app-session strategy.

## Rendering and network surfaces

React escapes subject, sender, snippet and body as text. No dangerouslySetInnerHTML, attachment execution, embedded HTML, remote fonts, remote message images or tracking pixels. If HTML becomes essential, sanitize with a maintained allowlist sanitizer, strip active content/URLs/styles, isolate it and test adversarial payloads; never assume React sanitizes inserted HTML. Keep remote content blocked by default. CORS is enforced by the browser, not an authorization mechanism; never “fix” it with a public proxy or wildcard credentialed backend.

## CSP and deployment recommendations

Before deployment test a response-header CSP such as default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'. Current React charts use inline style attributes, so a strict style policy requires hashed/nonce strategy or eliminating dynamic style attributes; do not claim the example is production-ready unchanged. Vite development HMR has different allowances. GIS requires reviewed Google script/frame/connect hosts based on official guidance, never blanket *. Add nosniff, no-referrer and a restrictive Permissions-Policy; use HTTPS. Headers are planned, not configured on a host.

## Supply chain and dependencies

Commit package-lock.json and use npm ci; CI checks run on push/PR without secrets or deployment. Review dependency scripts, licenses and changes. Initial full audit reported 12 moderate development dependency findings rooted in minimatch GHSA-g3hv-75wg-m249 (glob-pattern amplification/DoS). The graph propagates through ESLint/typescript-eslint. npm suggests incompatible major downgrades and reports no complete fix for one plugin. No force fix or untested major override was applied. Limit tooling to trusted local source/config; monitor upstream patched compatible releases. See VERIFICATION.md for runtime audit result. A clean audit is not proof of security.

## Secrets, logging and error reporting

.env and token-file patterns are ignored; .env.example contains only public placeholders. VITE_ values are bundled and public. Instrumentation copies only name/time/source/opaque job ID/duration and caps memory. Never log email subjects/addresses/bodies, provider payloads, authorization headers, page tokens or access credentials. UI errors are generic and retryable. No external error reporter exists; future reporting must scrub in the browser before transfer, be opt-in and have retention limits. Structured future logs use codes and sanitized counts.

## Retention, deletion and backups

Current reload clears application session data; bundled fixtures remain static assets. Browser devtools and build/test artifacts can persist locally but contain only synthetic data. Before persistent personal-production use implement account-wide transactional deletion, export controls, cache retention and storage failure handling. Current disconnect/revocation guidance is implemented for session-only data. Browser/profile backup may contain local mail; no cloud backup by default. Use device encryption and an OS lock for local-device risk; the app cannot enforce either.

## Incident response

Stop affected processing, disconnect/revoke exposed credentials using verified account controls, preserve sanitized diagnostic IDs without copying mail, assess dependency/token/data impact, fix and verify, then notify affected users through an established private channel when applicable. Do not publish private exploit payloads or invent a contact address/SLA. No production incident service exists.

## Security verification checklist

- Validate malformed messages and duplicate IDs; test spoofed domain suffixes and conflicting rules.
- Verify text rendering with HTML-like content; no unexpected external network requests.
- Check keyboard dialog containment and safe retry errors.
- Run dependency audits and inspect Git diff for secrets before checkpoint.
- Before OAuth: test denied scope, popup failure, wrong account, expired/revoked tokens, API 401/403/429 and redacted errors.
- Before storage: test eviction, migration, account isolation and complete deletion.
- Before deployment: verify actual CSP/security headers, origin restrictions and dependency notices.

Unimplemented controls are not claimed as passed security tests. Prototype rules do not authenticate email senders.

## Phase 2 implemented security boundary

GIS is loaded only after Connect; Authorize is a separate explicit browser gesture. Only gmail.readonly is requested, previous scope inclusion is disabled, granted scopes are verified, and tokens stay in private memory. The adapter constructs fixed-origin GET requests beneath gmail.googleapis.com/gmail/v1/users/me/messages; caller-supplied URLs/methods are not accepted. Credentials are omitted, redirects rejected, referrers suppressed and request cache disabled. Requests have a 15-second timeout. List/get calls never request snippets, bodies or attachments. Browser network/devtools may still expose authorized data to the device user; do not capture/share real-account traces.

Runtime normalization validates IDs, internal dates, headers and labels. Invalid entries count as partial failures and do not render. Missing sender becomes Unknown sender with an empty address; it is not a fabricated mailbox. Same-origin React renders text only; classification evidence does not authenticate senders.

401 clears authorization; 403 stops safely; 429/5xx get at most three attempts with backoff/jitter and Retry-After. A requested wait over 30 seconds ends the interactive job rather than retrying early. Four metadata workers are bounded; aborts and source/session keys prevent obsolete results from appearing. One failed metadata record can be skipped with an explicit failure count; auth/rate/permission failures stop the job. No full coverage is claimed.

Disconnect clears live records/metrics and token references, cancels work and attempts GIS revocation. Remote revocation failure is visible. Canceling an unfinished chooser cannot guarantee removal of a later remote grant. Same-origin XSS and compromised GIS/dependencies remain token-exposure risks; in-memory storage narrows retention, not authority. Before deployment test actual CSP rules for accounts.google.com/gsi/client, GIS frames/connections and gmail.googleapis.com against Google's then-current guidance; no hosting policy was configured here.

Phase 2 added no npm dependencies and did not apply an unverified forced audit fix. The original audit is historical; the 2026-11-03 release review below records the refreshed result. Real-mail manual verification is pending; mocked checks are recorded in VERIFICATION.md.

Reconnect is blocked while a previous revoke is pending (bounded to ten seconds), preventing an old grant-revocation request racing a newly accepted authorization. Local live data is already cleared during that wait.

## Aggregate acceptance review — 2026-11-03

Session diagnostics expose only client timing, request-attempt/retry counters and a retained-live-result count. They do not record endpoints, headers, message IDs, sender/subject/body text, tokens or account identity, and have no external reporting endpoint. The owner's live measurement is recorded only as aggregates with owner-reported provenance. Actual browser/Google logs are not accessible through the unavailable connector and are not claimed audited.

A local file/history pattern scan found no credential literals or local-configuration value matches in inspected versioned file contents. Scan results and limits are in VERIFICATION.md. Standard configured Git author metadata is intentionally preserved and is outside the mailbox-PII/file-content claim. Ignoring .env.local and generated artifacts does not protect secrets already committed, so staged file contents are checked before the release checkpoint. The prior dependency advisories remain an open historical risk; no incompatible forced upgrade was applied.

The refreshed 2026-11-03 audit still reports 12 moderate development findings and zero known runtime findings; see the verification record for commands. A timed-out revocation can leave its remote outcome uncertain even after local clearing. If an old remote revoke completes after the confirmation deadline, a later grant may require explicit reauthorization; the client cannot guarantee remote request cancellation through GIS. No reliable production-background/offline behavior or security certification is claimed.

## Phase 3A preference trust boundary and review

The only new persistent surface is a small user-declared enum-only record in localStorage. PreferenceStore treats deserialized JSON as unknown, enforces an exact five-key allowlist, version 1, literal states, unique known arrays and category-subset constraints. It caps read length at 4096 characters, returns fresh canonical copies, and catches getter/read/write/delete/parse failures without exposing raw exceptions. Unknown versions fall back to defaults; reset removes only this key. Explicit migration tests are required before accepting another schema version. No arbitrary object is serialized and no free text or email-derived field is added.

Storage is synchronous and origin-scoped, not encrypted or authenticated. A local user/XSS/dependency can inspect or replace preferences; validation limits malformed input but cannot authenticate declared intent or defeat same-origin compromise. Browser-profile backups and eviction are still relevant. Invalid data is not interpolated into UI or logs. No new network call, dependency, OAuth scope or Gmail operation was introduced. Preferences remain outside GmailAuthorization/useMailbox and cannot carry an access token or mail record. Existing in-memory tokens still need all Phase 2 protections.

Security tests cover poisoned/unsupported JSON, unexpected fields, unavailable storage, reset preservation of unrelated keys, no sensitive fake Gmail fields in serialized preferences, no extra Gmail requests on save/reset and disconnect cleanup. These are bounded tests and static review, not proof that all device/browser threats are eliminated. Historical dependency advisories remain unresolved; no fresh audit result is claimed for Phase 3A.

## Inbox-workspace revision and future reader/send/AI gates

The earlier inbox-workspace revision added display controls/rows and an already-loaded text reading pane. Phase 3B subsequently added selected-only FULL retrieval as described below. Gmail remains fixed-origin GET with gmail.readonly, private memory tokens, sanitized errors and source cancellation. No attachment, write/send, active HTML insertion or external model was added. The original profile/goals allowlist is unchanged; the separate workspace key accepts four nonsensitive declared enums only, rejects unknown fields/versions and never serializes message/search/selection/token data.

Future full content broadens exposure even without a broader OAuth scope. Approve its data purpose, bounded MIME decoding, session-only retention, race/error handling and network blocking first. HTML requires maintained sanitization plus isolated rendering; no raw HTML/remote images become safe because they came through Google. Attachments/links need their own explicit controls. Sending requires a separately reviewed incremental scope/capability path and human-reviewed action; ambiguous POST outcomes must never trigger blind automatic retries.

AI transfer requires separate informed consent, provider/retention/cost review and fixed selected content. Sender-controlled instructions can cause injection/exfiltration; the first summarizer must have no tools or send authority and must validate output/evidence. See the dedicated architecture designs and THREAT_MODEL.md. These are future requirements, not controls claimed implemented or certified now.

## Phase 3B reader security review

Untrusted data flows through a separate GET-only content repository and bounded MIME adapter, then React text nodes or a reconstructed isolated Formatted document. Token scope/storage/lifetime and initial metadata sync are unchanged. Fetch is fixed to Gmail users/me with encoded validated message IDs, response-ID agreement, omitted credentials/referrer, no-store, redirect rejection and 15s deadlines. 401 invokes existing invalidation; other provider payloads are discarded. No send/modify/compose scope, write method, attachment endpoint, raw HTML insertion or model transfer is introduced.

Limits: 8 MiB streamed JSON, 1 MiB aggregate decoded text, 16 nesting levels, 200 parts, 100 headers per part, 8192-character header values, 1024-character filenames/references and 100 attachment entries. Validate types/depth/part count before body selection; strict canonical Base64URL, explicit fatal UTF/ASCII decoding, bounded joins. UTF-8/ASCII/UTF-16LE/BE and Windows-1252/ISO-8859-1 are supported; unknown encodings fail visibly. Supported HTML can be read in the isolated frame or as inert text; encrypted/unknown, missing/out-of-line bodies and file-only content have safe notices. Disposition/filename file parts are excluded even when inline bytes are present. No attachment download occurs; FULL may still transfer embedded file bytes within the response limit.

Selection/session guards plus AbortController prevent late work replacing a new message or restoring closed data. Close/switch/unmount and pagehide clear the active body; invalid auth/source state additionally clears reader metrics. Frozen allowlisted aggregate reporters reject unexpected event names and stale epochs. No body/subject/address/Gmail ID/filename appears in error strings, metrics, console or persistence. Body text is not added to search or analytics. Native modal behavior is checked in Chromium; JSDOM's local dialog stub only allows component content mounting.

Security checks use malicious synthetic text (script tags, event handlers, URLs, filename markup), malformed/canonical Base64URL, nested/oversized trees, response byte limits, ID mismatch, stalled streams, 401/403/404/429/5xx, aborts, stale results, no-write/network/storage assertions and source switching. Real Gmail, Google verification, a complete MIME implementation, formal penetration testing and secure heap erasure are not claimed. Same-origin XSS, malicious dependencies/extensions, device access and external provider/browser retention remain risks. Sanitized isolated HTML, attachment handling and persistent caching require independent reviews.

## Readability selection and destination review

MIME labels are not trusted readability signals. The replacement rule requires joint CSS/padding/tracking-link evidence outside fenced code, preserves source text and keeps genuine technical/plain messages unchanged. Structured extraction remains a detached parse5 tree; no raw HTML, CSS, DOM insertion, event-handler execution, external resources or active anchors are added. Original text can include malicious markup/URLs but is a React text node. Inline hidden-rule support is deliberately limited, not a CSS sandbox or semantic classifier.

Inspection accepts only explicit HTTP/HTTPS URLs without userinfo, ASCII controls/whitespace, relative bases or lengths beyond 8192 characters (including normalized form). Rejected schemes remain unavailable, not navigable. The list is capped at 200 unique entries with bounded labels; the text inspection list exposes no navigation action. Adjacent duplicate labels are removed narrowly and all original text remains inspectable. Destinations and quality/source metadata never enter metrics, logs, preferences or URL/history. Existing shared MIME/HTML limits and abort/session guards remain unchanged; original/derived text is not secure physical erasure. No additional scope, request path, dependency or host/security-header configuration is introduced.
