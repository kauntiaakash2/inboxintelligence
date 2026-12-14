# ADR 0011: Isolated formatted email representation

- **Date:** 2026-12-14
- **Status:** Accepted. Owner reported 22/22 checks passing for one real message.

## Context

The Phase 3B Readable extractor turns HTML into inert text. It cannot preserve table alignment, visual hierarchy, working links or pictures. Original text is decoded source, not a rendered page. The owner requested a Gmail-familiar formatted view. Email HTML is fully controlled by senders and can include scripts, forms, CSS network requests, tracking pixels and phishing links.

## Decision

Keep Readable and Original. Add a third, active-message-only Formatted representation for a usable inline `text/html` MIME part. Serialize a bounded parse5 tree into a fixed set of HTML elements, presentation attributes and inline CSS declarations. Escape text and attributes; discard script/style/form/frame/media elements, hidden preheaders, CSS resource URLs, unsupported link schemes and tiny pixels. Cap each generated document at 2 MiB. Render it through an opaque-origin sandboxed `srcdoc` iframe with no script or same-origin grant and a restrictive CSP. Validated HTTP(S) links can open a separate tab only after a click, with no opener or referrer. Remote HTTPS images require an explicit per-message user choice and then load directly from their hosts. CID/data/attachment images are not supported.

When a clean plain alternative exists, Formatted is available only with visible HTML. It becomes the default only if the existing term-overlap and material-fact checks pass; otherwise Readable remains the default and Formatted warns. For an HTML-only or already selected compatible HTML body, Formatted is the default. All representations inherit the reader's cancellation, stale-result and memory-only retention rules. Gmail metadata sync, OAuth scope, request methods and message labels stay unchanged.

## Alternatives considered

- **Continue text only:** safest and smallest, but cannot satisfy the owner's layout/link/image needs.
- **Insert sender HTML in the app DOM:** rejected because scripts, event handlers, CSS and resource loads would share the app's origin and visual context.
- **Trust a sanitizer without isolation:** rejected because sanitizer configuration mistakes and browser parsing differences remain possible.
- **Proxy all images and rewrite links on a backend:** could approach Gmail's behavior but adds a server, operating cost, retention/tracking policy and a separate security boundary beyond this milestone.

## Consequences and evidence

Synthetic unit and intercepted Chromium tests verify table alignment, legacy layout attributes, blocked pre-consent images, one post-consent request, click-only links, no opener, no script execution and cleanup on close. The formatter intentionally drops class-based stylesheet rules, limits CSS, cannot display CID/attachment images, and uses an independently scrolling frame. These choices mean it cannot promise pixel equality with Gmail. Direct image requests can disclose IP/timing and tracking URL parameters after consent. Link validation does not establish destination trust. The owner subsequently passed the original message. The agent used synthetic data only.
