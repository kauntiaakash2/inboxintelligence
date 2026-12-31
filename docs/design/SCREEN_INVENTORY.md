# Screen inventory

**S2, off by default.** With sending on, a connected account has Compose, Reply, Reply all and Forward. Review adds Allow sending, then Send.

**S1.** The demo has Compose, Reply, Reply all and Forward: edit, review, then a simulated result. They disappear when Gmail is connected.

**R2.** An open Gmail message has Show conversation: senders and dates, oldest first, with counts for anything left out.

**Phases 5–7.** Messages explain their sender's history and offer category and priority changes with undo. Insights has a period control and shows new senders and your changes. Settings can reset all changes.

**Phase 4F.** After an import finishes, the Gmail import section adds a last-checked line and Check for changes. It becomes Stop checking while running, or Run full recheck when Gmail's history has expired.

**Phase 4E.4.** No new screen. An open message stays as it is while an import adds others. Moving to another view, locking or disconnecting closes a Gmail message, and it opens again only when chosen. Demo messages still return with Back.

**Phase 4E.3.** With storage unlocked, Settings shows a Gmail import section: state, saved, pending, failed and found counts, last activity or finish time, and one main action (start, pause, resume or retry) plus cancel. Inbox and Insights update during an import.

**Phase 4E.2.** After an unlock, Inbox and Insights include saved messages. The status line adds loaded, saved, failed and pending counts, import coverage and copy dates. Long lists show 200 rows with a Show more button. Settings reports first-batch and full restore times. Insights charts the latest 31 days that have loaded messages.

**Phase 4E.1.** Settings includes Local mailbox storage: consent dialog, import limit, unlock, renew, lock, clear current, disconnect and delete, clear all, disconnect only and revoke.

**Phase 4A — original proposal.** Inbox would show compact sync status, cached freshness and searchable loaded coverage. Settings would contain import controls, consent, estimated space, current and all-mail deletion. Locked users could clear all without seeing accounts. No new screen, route or reader control in 4A.

**2026-12-14** — The landing preview lets visitors select synthetic messages and inspect their classifications. The reader groups sender and date above a compact toolbar. Formatted email adapts to the root color scheme. No new route or saved theme setting was added.

**2026-12-13 reader addition:** Formatted is implemented for supported inline HTML in both dialog and pane, with blocked-image and explicit image-consent states. Readable and Original remain implemented. The owner passed all 22 checks on one real message. Exact Gmail parity and CID images remain unsupported.

| Screen or state                            | Status      | Scope / evidence                                                                                                 |
| ------------------------------------------ | ----------- | ---------------------------------------------------------------------------------------------------------------- |
| Overview                                   | Verified    | Synthetic counts, category donut, priority list, senders and processing; browser evidence in verification report |
| Inbox explorer                             | Verified    | Search, category/priority controls, labels and read state                                                        |
| Message detail                             | Verified    | Native modal with plain text, rule reasons, heuristic confidence                                                 |
| Analytics                                  | Verified    | Category/sender/day/priority aggregation and simulated metrics                                                   |
| Settings                                   | Verified    | Mock/live authorization status, read-only privacy explanation and disconnect                                     |
| Loading and retry error                    | Verified    | StatusPanel plus local load lifecycle; component tests cover load failure                                        |
| Empty filter result                        | Verified    | Clear-filters recovery; component/browser workflow                                                               |
| Category management                        | Planned     | Category exploration exists, editing and custom categories do not                                                |
| Google connection/consent                  | Implemented | Connect/Authorize/Cancel/Disconnect implemented; fake SDK/browser verification, real consent pending             |
| First historical import / partial progress | Planned     | No network synchronization or durable checkpoints                                                                |
| Correction and learning                    | Planned     | Domain type/event name only; no correction UI                                                                    |
| Delete local mailbox data                  | Implemented | Settings controls with synthetic browser checks; owner review pending                                            |
| Export account data                        | Planned     | No export control exists                                                                                         |
| Dark mode                                  | Planned     | Light theme only                                                                                                 |
| Multi-user identity and billing            | Planned     | Feasibility phase only                                                                                           |

“Implemented” describes code; “verified” marks the executed mock/component/browser scope, not exhaustive correctness or certification. See ../quality/VERIFICATION.md for verification status of each implemented surface; do not upgrade planned/mock placeholders based on visual presence.

Phase 2 coverage/progress/error states are implemented and tested with fake Google responses, including mobile controls. Live-source UI verification uses synthetic intercepted metadata; it is not evidence of a successful real Google consent flow. Historical import/progress remains planned.

Current-run aggregate Gmail diagnostics are implemented and verified with mocked responses, including desktop/mobile layouts and cleanup on disconnect. The owner reported one actual diagnostic run; owner-reported live coverage/revocation/reconnection evidence and its limits are recorded in ../quality/LIVE_MEASUREMENTS.md. Default development origin is now http://127.0.0.1:5173; browser fixture tests intentionally override to 4101.

