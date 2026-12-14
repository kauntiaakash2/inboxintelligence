# Implementation-based interview questions and answers

## Formatted reader (2026-12-13)

1. **Why is converting HTML to text insufficient for a full email reader?** It loses table structure, visual alignment, links and image placement. This project keeps a separate Formatted representation while retaining Readable and Original.
2. **Why place sanitized email HTML in an opaque sandboxed iframe?** The sender controls the content. The iframe prevents it from sharing the app origin or running scripts; a CSP further blocks resource loading. The serializer still removes risky elements and attributes before the frame sees them.
3. **How are MIME alternatives selected safely?** A usable HTML candidate is available as a visual option, but it becomes the default over clean plain text only when content overlap and explicit material facts are preserved. A synthetic regression caught an image-only HTML sibling displacing a valid plain body.
4. **Why block images by default?** Remote image URLs can identify when and where an email was opened. A user can explicitly load HTTPS images for the current message; unlike Gmail, this client does not proxy those requests.
5. **What can browser automation prove about email rendering?** Intercepted tests can prove synthetic table alignment, click-only links, blocked pre-consent images, script isolation and no Gmail writes. They cannot prove visual parity with Gmail or that a particular real message has a usable HTML part.

## Phase 3B finalization questions

1. **What does `multipart/alternative` mean?** It contains representations of the same message. We inspect candidates and choose a readable one; MIME order or type alone does not prove quality.
2. **How do Base64URL and charset decoding differ?** Base64URL reverses transfer encoding into bytes; a charset maps those bytes to characters. The reader validates both separately.
3. **Why separate metadata sync from FULL reads?** The inbox can index a bounded sample without transferring every body. A user selection explicitly triggers the additional read.
4. **Why not switch to HTML whenever plain contains CSS?** Technical emails can legitimately contain CSS. Our conservative rule protects them, while structural diagnostics help identify false negatives before changing it.
5. **How is email HTML rendered safely?** A detached parser extracts bounded text. React renders it as text nodes; scripts, styles, images, forms and active links are not mounted.
6. **Why use cancellation and a selection key?** Abort limits unnecessary work; the key rejects a late result that belongs to a previous message or authorization session.
7. **What does memory-only retention guarantee?** The app does not intentionally persist bodies and drops active references on lifecycle boundaries. It cannot guarantee physical erasure from browser or OS memory.
8. **Why are synthetic tests insufficient for release acceptance?** Fixtures test known contracts and regressions. The owner's actual failing MIME and extraction path can differ, so that message must pass an owner-operated check.

9. **Why a repository interface instead of calling Gmail in components?** EmailRepository.list returns normalized EmailMessage objects, so the same UI works with the mock source and a future validated Gmail adapter. Provider pagination/auth errors stay outside React rendering. The cost is one small abstraction with a clear replacement responsibility.

10. **Does TypeScript make API input safe?** No. Types disappear at runtime. MockEmailRepository validates unknown input for required fields, dates, labels, sender shape, optional body and duplicate IDs before returning typed messages. A future adapter must also enforce size limits and provider normalization.

11. **How does the classifier handle conflicting evidence?** It is an ordered decision list: first matching rule wins, so a Spam label takes precedence over a security-themed subject. Matching evidence is exposed in the reason and rule ID. This is deterministic behavior, not a learned model.

12. **What does 85% confidence mean here?** It means two configured evidence types matched: min(.95,.65+.10×2)=.85. It is not an 85% chance of correctness. Real confidence calibration would require independently labeled examples and evaluation.

13. **How do search and filters compose?** selectMessages trims and lowercases the query, searches sender name/address and subject/snippet, then combines that predicate with exact category and priority predicates using AND. Empty input matches all text; reset restores all 96 fixture messages. Tests cover conflicts and empty results.

14. **How are metrics protected from leaking mail?** Instrumentation constructs a new allowlisted event object instead of storing arbitrary input. No body, subject, sender address or token fields are accepted. Snapshots are copied; the buffer caps at 10,000. Synthetic and real sources are calculated separately. Caller-provided job IDs must remain opaque.

15. **Why isn't 93.75% demo avoidance a real performance result?** The fixture policy classifies 90 of 96 messages from metadata and flags six unknown messages. Full bodies are already bundled and no Gmail call occurs. To claim savings we need actual request/byte measurements against a full-fetch baseline with identical message coverage.

16. **Why native dialog and browser tests?** showModal provides modal semantics and focus containment; the app handles Escape/close and restores trigger focus. jsdom is not a substitute for actual modal behavior, so Playwright checks keyboard activation, focus, visibility and mobile layout in Chromium. This still is not a complete accessibility audit.

17. **How would resumable Gmail sync avoid duplicates or missing changes?** Use account+message ID unique keys, transactional page upserts/checkpoints and idempotent replay. Capture a history baseline before enumeration, replay changes afterward and reconcile periodically. Expired history 404 triggers full rescan. This is a documented future design, not implemented Phase 1 behavior.

