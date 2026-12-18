# 0011 · Run CI browser tests against one production build

Accepted · 2026-12-18 · Retrospective

## Context

With the development server, the first visit to each route could trigger
compilation during a timed browser interaction. Each parallel job repeated that
work. A loading screen could outlast the test even when the built route worked.

## Decision

Build the app once in CI. Pack the production output as a tar archive to
preserve dependency links. Omit compilation caches, development output and local
Workflow data. Each browser job unpacks that artifact and starts the existing
build. Local tests default to development mode.

## Consequences

All browser jobs exercise the same output. They depend on a successful build and
a compatible dependency layout. Local build-mode runs need a fresh build because
the test server never rebuilds it. Test fixtures still control services and
credentials, so a passing run cannot establish live provider behavior.

## Evidence

- [#467](https://github.com/atomly/journl/pull/467) split browser coverage across CI jobs.
- [#589](https://github.com/atomly/journl/pull/589) shared the production build across jobs.
- [#554](https://github.com/atomly/journl/pull/554) added a test writer that works in build mode.
- See the [CI workflow](../../.github/workflows/ci.yml) and [browser server](../../apps/web/src/testing/browser/server.ts).
