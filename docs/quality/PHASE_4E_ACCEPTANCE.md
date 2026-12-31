# Phase 4E owner acceptance

Status: **pending**. Nobody has run these steps against a real mailbox yet. Synthetic results are in [verification](VERIFICATION.md).

Run this yourself on a private device. Record counts, timings, pass or fail, and the app's own error wording. Do not record subjects, senders, addresses, message IDs, tokens, or screenshots of real mail.

## Set up

1. Update your local `main`, then run `npm ci` and `npm run dev`.
2. Open `http://127.0.0.1:5173/app`. This is the origin registered for the OAuth client.
3. For step 9, run `npm run build`, then `npm run preview -- --host 127.0.0.1 --port 5173 --strictPort`.

## Steps

| #   | Do this                                                                                    | Expect                                                                | Result |
| --- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- | ------ |
| 1   | Connect Gmail and leave storage off                                                        | Live sample of up to 100 messages. Reloading clears it                |        |
| 2   | Allow storage with a limit of 100. Start the import                                        | Saved + pending + failed = found. Note the time taken                 |        |
| 3   | Reload, reconnect, unlock                                                                  | The same saved count. No message opens by itself                      |        |
| 4   | Clear the cache. Allow 500, start, pause, resume, then reload during the import and resume | Saved count never falls. The import finishes                          |        |
| 5   | Open a message during an import                                                            | It stays open. Images stay blocked until you allow them               |        |
| 6   | Lock, then unlock. Disconnect, then reconnect and unlock                                   | Saved mail disappears, then returns only after unlocking              |        |
| 7   | With a second authorized test account, connect and try to unlock                           | No mail from the first account. Skip this if you have no such account |        |
| 8   | Clear the current cache, reload, reconnect, unlock                                         | No enrollment found                                                   |        |
| 9   | Repeat steps 1 to 3 and a disconnect on the built page                                     | Google sign-in, import and revocation work under the content policy   |        |
| 10  | Only if everything passed, clear the cache and import 1,000, then up to 5,000              | The page stays usable. Note the time and any wait message             |        |

## After the import works

1. Send yourself a message, star one and delete one in Gmail. Choose Check for changes. Expect those three changes and no others.
2. Change a category, reload, reconnect and unlock. Expect your choice to remain and Gmail's labels to be unchanged.
3. Open a message in a thread and choose Show conversation. Expect the right people in date order.

## Stop and report

Stop if mail from another account appears, deleted mail comes back, a message opens without a click, or Google asks for more than read-only access. Any of these blocks release.
