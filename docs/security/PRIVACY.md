# Privacy notice and data minimization

## What leaves your device when you read

Opening a message requests its content from Google. Show conversation requests the senders, dates, labels and subjects in that thread, which stay in memory until you close the message. Clicking a Formatted link opens an external site. Choosing to load remote images sends direct requests to image hosts for that message. These actions can disclose your IP, timing and tracking parameters even without a referrer. The browser may keep history, cache or clipboard data independently. Closing the message drops the app’s active content and image permission. It cannot recall external requests or clear your clipboard.

**2026-12-13 formatted view:** The application now keeps a sanitized HTML representation in active reader memory for supported messages; it is never persisted or sent to a telemetry service. External HTTPS images are blocked by default. If a user explicitly chooses **Load remote images for this message**, the browser requests those image URLs directly from their hosts, which may reveal IP address, timing and URL tracking identifiers. This is different from Gmail's image proxy. The choice lasts only while that message remains open; a later opening starts blocked again. Clicking a validated link opens its destination separately and may also disclose user information to that site. No attachment/CID image bytes are requested. The older text-only descriptions below are historical and do not supersede this note.

An optional local-development reader disclosure inside the active pane or dialog shows fixed structural counts/enums for the active message. It starts off, stays in memory, clears with reader or authorization state, and cannot collect through the production app callback path. The approved JSON is displayed in a read-only selectable field for manual copy if the Clipboard API fails; the button also copies only a rebuilt strict allowlist after an explicit click. It includes no body, header value, address, ID, destination or raw error. Closing clears the app record but does not erase text already copied to the operating-system clipboard. The owner controls any manual sharing; the application does not transmit or persist these records. An independent owner-authorized acceptance session captured a real-message screenshot outside this repository; it was not used as a fixture or evidence here. Avoid real-mail screenshots and browser traces in future acceptance.

## Current prototype

The app loads 96 generated messages with reserved `.example` addresses. It stores messages, selected view/filter state and bounded diagnostic events in browser session memory. It does not connect Gmail until explicit Connect/Authorize actions. Neither mode persists messages in a database, contacts an AI provider, sends telemetry, or automatically loads remote email images before consent. Development/build tools download packages when installed; that is distinct from the running application's data flow.

Demo sender identities are synthetic. Live Gmail contains personal data. Search stays local. Reloading drops session state, though fixture data remains part of the static bundle. The local development server receives asset requests and does not receive an uploaded mailbox.

## Implemented Google integration; live observations recorded separately

After explicit consent, browser requests go directly to approved Google endpoints using the user's access token; Google sees API requests, account authorization and requested message IDs. Inbox synchronization retrieves IDs, labels, sender/subject/date headers and internalDate. Opening a live message separately retrieves FULL payload for bounded formatted and text reading and available recipient/attachment metadata. It never requests snippets or a separate attachment download. FULL can already carry inline file bytes; discarded file data may therefore be transferred. Metadata is still sensitive. Bodies/attachments are not required by default. Scope and coverage must be explained before import. No Gmail password or browser client secret is ever required.

## Optional local mailbox storage

By default, Gmail data stays in the page session. Nothing about your mailbox is saved unless you choose **Settings > Review local storage > Allow local storage**. Leave it off on shared or managed devices.

**What is saved.** Turning storage on saves a consent record in this browser: a digest derived from your Gmail address, consent and expiry dates, your import limit and import progress. The digest is not reversible by design, but someone who guesses your address can confirm it. Turning storage on does not import anything.

**Importing.** Choosing **Start import** saves message IDs, sender names and addresses, subjects, dates, supported labels, import progress including pagination tokens, and Gmail’s change marker, which lets later checks ask only for changes. It covers your newest messages up to the limit you chose, at most 5,000, and skips Spam and Trash. Subjects can reveal sensitive information. Snippets, recipients, bodies, attachments, OAuth credentials, diagnostic records and inferred profiles are never saved.

An import runs only while the page is open. Leaving the page or going offline pauses it, and nothing resumes until you choose **Resume import**. **Cancel import** stops for good and keeps the messages already saved. Use the deletion controls below to remove them.

**Verification.** Turning storage on, or unlocking it later, asks Google for the signed-in address. If indexed messages exist, the app also checks up to three of them. A changed address or missing message can prevent access.

**Showing saved messages.** Choosing **Unlock existing cache** loads any saved messages into page memory beside the live sample. It does not request message bodies. Locking, disconnecting, deleting or expiry removes them from the page. Leaving the page hides them until the mailbox storage is checked again.