## Phase 3A surfaces

| Screen/state                                         | Status   | Scope                                                                                        |
| ---------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------- |
| First-run setup invitation / skip                    | Verified | Dashboard and Gmail remain available; no first-load write                                    |
| Profile / goals / review form                        | Verified | Optional native controls, back/continue/skip, category toggles, keyboard and mobile Chromium |
| Saved / skipped returning experience                 | Verified | Reloaded declared preferences; no automatic Gmail authorization                              |
| Settings preference edit/restart/reset               | Verified | Existing profile/goal/category draft controls; key-only reset                                |
| Invalid/unsupported or blocked storage               | Verified | Safe defaults/notices and tab-local fallback                                                 |
| Personalized mock / intercepted Gmail presentation   | Verified | All messages available; unchanged auth/classification; no extra mailbox requests             |
| Cross-device portability / cross-tab synchronization | Planned  | No profile backend, export/import or storage-event listener                                  |

These verification labels refer to synthetic automated tests and inspected local screenshots, not real-Gmail onboarding, formal screen-reader certification or user research. Custom classifier categories remain planned; suggested-category toggles are implemented.

## Unified public and dark workspace surfaces

| Surface                                      | Status   | Evidence scope                                                                          |
| -------------------------------------------- | -------- | --------------------------------------------------------------------------------------- |
| Public / landing                             | Verified | Hero, synthetic preview, problem/features, five-step workflow, privacy, FAQ, CTA/footer |
| Mobile public navigation / FAQ               | Verified | Native disclosure, accessible names, keyboard, 390px layout and reduced motion          |
| /app /app/inbox /app/analytics /app/settings | Verified | Direct loads, in-place view changes, Back/Forward and existing mock/Gmail workflows     |
| Unknown route recovery                       | Verified | Home/app links; client-rendered recovery, not a server HTTP 404 guarantee               |
| Shared dark dashboard / onboarding           | Verified | Existing functional suites plus token/rendered contrast and synthetic screenshots       |
| Production-host routing fallback / headers   | Planned  | Local Vite preview tested; no deployment or host configuration performed                |

The previous light-only/dark-mode-planned entry is superseded: a consistent dark identity is implemented; a light/dark preference switch is not. Historical screenshots/verification describe their respective commits. Current evidence and limits are in ../quality/VERIFICATION.md.

## Email workspace revision

| Surface                                       | Status   | Scope                                                                                        |
| --------------------------------------------- | -------- | -------------------------------------------------------------------------------------------- |
| Inbox-first /app and explicit /app/inbox      | Verified | Global search, familiar rows/read state, category/priority filters and contextual insights   |
| Overview /app/overview and Analytics          | Verified | Consolidated Insights; both legacy URLs retained; original analytical calculations unchanged |
| Density/layout/default display settings       | Verified | Separate strict local enum record; independent reset and storage-failure fallback            |
| Wide reading pane / narrow dialog             | Verified | Synthetic fixture text or Phase 3B on-demand live plain text; shared reader                  |
| HTML / thread reader                          | Planned  | Separately scoped API/content/security follow-ups                                            |
| Compose/reply/forward/send                    | Planned  | Design only; no new scope or transport                                                       |
| Own summaries/actions/deadlines/deep analysis | Planned  | No model integration or native Gemini-summary API                                            |
| Comparative user study                        | Planned  | Protocol documented; no participants/results                                                 |

Executed browser evidence, before/after screenshots and limitations belong in ../quality/VERIFICATION.md. Earlier design entries retain their original verification scope; this section does not convert planned features into completed work.

## Simplification revision

Current surfaces supersede earlier navigation/card composition descriptions above. Inbox, Insights and Settings are the three primary destinations. Desktop expanded/rail states persist independently of onboarding; mobile uses a transient native drawer. Filters and source controls are disclosures. There is no empty reading pane, category shortcut sidebar, duplicate display control or application marketing footer. See [audit](UX_SIMPLIFICATION_AUDIT.md) and [verification](../quality/VERIFICATION.md) for executed evidence and open acceptance limits.

## Phase 3B reader surfaces

Implemented: live plain-text loading, successful/empty/partial/unsupported MIME content, error/Retry, inert recipient/file metadata, selected pane, mobile full-screen native dialog, source-disclosure aggregate diagnostics and active-content cleanup. HTML, thread expansion, attachment previews/downloads and body caching remain planned. Verification labels refer to the synthetic evidence recorded in ../quality/VERIFICATION.md; no real-mail or screen-reader certification.

## Reversible readability repair

Implemented: conservative MIME alternative quality selection, structured HTML-derived text, Readable/Original select and contextual inert destination inspection. Synthetic desktop 1440px/mobile 390px and pane cleanup are exercised; original text and inspection reset with message lifetime. No new route, navigation destination, body cache or external navigation action. Actual Coursera MIME and broad production/assistive-technology compatibility remain unverified. See ../quality/GMAIL_READABILITY_REPORT.md.
