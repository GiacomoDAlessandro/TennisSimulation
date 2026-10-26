# Reliable Player Search Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task by task.

**Goal:** Make player-to-match selection responsive and stable, and open point replay first.

**Architecture:** Share cached and in-flight all-surface match requests, prefetch on player selection, and consume them through a hook that ignores obsolete results. Render loading and retry states inside each player panel, preserve match selections on refresh, and set the court mode when selection changes. Run the two backend player-slot queries concurrently in the existing bounded executor.

**Tech Stack:** React 19, Next.js 16, browser fetch/localStorage, FastAPI, Python unittest, Node test runner, Playwright browser tests.

**Spec:** `docs/superpowers/specs/2026-10-24-player-search-design.md`

## Global Constraints

- Preserve the user's uncommitted analytics edits.
- Keep bulk point requests chunked and never cache empty player lists.
- Keep existing API contracts and styling; no deployment or database migration.
- Implement in the current workspace so the result includes the user's existing analytics edits; leave changes uncommitted for review.

## Review Focus

- Slow requests must show loading and must not show a false no-matches result.
- Revalidation must preserve the current match and replay position.
- Changing player or leaving a search must ignore older responses.
- A failed request must offer retry without losing player/surface selections.
- A single match must default to replay; multiple matches must retain aggregate serves.

### Task 1: Regression coverage

**Files:** `frontend/tests/player-search.spec.js`, `frontend/playwright.config.js`, `frontend/package.json`, `frontend/package-lock.json`, `frontend/.gitignore`.

- [x] Add a browser test runner using installed Chrome and a dedicated local frontend port; mock API data and control response timing.
- [x] Reproduce cached metadata refresh clearing a selected match, missing loading/retry UI, obsolete requests, and the serve-map default. Assert visible behavior and request counts.
- [x] Run against existing code and confirm failures describe the reported behavior.

### Task 2: Shared match loading and stable UI

**Files:** create `frontend/src/app/lib/playerMatches.js`, `frontend/src/app/lib/playerMatches.test.js`, `frontend/src/app/matchsimulator/hooks/usePlayerMatches.js`; modify `frontend/src/lib/cache.js`, `frontend/src/app/matchsimulator/page.js`, `frontend/src/app/progress/page.js`.

**Interfaces:** `getCachedPlayerMatches(name)` returns the existing `{data, fresh}` cache shape or null; `loadPlayerMatches(name)` returns a promise of all-surface matches and deduplicates in-flight calls; `usePlayerMatches(name, surface, enabled)` returns `{matches, loading, error, retry}`.

- [x] Write and run failing Node tests for request deduplication, fresh cache reuse, rejected-request retry, malformed-response rejection, and restricted storage.
- [x] Implement the shared loader with a bounded request timeout and safe storage reads, prefetch from player selection, and reuse it in Progress.
- [x] Implement the hook with cleanup that ignores outdated responses, cached results during refresh, and an explicit retry function.
- [x] Replace imperative response writes and match-array reset effects with the hook. Reset selected IDs only on a new search or an explicit user action.
- [x] Show disabled match picker plus loading text during initial loading; show errors and Retry, preserving cached matches if available.
- [x] Default single-match changes to point replay synchronously, with serve map available through the existing toggle.
- [x] Run Node and browser regressions; expect all relevant tests to pass.

### Task 3: Backend latency and final validation

**Files:** `backend/main.py`, `backend/test_player_matches_api.py`, `README.md`.

- [x] Write a Python regression using synchronization events to prove both indexed queries start before either completes; cover normalization, deduplication, surface filtering, pagination, cache reuse, and query failures.
- [x] Run the regression against serial queries and confirm failure; execute them concurrently through `SHARED_EXECUTOR` and verify it passes.
- [x] Document the new loading behavior and test commands.
- [x] Run all Node tests, Python tests, browser regressions, focused lint, production build, and `git diff --check`.
- [x] Review the final diff and report verification and any limits. Leave the work uncommitted.