**Your category changes.** Changing a category or priority saves the message ID or sender address with your choice, only while storage is unlocked. Otherwise the choice lasts until you reload. It never changes Gmail. It is deleted with the cache. Sender patterns are worked out from loaded mail and never stored.

**Sending.** Off unless the build turns it on. The message you review goes to Google only when you choose Send. The draft and the sending permission stay in memory and end with the session.

**Retention.** Access ends 30 days after you turn storage on or renew it. Renewal is always manual. Expired data is removed when the app next runs, not while it is closed.

**Locking and deletion.** These actions are separate, and each reports its own result:

- **Disconnect only** and **Lock cache** keep stored data on the device, locked until you verify the mailbox again.
- **Clear current cache** deletes the current mailbox's stored data. **Disconnect and delete** also disconnects, even if deletion fails.
- **Clear all mailbox data** deletes stored data for every mailbox in this browser. It works when you are disconnected.
- **Revoke Google access** asks Google to withdraw permission. It does not delete local data. The Disconnect button in the source menu also requests revocation and locks local storage.

Deletion does not change Gmail or your saved preferences. If deletion fails, records may remain and the app says so. Browser backups, shared profiles and same-origin scripts can expose stored data. Local deletion cannot guarantee physical erasure. There is no export control.

This storage has been tested with synthetic accounts only.

## External transfer policy

No private message content goes to external AI services. A future integration requires a separate explicit informed consent step covering provider, exact fields, purpose, retention, cost and opt-out; default remains disabled. Anonymous-looking metadata can still identify a person. No raw content in error reports, metrics or support tickets. Any external telemetry requires opt-in and content-free allowlists.

## Future multi-user implications

Hosted account records, refresh-token custody, tenant isolation, deletion/export obligations, region/retention commitments and Google user-data requirements change the privacy boundary. Do not infer compliance from local-only architecture. Revisit this notice and obtain owner approval before collecting real user data or publishing the product.

## Phase 2 source and retention controls

