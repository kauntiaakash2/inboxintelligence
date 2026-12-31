# Contributing

This is an owner-controlled early product with no selected open-source license. Obtain the owner's agreement before external redistribution or collaboration. Do not publish the repository or open a remote PR automatically.

Create a scoped branch (`feat/gmail-metadata`, `fix/category-filter`) from the current integration branch. Keep commits small and conventional: `feat(inbox): add priority filter`, `fix(classification): preserve spam precedence`, `test(metrics): isolate event snapshots`, `docs(sync): explain checkpoint replay`, or `chore: update lockfile`. Use the existing Git identity; do not invent one.

Before implementation inspect the relevant files, current status, AGENTS.md, and design/architecture decisions. Separate domain logic from React and provider shapes. Reproduce bugs with deterministic fixtures. Keep dependency changes justified and lockfile-backed.

Before review run the standard checks below and test changed flows. Use the coverage run in place of the ordinary unit run when collecting release evidence. Include commands, actual results, responsive evidence, and unresolved risks in the PR. Review validation boundaries, semantics, error paths, accessibility, rule precedence, metric denominators and synthetic/real separation. Never attach private emails or tokens to an issue.

A PR should explain the concrete problem and final behavior, include screenshots only of synthetic data, and link changed ADRs or product requirements. Update roadmap, screen inventory, verification, and learning notes when behavior changes. Reviewers should reject misleading mock claims, fabricated measurements, untested completion claims, raw HTML rendering and persistent token storage. CI has no deployment or secrets configuration.

## Local-first verification

Start with a clean checkout and Node 24 matching package.json. Verify changes locally before opening a PR.

```bash
npm ci
npm run format:check
npm run typecheck
npm run lint
npm test
npm run build
```

Only PRs targeting main and manual dispatch run Quality checks. Updating an open PR produces one PR run. Other pushes have no automatic quality run. The newest run replaces obsolete work for the same PR or manual ref and mode. setup-node caches npm downloads keyed by the lockfile. Every run installs from scratch. Automatic install-time audit is disabled only for the CI install step.

## Release verification

For a release candidate, keep formatting, TypeScript and lint above. Replace the test and build steps with the following sequence in a clean environment. Use only synthetic data and intercepted Google services.

```bash
npm run test:coverage
VITE_GOOGLE_CLIENT_ID=browser-test-public-client npm run build
PLAYWRIGHT_BROWSERS_PATH=.cache/ms-playwright npx playwright install --only-shell chromium
npm run test:e2e
npx playwright test --config playwright.preview.config.ts
npx playwright test --config playwright.send.config.ts
npm audit --omit=dev
npm audit
git diff --check
```

Once the workflow is on the default branch, use Actions → Quality checks → Run workflow. Select the candidate ref. Leave release off for standard checks or enable it for extended checks on the same runner. The equivalent CLI commands are alternatives.

```bash
gh workflow run ci.yml --ref main
gh workflow run ci.yml --ref main -f release=true
```

Review the exact commit, MIME and rendering boundaries, token and storage isolation, consent, blocked resources, dependency changes and release evidence before publication. Both audits surface failures, including accepted findings. Compare advisory IDs and exposure against the release report. Document accepted exceptions separately and stop for new material risks. A green PR alone does not authorize a release, merge, real-account access or deployment.
