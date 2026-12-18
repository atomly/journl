# 0013 · Keep workspace dependencies explicit and align shared versions

Accepted · 2026-12-18 · Retrospective

## Context

Separate version ranges had drifted across workspaces. Some tooling needed
specific peer dependencies. A package that works only because another workspace
installed a dependency can fail in a clean build.

## Decision

Pin the tools through mise. Use pnpm’s project virtual store with the shared
content store. Declare dependencies and peers in the consuming manifests. Put
versions used by multiple workspaces in the pnpm catalog and reference those
entries from each manifest.

## Consequences

Shared upgrades have one version to review, but each consumer still needs
compatibility checks. If a tool needs another compiler API, give it an explicit
dependency. The Storybook configuration in PR #561 used a compiler alias so
documentation generation could use a different version from type checking.

## Evidence

- [#431](https://github.com/atomly/journl/pull/431) adopted project-local dependency links and explicit peers.
- [#561](https://github.com/atomly/journl/pull/561) aligned shared dependencies in the pnpm catalog.
- See the [tool pins](../../mise.toml), [catalog](../../pnpm-workspace.yaml) and [UI manifest](../../packages/ui/package.json).
