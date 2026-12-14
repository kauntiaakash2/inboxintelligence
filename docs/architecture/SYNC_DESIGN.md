# Gmail synchronization — session sample and isolated durable import

## Phase 4D clock behavior

Within a run, retain the maximum monotonic deadline across lanes alongside the persisted wall deadline. Use the greater remaining interval. Wait at most once per transition and only for 30 seconds or less. Recheck authorization and both clocks. Pause if time is still owed. Storage independently rejects access before consent or after expiry. Budget termination retains the recorded provider deadline. An HTTP-date depends on the client's wall clock at interpretation. Across run termination only the committed wall deadline survives. A forward jump then can permit early retry. A backward jump can delay it. No backend clock, guaranteed timer precision or recovery of unobserved hints is implied.

## Phase 4C.3 retry ownership

Historical requests use one writer per partition and one group at a time. The largest worker deadline wins, including exposed Retry-After. Three total reservations per round, 1s then 2s plus 0–250ms jitter, 30s maximum automatic delay. No queued work starts while the group settles. Only a unanimous supported rate reason on 403 enables backoff. A unanimous dailyLimitExceeded stops as quota, other denials as permission. A rate-limited final attempt records a recoverable outcome and gates more work. See [recovery](HISTORICAL_SYNC.md#phase-4c3-isolated-foreground-coordinator).

## Phase 4C.2 request contract

Implemented in `src/repositories/gmailRequests.ts`. One call makes zero GETs on pre-dispatch rejection or one GET otherwise. No storage, worker pool or sleep in the primitive. All paths use the existing authorized session. See [Google list](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list), [get](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/get) and [error handling](https://developers.google.com/workspace/gmail/api/guides/handle-errors).

| Operation               | Projection and limits                                                                                                                                                                                                                                                                                            |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| listPage(size, cursor?) | User me, no q or label filter, includeSpamTrash=false. Application size 1–100. Strict messages/id and nextPageToken, at most size IDs, each 1–128 ASCII letters, digits, underscore or hyphen. 64 KiB streamed JSON. Opaque nonempty cursor up to 4,096 UTF-8 bytes with no control characters or lossy encoding |
| sessionMetadata(id)     | METADATA with id,internalDate,labelIds,payload/headers. Existing From, Subject and Date projection. Session display labels preserved, empty snippet, no body. 256 KiB streamed JSON                                                                                                                              |
| metadata(id)            | Same fields, only From and Subject. Return senderName, senderAddress, subject, internalMs, distinct supported labels and fetchedAt. Exclude Spam and Trash after discovery. Drop custom labels, never serialize the session model. No writes                                                                     |
| Error evidence          | Read at most 8 KiB for selected 400 and 403 responses. Never expose provider text. Other error bodies discarded                                                                                                                                                                                                  |

The caps allow space for JSON escaping and container overhead above ordinary ID and header sizes. Enforce both declared and actual bytes with fatal UTF-8 decoding. Header names are bounded to 128 bytes, values to 32,768 and nonempty label IDs to 512 bytes. The durable projection additionally enforces a 1,024-byte sender name and 320-byte sender address. Optional missing fields use existing conservative defaults. Unknown labels do not participate in persisted classification. Stricter byte limits can reject unusually large inputs previously accepted by character count.

An empty page with a successor continues discovery. No successor means exhausted for this traversal. A remaining cursor at the selected limit means capped. Discovery preserves duplicate observations. The session repository uses its own ID and cursor sets. The primitive detects immediate cursor repetition. A 400 on a cursored request is classified invalid_cursor only with explicit invalidPageToken or invalid at pageToken evidence. Unknown errors never authorize implicit reset. No resultSizeEstimate requested or used.

### Retry ownership

The session sample keeps four metadata workers, 100 unique IDs and up to three total attempts per operation. Timeout is 15 seconds per attempt including body streaming. Network failures and timeouts now qualify for bounded retry alongside 429 and 5xx. A 403 is eligible only when every supplied error reason is rateLimitExceeded or userRateLimitExceeded. Permission, daily quota, missing or ambiguous reasons stop. Honor Retry-After delta seconds or HTTP date over the 1s/2s exponential delay with up to 250ms jitter. A wait over 30 seconds stops automatic retry. Missing, malformed, oversized and unavailable individual records contribute to partial failure. Authorization loss ends the sample. The existing selected-only FULL reader owns its separate policy.

The historical caller must use the single-attempt primitives directly. Reserve each attempt before executing, never wrap the session repository in a second retry loop. The isolated coordinator owns job-wide throttling, durable retry times, crash recovery, non-adjacent cursor cycles and settlement. Request counters count fetch calls. A durable reservation can outlive an interrupted dispatch and is not evidence of network activity.

**Phase 4A scope.** Follow the [bounded job and recovery contract](HISTORICAL_SYNC.md#atomic-algorithm-and-recovery) for the first durable implementation. Page selection and durable pending rows advance together. Metadata settles separately in groups of up to four. This refines the page-level sketch below. History markers, replay, tombstones and mailbox reconciliation are later work. The existing session path remains unchanged.

Phase 2 implements bounded list/get metadata retrieval with session memory. Full discovery, durable checkpoints, history replay and reconciliation below remain planned. This design prioritizes complete indexing and minimized retrieval depth. **Adaptive fetching decides depth and order, never whether a discovered message gets indexed.**

## Endpoint responsibilities

| Endpoint            | Role                                                                                                      | What it does not supply                                                                           |
| ------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| users.messages.list | Discover message IDs/thread IDs; follow nextPageToken; choose explicit search and Spam/Trash coverage     | Does not return full message headers/body; resultSizeEstimate is not an authoritative exact count |
| users.messages.get  | Hydrate each ID with metadata headers, labels and internal date; full/raw only under a justified policy   | Does not discover the mailbox or replace history replay                                           |
| users.history.list  | Replay changes since a retained startHistoryId, handling additions/deletions/label changes and pagination | Is not a permanent complete mailbox listing; IDs are non-contiguous and retention can expire      |

## Initial import and race boundaries

Phase 2 discovers a bounded newest 100 sample with explicit partial-coverage UI; do not represent it as a complete mailbox. For full discovery, capture a baseline history marker before enumeration, page through the chosen coverage and upsert metadata by account+message ID. After enumeration replay history from the baseline to catch intervening additions, deletions and label changes. A mailbox can mutate during pagination; use history replay plus reconciliation rather than assuming an immutable snapshot. Google now explicitly documents reverse-chronological listing in its [listing guide](https://developers.google.com/workspace/gmail/api/guides/list-messages); Phase 2 follows it and sorts retrieved metadata by internalDate. Tests assert newest-first display.

Store message and thread IDs as opaque strings, and history IDs as strings; they may exceed numeric precision. `messages.get(format=metadata, metadataHeaders=[From,Subject,Date])` is the initial depth; request only necessary fields and use internalDate for consistent provider ordering. Headers and sender parsing are untrusted. Do not mistake a From address or security-themed subject for authenticated sender proof.

## Checkpoint transaction and replay

A checkpoint identifies account, coverage parameters/schema, page token or baseline history marker and last safe completion. Commit page upserts and page advancement atomically. Crash before commit means retry the page; unique-key upserts avoid duplicates. Persist per-ID failures for retry; do not declare full completion or advance a final history marker while required changes remain unapplied. Checkpoint only after all history pages are safely processed. Use a single-writer job lease per account and cancellation on disconnect/account switch.

## Incremental sync and expiration

On open, read the durable history marker and call history.list. Apply changes idempotently, fetching metadata for new/changed IDs where necessary and removing deleted IDs. For a specific deleted-message get 404, resolve as a deletion; distinguish it from a history.list 404. Google documents that stale startHistoryId can return HTTP 404, requiring a fresh full synchronization. Preserve the visible local cache as stale/partial during recovery. A resumed page token can also become invalid; restart a bounded reconciled scan rather than skipping coverage.

## Limits, retries and partial failure

Bound concurrency initially (e.g. 3–5 requests, tune only after measurements). Honor Retry-After; use bounded exponential backoff with jitter for 429, retryable 5xx and specific quota/rate-limit 403 reasons. A generic 403 is not always retryable: inspect a sanitized provider reason and stop for permission/disabled API failures. 401/token expiration requires user-driven reauthorization, not an infinite retry. Max attempts and elapsed budget end in a visible partial job; never log raw response content. Abort stops dependent work; completed metadata remains safe.

## Spam, Trash and reconciliation

messages.list excludes Spam/Trash by default. Make includeSpamTrash coverage explicit, and keep coverage fingerprint in checkpoints so changes force reconciliation. A safety-oriented review view can include Spam metadata without trusting content. Tombstones remove entries, label changes update in-place, and periodic ID reconciliation catches missed changes and coverage drift. Do not remove a local row merely because it is absent from one partial page.

## Sync-on-open limitations

No work is guaranteed while the app is closed. Optional refresh while visible needs pause/backoff and must not overlap jobs. Show last completed timestamp, partial status, current scope and reconnect state. Gmail watch/Pub/Sub push and server-managed refresh credentials require a backend and are outside this release. Browser suspension and storage eviction require safe restart and reimport.

Sources checked during bootstrap: [Google sync guide](https://developers.google.com/workspace/gmail/api/guides/sync), [messages.list](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list), [messages.get](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/get), [history.list](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.history/list). Validate endpoint details again before implementation.

## Current bounded implementation

No q or labelIds filter is supplied: the sample includes eligible Gmail folders such as Inbox/Sent, with includeSpamTrash=false explicitly. Follow nextPageToken while fewer than 100 unique IDs are selected; repeated tokens or malformed pages fail safely. At most 100 selected IDs are hydrated with METADATA, four workers, three attempts per transient request and 15-second deadlines. List fields omit resultSizeEstimate because it is not needed to claim coverage. Partial metadata failure counts are visible; successful metadata stays usable. Page tokens are temporary local variables, not durable checkpoints. Refresh repeats bounded discovery; no history.list or background sync occurs. Mailbox changes during paging may affect the sample; a fully consistent snapshot is not promised.
