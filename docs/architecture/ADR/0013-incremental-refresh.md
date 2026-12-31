# ADR 0013: Incremental refresh from Gmail's change history

- **Date:** 2026-12-31
- **Status:** Implemented and tested with synthetic data. Real Gmail behavior is not verified.

## Context

A finished import goes stale as soon as mail arrives, is read or is deleted. Importing 5,000 messages again costs about 5,050 requests. Gmail's [history.list](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.history/list) lists changes after a marker, under the read-only scope the app already has. Google says a marker is typically valid for at least a week, sometimes only hours, and that an expired one returns 404.

## Decision

- **Marker.** Read `profile.historyId` before the first listing and save it with the first page. Changes made during the import are then replayed by the first refresh.
- **Start.** Only when the person chooses "Check for changes". Nothing runs in the background.
- **Settlement.** Each history page and its marker commit in one transaction. An interruption repeats work and never skips it. The same Web Lock as an import excludes other tabs.
- **Current state wins.** For an added, relabelled or returned message, read its current metadata instead of replaying label edits. A 404 on one message removes that saved copy. A 404 on the history itself never removes anything.
- **Coverage.** Saved mail stays the newest continuous set within the chosen limit. New mail pushes out the oldest. Once the limit has cut the listing off, older messages do not enter, because that would hide a gap. Removals are not backfilled.
- **Expired history.** Saved mail stays. After approval, a full recheck lists the mailbox and reads every listed or saved message again. Absence from the listing is not proof of deletion. It resumes after an interruption.
- **Live sample.** A message changed by a refresh replaces the older live copy on screen, or removes it.
- **Schema.** `history` is an optional field on the account record, so existing caches open without a migration and start with a recheck. An older build rejects a record that has it and stays locked until it is cleared.

## Consequences

An unchanged mailbox costs one request. Each changed message costs one more. Marking thousands of messages as read therefore costs thousands of requests, up to 20,000 per run. Waits requested by Gmail are saved and respected after a reload.
