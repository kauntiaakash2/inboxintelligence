# Gmail HTML-only reader repair — synthetic verification

Date: 2026-11-08. Branch: `feat/gmail-message-reader`. This repairs the reported Coursera-style failure without accessing Gmail or changing the read-only OAuth scope. The existing uncommitted work was preserved; nothing was committed, pushed or deployed.

## Decision

Two designs were considered: sanitize and display rich email HTML in an isolated surface, or parse HTML into readable text. Rich display would require a maintained sanitizer, strict URL policy, remote-resource blocking, CSS isolation and a separate CSP review. This change chooses text extraction. `parse5` parses an in-memory tree without browser resource loading; the application renders only the resulting string through React text children. It never inserts email markup or CSS into the page. Visible link labels are retained as text; no links become clickable. Very long visible URLs are replaced with `[long link omitted]`.

## Exact changes

- `src/features/reader/htmlToReadableText.ts`: bounded tree traversal, paragraph/list spacing, omission of script/style/head/forms/frames/images/media/hidden nodes and long visible URLs.
- `src/features/reader/parseGmailContent.ts`: inline HTML MIME decoding and selection, plain-text preference regardless of alternative order, HTML fallback when plain is unavailable, explicit Windows-1252/ISO-8859-1 decoding.
- Reader domain/UI: removed the obsolete HTML-only warning and updated the read-only reader label. Body retention and cancellation remain in the existing hook.
- `package.json`/lockfile: direct `parse5` dependency, version 8.0.1. Offline lockfile audit reported zero vulnerabilities.
- MIME and Chromium tests: Coursera-style synthetic HTML with CSS selectors, Unicode, lists, tracking links, scripts, image, iframe and form; desktop and mobile screenshots; existing state-race and privacy checks retained.

## Verification and limits

`npm run typecheck`, `npm run format:check`, `npm run lint`, `npm run test:coverage` (235 tests), `npm run build`, and intercepted Chromium reader suite (9 tests) passed. The browser test observed no tracker requests, HTML elements in the reader, attachment requests or Gmail writes. The synthetic screenshots are `output/playwright/reader-html-1440.png` and `reader-html-390.png`.

Real Gmail remains untested. Formatting is intentionally reduced to paragraphs, simple lists and table text; colors, images and complex layouts are not shown. Link targets are omitted, so some calls to action lose their destination. Hidden content detection covers common HTML attributes and inline display/visibility styles, not full CSS cascade. Out-of-line body parts still require a separately authorized attachment API design. Parsed HTML can transiently occupy more memory than its 1 MiB decoded-input cap; the 8 MiB JSON, 200-part and existing timeout bounds remain. The app has no explicit Content-Security-Policy header; this fix introduces no active HTML sink or resource request, but a deployment CSP should be evaluated separately against Google authorization and Vite assets.