18. **Why browser-first, and where would tokens live?** Static hosting and local processing suit one personal account and a low operating budget. The browser cannot hide a client secret or guarantee closed-app work. Implemented GIS access tokens stay only in memory, with explicit consent/reconnect; IndexedDB would hold minimized metadata and checkpoints, never long-lived browser credentials. SaaS/offline access requires a separate backend security design.

Practice each answer with the actual relevant function or ADR. Do not claim production users, accuracy, real-account Google acceptance or paid infrastructure experience from mocked milestones.

## Phase 2 questions grounded in the current implementation

11. **Why two buttons for Connect and Authorize?** Loading GIS is asynchronous and can consume the browser's transient user activation. The second explicit click calls requestAccessToken synchronously, avoiding silent authorization or popup dependence on an earlier gesture.
12. **Why is a frontend environment variable not a secret?** Vite compiles VITE_ values into downloadable code. The OAuth client ID identifies a public client; an embedded client secret would not remain confidential.
13. **How are granted scopes checked?** The callback first validates shape/scope, then uses hasGrantedAllScopes for gmail.readonly, with include_granted_scopes=false in the request. Missing permission causes no Gmail request.
14. **What if the browser sleeps through token expiry?** The service uses a timer and checks the expiry clock before every token use. A Gmail 401 also clears authorization; no hidden reconnect is attempted.
15. **How is the sample bounded?** Follow nextPageToken until 100 unique IDs or the list ends, request only METADATA, use four workers, and sort by internalDate. Always disclose excluded Spam/Trash and skipped failures.
16. **Why validate provider JSON?** Gmail carries sender-controlled headers, and TypeScript is erased at runtime. IDs, date strings, header shapes and labels must be validated before producing domain records.
17. **How do you handle 429 versus 403?** Retry 429/5xx at most three times with backoff/jitter and Retry-After. This version conservatively stops on 403 rather than parsing private error payloads or assuming every refusal is retryable.
18. **How do you prevent stale mailbox data after disconnect?** Abort the load, invalidate its source/session key and clear retained result state. Detail selection stores an ID/key, so it cannot retain a separate private message object. Late callbacks/results are ignored.
19. **Why block reconnect during revocation?** A delayed revoke can invalidate a newly issued token for the same app grant. Clear local state immediately and wait at most ten seconds for revocation before permitting a fresh flow.
20. **What did the tests actually prove?** They verified the implemented lifecycle, request shapes and UI with fake services, including negative cases. They did not prove real consent configuration, account eligibility, live Gmail behavior, accuracy or API savings.

## Phase 3A — five additional implementation questions

21. **Why isolate a controlled draft from applied preferences?** Back/Continue can retain selections while Skip discards an edit without changing saved presentation. Confirmation is the only point that validates, saves and applies; React render/effects do not persist data or authorize Gmail.
22. **Why validate localStorage when TypeScript already defines the schema?** Stored JSON can be malformed, obsolete or edited outside the app. Types are erased; exact runtime key/version/enum/array/subset validation returns a safe canonical object before use. Unsupported versions fall back without invented migrations.
23. **Why localStorage here but IndexedDB later?** One small enum-only record needs simple persistence. A mailbox cache needs asynchronous indexed access, account isolation and transactions for messages/checkpoints, plus retention/deletion decisions. Neither browser store defeats same-origin XSS.
24. **How do you personalize without changing classification or coverage?** Pure selectors copy/sort every record by existing priority bands, preferred category and date. Classification objects, discovery and all filter options remain intact. Tests compare IDs, identity and classifications and confirm preference edits create no Gmail requests.
25. **How do you evaluate optional onboarding responsibly?** Use synthetic tests for correctness and separately consented usability/outcome evidence. Future opt-in aggregate completion/skip metrics need explicit denominators; skipping is legitimate and not failure. No profile/goal values need enter telemetry, and no activation or benefit is claimed from test results.

Code walkthrough and alternatives: [Phase 3A concepts](PHASE3A_CONCEPTS.md).

## Unified design — five implementation questions

26. **Why semantic tokens instead of reusable hex constants?** Intent-based names distinguish actions, secondary text, warning states and control boundaries. CSS variables and Tailwind aliases share one source; the same change updates landing/dashboard/onboarding without rewriting business logic.
27. **Why near-black text on lime?** Brand preference does not guarantee contrast. Normal text needs 4.5:1; near-black/lime passes the tested pair while white/lime does not. Real controls use brighter boundary tokens and visible focus, with words/checked state rather than hue alone.
28. **How does the public preview avoid private mail?** It accepts no connected state and uses only bundled synthetic fixtures with pure classify/summarize. The public entry does not mount auth/mailbox hooks. Browser tests navigate from intercepted live state to / and assert private fixture content is absent.
29. **Why use the History API instead of a routing library?** Four fixed workspace paths need only mapping, pushState and popstate while retaining the mounted app. A framework becomes useful for a larger nested/data-routing graph. Trade-offs are explicit host fallback, recovery/status handling and no URL filter serialization.
30. **How did you preserve onboarding while redesigning it?** Domain preferences, mappings, priority sorting, hook, storage validation/schema and wizard logic have no diff. Existing tests remain and new styles consume shared tokens. Browser checks exercise skip/return/reset/restart, keyboard behavior and saved preferences while fake Gmail stays connected.