Live charts cover only successfully loaded records among the newest up to 100 selected IDs, excluding Spam/Trash. They do not claim complete mailbox coverage or independently measured accuracy/savings. Token and live-sample message state remain in application memory; the application never writes these to localStorage/sessionStorage/IndexedDB. Optional mailbox storage is [described above](#optional-local-mailbox-storage). A session/source key masks obsolete records immediately, state subscriptions discard them, and request cancellation prevents late reappearance. JavaScript garbage collection is not secure erasure. External revocation is detected on the next request/expiry, and unconfirmed disconnect revocation is explained. GIS itself and Google account pages may use their own cookies; the application does not store its access tokens there. Automated browser artifacts contain synthetic fixtures only. A manual live test requires explicit owner approval and count-only records without message text/tokens.

## Phase 3A: declared preferences are the only persisted application data

This supersedes the earlier blanket statement of no browser-storage writes: **mail, tokens and diagnostics remain session-only** unless you turn on [optional mailbox storage](#optional-local-mailbox-storage), which never includes tokens or diagnostics. The app now stores one origin-local preference record, only after explicit save or skip. It contains schemaVersion, completed/skipped status, profile (optional enum), goals (enum array) and enabledCategories (existing-category array). Role and goals are user-declared, potentially personal choices; they are not anonymous by definition, inferred from email, or sent to Google/telemetry. No name, account, sender, subject, Gmail ID, body or token is accepted by this schema.

Setup is optional because mailbox access and exploration do not require profiling. Blank role/goals, Prefer not to say, skipped setup and all categories off remain supported. Goals take precedence over role defaults. Personalization affects display ordering only; indexing, discovery coverage, classifier evidence/scores, Gmail scopes, labels and retrieval do not change.

Settings Clear preferences deletes only `inbox-intelligence.preferences`. Disconnect clears Gmail state and attempts revocation while retaining declared preferences; reload retains preferences but clears auth/mail. Denied/quota storage errors keep the application usable and disclose when choices or reset may not survive reload. Invalid/unsupported/oversized records are ignored without rendering or logging their contents; reset or a new explicit save replaces/removes them. No silent migration or deletion of unfamiliar versions is attempted.

Preferences belong to this browser origin, not a Gmail identity. Shared-device users and same-origin scripts can read them; browser backups may copy them. There is no encryption, cross-tab update listener, automatic expiration or multi-device portability. Future explicit preference-only export/import must validate the schema and explain the portable file's contents. Full email caching requires a **separate** privacy decision, account-scoped IndexedDB, retention/deletion controls and review; a local preference key does not authorize durable mail storage. No real mail was accessed during Phase 3A verification.

## Public landing boundary and design update

The public / page uses original illustrative UI and bundled synthetic counts only. It never mounts useMailbox/GmailAuthorization or reads saved preferences. No actual message address/subject, Gmail screenshot, real-account metric, token or private ID is supplied to it. Public-page tests deny all HTTPS and verify no Google connection UI/request; navigation from an intercepted live fixture back to public content verifies the data boundary. No external analytics/font service was introduced.

Workspace /app view paths contain only fixed names. Neither history state nor URLs receive email IDs, searches, tokens or declared choices. In-place view changes retain the existing session; normal document navigation to the public page switches documents without revoking Google consent. A fresh workspace load starts without auth/mail; browser back/forward cache may restore an earlier page and its memory. Navigation is not a deletion control. Disconnect remains the explicit local-clear/revocation action. Returning or reloading never silently reconnects. Browser history/cache behavior is not secure erasure, and no new deletion guarantee is made.

The existing development privacy Markdown document is intentionally available via a public static build URL linked from the footer/Privacy section. It contains project handling rules, not account-specific data, and is not presented as finalized legal terms. No preference format/migration, localStorage policy, email cache, OAuth scope or Google setting was changed by styling/routing.

## Email workspace display controls and planned content boundaries

The original role/goals record is unchanged. A second separate local key, inbox-intelligence.workspace, stores only version, sidebar state, density, reading layout and default workspace values after explicit changes. It contains no account/profile identity, email, sender/subject, search, selected message/thread ID, token or inference. Settings Reset display preferences removes only this key; Clear preferences still controls the original declarations. Read/write/delete errors disclose safe defaults or tab-only changes. Both records are per-origin, not encrypted or portable across devices.

The optional side pane now shares the on-demand reader with the dialog; it never changes Gmail read state. Scope and discovery coverage remain unchanged, while explicit message selection requests content separately. The public page and its synthetic illustration are untouched and receive no new display/mailbox state. Plain-text retrieval and an inert HTML-to-text fallback are implemented; thread expansion, attachment downloads, compose/send and external summaries remain separate designs. Google read authorization is not consent for AI transfer. The owner tested one real message independently.

## Phase 3B body retention and user control

Selecting a live row explicitly requests that message; initial sync, search, classification, navigation settings and onboarding do not prefetch bodies. The active text, To/Cc/Bcc strings and file metadata stay only in React/session memory. Close, another selection, leaving the view, refresh, disconnect, invalid authorization, pagehide and unmount clear the active result and abort work. Layout changes retain only the currently open body; reopening after close fetches again. No body cache or account-to-account reuse.

No content is written to localStorage, sessionStorage, IndexedDB, URL/history, logs, exported diagnostics or telemetry. The two existing validated preference keys retain only their prior allowlists. Reader diagnostics are bounded numeric aggregates for the current authorization session, reset on grant/invalidation/disconnect; closing a body retains only those numbers. No subjects, addresses, IDs, text or filenames are metric fields. Google still sees authorized request IDs/content requests. External AI and analytics transfer remain disabled.

Memory-only does not guarantee secure erasure or protection from same-origin scripts, extensions, browser/devtools recordings, OS swap or screenshots. pagehide clearing reduces active-body restoration through back/forward caching; browser behavior is not a cryptographic deletion guarantee. Automated captures and traces contain synthetic fixtures only; this Codex remediation did not access a real account. An independent owner-authorized real-message check occurred and failed readability acceptance before the latest synthetic fix; the owner subsequently reported all 22 checks passing. Avoid screenshots or traces of live mail. Unsupported out-of-line text and encodings are disclosed rather than silently fetching more data. Future durable email caching requires an independent retention/deletion/account-isolation decision.

## Readability and original-source inspection

The active reader can now retain the decoded original body alongside derived readable text and validated destination strings. These fields can contain personal information or tracking identifiers and remain private memory-only content under the same close/switch/view/source/expiry/pagehide/unmount cleanup. No MIME content is changed, body caching added, preference format expanded or content sent to telemetry. View state is transient. Original HTML source is displayed only as escaped text. A destination is shown only through deliberate inspection; there is no automatic open/fetch/unsubscribe action. The original plain part is retained when a different HTML representation is used for Readable. This increases transient memory overhead within existing decoding/traversal budgets, not durable retention. Browser/device/extension recording and physical secure erasure remain outside the app's guarantees.
