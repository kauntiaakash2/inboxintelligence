# Real sending test

Only the owner runs this, after the [real-Gmail import test](PHASE_4E_ACCEPTANCE.md) passes. It sends real email. Use only addresses you control.

## Before you start

1. In your Google Cloud project, add the `gmail.send` scope to the consent screen. Keep the app in testing with yourself as a test user.
2. Put `VITE_GMAIL_SEND=on` in your local `.env.local` and restart `npm run dev`.

## Test

1. Connect Gmail. Expect Google to ask for reading only.
2. Choose Compose and write to a second address you own. Choose Review.
3. Choose Allow sending, then close the Google window. Expect no Send button and nothing sent.
4. Choose Allow sending and pick a different account. Expect a warning and no Send button.
5. Allow the connected account. Check the recipients, then choose Send once. Expect one message to arrive and one copy in Sent.
6. Reply to a message in a thread. Expect the reply to appear in the same thread.
7. Send a subject and body with accents, Hindi and an emoji. Expect them to arrive unchanged.
8. Disconnect. Expect Compose to use the demo again.

## Stop if

A message goes to the wrong person, arrives twice, leaves from the wrong account, or is sent before you choose Send. Remove `VITE_GMAIL_SEND` and report what happened without private details.
