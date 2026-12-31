# 0014: Corrections, sender patterns, conversations and drafts

Date: 2026-12-31. Status: accepted for synthetic use, pending owner review.

## Decision

- **Corrections** are stored in the account's cache record, so they share its account check, expiry and deletion. Without unlocked storage they last until reload. They overlay rule results and never change the rules or Gmail.
- **Sender patterns** are recalculated from loaded mail and never stored. The adaptive reading policy only simulates.
- **Conversations** load after a click, hold details only, and stay in memory until the message closes.
- **Drafts** exist only in the demo, in memory, with a simulated transport.

## Alternatives

- A separate corrections database would need its own deletion and account checks.
- Stored sender profiles would be faster but would keep a record of who writes to someone.
- Enabling adaptive reading now would act on accuracy nobody has measured.

## Consequences

Corrections disappear when the cache expires. Deleting the cache deletes them too. Real sending needs a new permission, a new transport and a separate decision.