Licensing follow-up: a free reference is not unrestricted asset ownership; document actual terms and independent provenance. See [design lessons](DESIGN_SYSTEM_CONCEPTS.md) and [adaptation note](../design/CLARIO_ADAPTATION.md).

## Email workspace and future capabilities

31. **Why inbox-first?** It aligns default task entry with message finding/reading and makes analytics contextual. Published/official patterns inform the hypothesis, while only a comparative usability study can establish benefit for our users. Overview remains selectable.
32. **How do qualitative and quantitative findings differ?** Observations/interviews explain a problem; success/time/error counts describe it under a defined protocol. Anecdotes and tiny samples do not establish population preference or causation.
33. **How would you test this design with users?** Counterbalance baseline/revised synthetic builds, use equivalent tasks, record unaided success/effort/errors/privacy comprehension and retain failures; recruit voluntarily and report no results before collection.
34. **Why isn't a message body just payload.body.data?** MIME can nest mixed/alternative/related parts with charsets, encoded bytes and out-of-line references. A future adapter must validate bounds and choose the correct text, not concatenate attachments or duplicate alternatives.
35. **How do message and thread IDs differ?** One identifies a Gmail message, the other a provider conversation; RFC Message-ID is another namespace. Subject alone is insufficient, and reading a full thread can widen sample coverage.
36. **What is incremental authorization?** Request additional capability only when explicitly enabled and verify the granted scope/account; denial preserves existing functionality. The current app still requests only gmail.readonly.
37. **How would safe HTML reading work?** Start with plain text; separately approve maintained sanitization, isolated rendering, strict resource blocking and explicit validated link/file handling. Neither React nor provider delivery makes raw HTML safe.
38. **Why not automatically retry a failed send?** A timeout can occur after provider acceptance. An in-flight guard stops double clicks but does not guarantee server idempotency; show an unknown outcome and require reconciliation before deliberate retry.
39. **Why can't we reuse native Gemini summaries through Gmail API?** Native Gmail UI features and account eligibility are separate from the consulted Message API contract, which exposes no such summary field. Our future model integration needs its own consent, quality, cost and evidence design.
40. **What is email prompt injection?** Attacker-authored text can try to override model instructions or exfiltrate other data. Fix the approved input set, deny tool/action authority, validate outputs/evidence and evaluate adversarial cases; delimiters alone are insufficient.

[Workspace concepts](EMAIL_WORKSPACE_CONCEPTS.md) connects these answers to actual code and clearly planned API/model designs.

## Workspace simplification questions

1. **Why disclose filters instead of deleting them?** Progressive disclosure removes repeated choices from the resting view while retaining the same selector function; an active-filter indication and labeled form maintain discoverability. It adds one interaction, which needs user evaluation.
2. **Why use native dialog for mobile navigation?** It provides browser modal/inert/focus containment. React owns open state; effect cleanup closes it and restores focus. Escape/backdrop/destination paths still need real-browser tests.
3. **How can a collapsed sidebar fail despite a passing click test?** A CSS class can change while legacy fixed main width leaves a blank area. Our regression compares actual row width before/after and checks reload state.
4. **How do you migrate UI settings safely?** Validate an exact legacy allowlist, retain old enum choices, add a safe sidebar default in memory, and write only on explicit save. Never expand the onboarding record or serialize private runtime state.
5. **What did tests fail to prove?** Chromium checks demonstrate specific navigation, search, focus, contrast and source-state behavior with synthetic fixtures. They do not prove productivity, screen-reader compatibility, cross-browser support or owner visual acceptance.

## Phase 3B reader questions and answers

1. **Why separate metadata sync from FULL retrieval?** The inbox needs headers/labels for indexing and classification; the active reader needs content only on explicit selection. Separate repositories keep retrieval depth and retention independently testable, without new Gmail permissions or writes.
2. **Why does Base64URL decoding not finish text decoding?** It yields bytes, not Unicode text. We then apply a supported charset with fatal TextDecoder validation. Alphabet, canonical padding/bits and byte limits are checked before allocation; unsupported legacy encodings fail visibly.
3. **How do MIME multipart types change selection?** Alternative represents different versions of one body, mixed contains separate sections, and related associates a root with resources. We select plain text, preserve mixed section order and keep files/resources out of the body; bounds prevent recursive amplification.
4. **How do you stop an old response overwriting a new message?** Abort the old operation, check the signal again after transfer/parsing and match the active selection/session/retry key before exposing state. A same-row guard and app-owned hook deduplicate the active read through layout changes; close clears and reopen refetches.
5. **What does memory-only privacy guarantee?** The app writes no body/headers/files to storage, URL/history, logs or metrics, and drops active references on lifecycle boundaries. It cannot promise physical heap erasure or control browser/devtools/extension/OS recordings. Numeric, epoch-scoped reader counters remain separate from synthetic sync metrics.
