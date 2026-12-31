# 0015: Optional sending

Date: 2026-12-31. Status: built and tested with fakes. Off by default. Not approved for real use.

## Decision

- `VITE_GMAIL_SEND=on` at build time offers sending. Without it, a connected account has no compose controls.
- Sending uses its own in-memory permission (`gmail.readonly` and `gmail.send`), requested by a click during review. The mailbox permission stays read-only. The reading scope is included only so the app can confirm that both permissions belong to the same account.
- `GmailSendTransport` is the only code that writes to Gmail. It makes one POST per call and never retries.
- 2xx with a message ID is confirmed. 4xx is a refusal, except 408. Everything else is unknown, and another attempt needs the person to confirm they checked their sent mail.
- Drafts stay in memory and end with the session. If the session ends during a send, the app says to check sent mail.

## Alternatives

- One permission for reading and sending is simpler, but everyone would grant sending just to read.
- `gmail.send` alone cannot reveal which account granted it, so a message could leave from the wrong account.
- `gmail.compose` or `gmail.modify` would allow far more than sending.

## Consequences

Sending twice by accident is still possible across tabs or after a lost answer that was sent. Attachments, aliases, rich text, saved drafts and undo are not supported. Before real use, the owner must add the scope to the Google project, check Google's current review requirements and run the test in `docs/quality/SEND_ACCEPTANCE.md`.
