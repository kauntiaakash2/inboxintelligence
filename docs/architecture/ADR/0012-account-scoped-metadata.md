# ADR 0012: Opt-in account-scoped metadata and recoverable discovery

- **Date:** 2026-12-14
- **Status:** Approved in Phase 4A. No runtime change.

## Context

ADR 0002 anticipated Dexie for several related datasets. V1's first import needs at most 5,000 unique messages per partition, one active job per partition and a few atomic operations. A browser can stop between any two requests. ADR 0003's foreground model still applies. No credential survives reload.

## Decision

Adopt the [historical sync contract](../HISTORICAL_SYNC.md) with the following controls. Disconnect locks retained data. Purge and provider revocation have independent outcomes. Each 30-day window begins at enrollment or explicit pre-expiry renewal. Check up to three indexed references for one matching ID and date before restoration. Use native IndexedDB behind one small repository. Combine each selected ID's work state and optional validated metadata in one row. Commit page selection before hydration. Require a fresh Gmail profile check and mailbox continuity check before reopening private state. Allow only explicit, time-limited device storage. Default to session memory.

| Option                                                      | Transactions and upgrades                                                                                         | Compatibility, testing and maintenance                                                                                 | Cost and exposure                                                                                                  |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Native IndexedDB                                            | Explicit request handlers, abort, complete and versionchange. Easy to resolve too early without a shared adapter. | Browser API, test actual multi-tab behavior in Playwright and inject failures behind the port. More event code to own. | No additional package or third-party code. Adapter still ships.                                                    |
| [idb](https://github.com/jakearchibald/idb)                 | Promise requests and tx.done simplify commit handling. Still subject to native transaction lifetime.              | Same browser constraints. Easier async tests, real upgrade tests still required.                                       | Small additional runtime dependency to audit and maintain. Reconsider if native adapter spreads into services.     |
| [Dexie](<https://dexie.org/docs/Dexie/Dexie.transaction()>) | Versioned schemas and richer transaction/query helpers. No exemption from auto-commit.                            | Useful for multiple query patterns and reactive tables. Requires library-specific migration and scheduling tests.      | Broader dependency and bundle surface than needed for two stores and one ordered index. No size benchmark claimed. |

## Consequences

This refines the library preference in ADR 0002 for this slice. Keep native details in one module, forbid promise resolution on individual write success, require real-browser rollback evidence before integrating Gmail. If IndexedDB or writer exclusion is unavailable, keep the existing bounded session path. A local database adds no hosted service but creates a new disclosure risk on shared devices. Address matching cannot guarantee immutable identity. 4B implements isolated synthetic storage only. Live enrollment requires later review.
