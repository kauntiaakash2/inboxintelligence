# ADR 0009 — Separate, active-only Gmail plain-text reader

Status: implemented; synthetic verification, not real-mail acceptance.

## Context

The owner explicitly scoped Phase 3B to on-demand read-only content without attachment downloads, HTML, caching or sending. Bulk metadata synchronization and the established classification/onboarding/UI baseline must remain independent. MIME and asynchronous source changes create both resource-exhaustion and disclosure risks.

## Decision

Use a separate MessageContentRepository and reader-only domain result. App owns one active useMessageReader above dialog/pane layouts; selection starts FULL retrieval, layout changes preserve it, and close/switch/source/view/pagehide/unmount discard and abort. Reopen refetches. Initial sync and classification stay metadata-only. Reuse the existing private token accessor and invalidation path without scope changes.

Validate streamed JSON (8 MiB) and MIME (1 MiB decoded text, 200 parts, depth 16 plus header/file bounds). Prefer plain text, return explicit unsupported/partial states and render React text nodes. No sanitizer dependency, link/image renderer, attachment API or durable cache. FULL can include inline file bytes; discard them without decoding, and document that zero file-byte transfer cannot be guaranteed. Unsupported legacy charset/out-of-line text is disclosed.

Use capped attempts/backoff, abort/selection guards and a separate frozen aggregate instrumentation store with authorization epochs. No message identifiers, headers, body, filenames or tokens in metrics/logs/storage. Pagehide uses a narrowly scoped flushSync to clear the active reader before possible BFCache suspension; this does not promise secure heap erasure.

## Alternatives and consequences

FULL during sync would broaden collection and couple indexing to body failures. Per-layout fetching would refetch on responsive changes; historical in-memory or IndexedDB caching would retain more private content. A complete MIME/HTML library adds compatibility but also attack surface/dependency maintenance; it is unnecessary for this bounded plain-text subset. The chosen scope trades compatibility and reopen latency for explicit privacy/control and testable lifetimes. Broader charsets, headers, out-of-line text, threads, HTML, attachments and persistent caching require separate decisions and evidence.
