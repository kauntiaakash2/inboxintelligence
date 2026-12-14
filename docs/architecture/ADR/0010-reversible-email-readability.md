# ADR 0010 — Conservative, reversible email readability

Status: implemented for synthetic verification; actual reported message and production compatibility unverified.

## Context

The HTML-only repair could not run when a contaminated text/plain part existed. A pre-repair synthetic probe proved that bypass. Global CSS/URL/Unicode removal would damage technical messages, legal content and language shaping; rich HTML rendering would add unrelated execution/resource/security scope.

## Decision

Keep readable genuine plain text. Require a conjunction of CSS-rule, large format-padding and tracking-link evidence outside fenced code before considering a usable HTML alternative. Preserve shared MIME budgets and fall back to already validated plain text if optional HTML cannot be processed safely. Do not mutate received content.

Use the existing parse5 dependency in document context and a bounded structural text writer. Preserve headings, lists, table relationships, prices/dates, language content and legal/unsubscribe text; remove explicit hidden/executable/resource/padding content. Suppress only adjacent identical link/target labels. Retain exact decoded original body text and support one transient Readable/Original selector. Show validated destination strings only by explicit native disclosure, without anchors or network actions.

## Consequences

No scope, token, request, caching, metric or preference-schema change. Original/readable/link fields share active-message cleanup. More transient memory is retained; existing byte/tree and new link bounds constrain it, not physical heap/erasure. Narrow rules intentionally miss some contamination, and text extraction cannot compute full CSS cascade or visual reading order. Plain-only corruption is not guessed away. Original and inert inspection provide recovery when heuristics or simplification lose useful presentation. Owner review and authorized real-provider testing remain separate gates.
