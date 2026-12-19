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

## How the build reaches a browser

```mermaid
flowchart TD
    Source[Checkout and pinned dependencies] --> Build[Production build]
    Cache[Next compilation cache] -.-> Build
    Build --> Archive[Archive production output with links intact]
    Archive --> C[Chromium shards]
    Archive --> W[WebKit shards]
    Local[Local checkout] --> Dev[Development server by default]
    Local --> Existing[Explicit build mode uses existing output]
```

A compilation cache helps the next build. The artifact identifies what the
browser jobs actually execute. Treating those as interchangeable would allow
jobs to compile different output or depend on the order in which routes were
visited. The jobs restore the archive into a checkout with the corresponding
[dependency layout](0013-workspace-dependencies.md). Runtime links under
`.next/node_modules` can point into that layout. Copying only regular files
can break resolution even when the original build passed.

The server checks for the build before starting in build mode. Rebuilding on
demand would hide a missing artifact. Local Workflow data belongs to a
different lifecycle and stays outside disposable build output.

### What production mode exposed

Production enables authentication rate limiting. The test server disables it
for the fixture and reuses a signed-in account within a worker. A sign-out
test can invalidate that session, so the fixture has to restore it. The
browser suite therefore cannot establish the behavior of production rate
limiting.

A development-only scripted agent also made some flows unavailable in build
mode. The later [test writer](../../apps/web/src/testing/browser/document-writer.ts)
lets browser tests exercise the same document path against built code.

## Consequences

All browser jobs exercise the same output. They depend on a successful build and
a compatible dependency layout. Local build-mode runs need a fresh build because
the test server never rebuilds it. Test fixtures still control services and
credentials, so a passing run cannot establish live provider behavior.

When a browser test fails, distinguish a missing build from a route that
failed to load and a control that moved during interaction. In #589 an editor
column could still be scrolling when the test tried to hover it. Waiting
for the column reveal tests the actual precondition. Raising a global timeout
would leave that race intact.

## Evidence

- [Browser fixtures](../../apps/web/src/testing/browser/fixtures.ts) show how sign-in and worker state are managed.
- [#467](https://github.com/atomly/journl/pull/467) split browser coverage across CI jobs.
- [#589](https://github.com/atomly/journl/pull/589) shared the production build across jobs.
- [#554](https://github.com/atomly/journl/pull/554) added a test writer that works in build mode.
- See the [CI workflow](../../.github/workflows/ci.yml) and [browser server](../../apps/web/src/testing/browser/server.ts).
