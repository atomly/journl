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

## Three separate concerns

| Question | Owner | Why it matters |
| --- | --- | --- |
| Which Node and pnpm run this checkout? | [mise configuration](../../mise.toml) and the root manifest | Local and CI installs must interpret workspace settings consistently |
| Which package may import a dependency? | Each consumer’s manifest | A clean workspace must be able to resolve every import it owns |
| Which version should consumers share? | [pnpm catalog](../../pnpm-workspace.yaml) and lockfile | A coordinated upgrade can be reviewed and reproduced across workspaces |

The shared content store avoids storing identical package contents for every
checkout. The project virtual store keeps the installed dependency graph and
its links inside the checkout. This distinction matters when Turbopack follows
imports and when [CI transfers a build](0011-production-browser-tests.md)
between jobs.

### Trace a shared development dependency

Both the app and UI package run stories. Each declares its own Storybook
dependencies and takes shared versions from the catalog. A catalog entry
alone does not make an import resolvable. Adding a root dependency just to
make a nested tool find it would obscure which package actually needs it.

The compiler exception in #561 illustrates the distinction between sharing a
version and requiring a particular API. Storybook’s documentation generator
needed the older compiler API. The workspaces kept one compiler for normal
type checking and explicitly selected a separately named dependency for
documentation generation.

## Consequences

Shared upgrades have one version to review, but each consumer still needs
compatibility checks. An upgrade that satisfies the web app can still break
a peer constraint in the editor or the component previews.

If a clean install fails, first identify the importing package. A missing
direct dependency, an undeclared upstream type peer and two incompatible
version ranges are different problems. The workspace declares known missing
peers explicitly. Broad hoisting or bundler aliases could make a developer’s
install work while leaving the production build dependent on incidental paths.

For a version change, check the frozen install, each affected workspace and
the production build. Include both Storybooks when changing their shared
tooling. A successful type check does not exercise documentation generation.

## Evidence

- Compare the [web](../../apps/web/package.json) and [UI](../../packages/ui/package.json) manifests with the [Storybook compiler selection](../../packages/ui/.storybook/main.ts).
- [#431](https://github.com/atomly/journl/pull/431) adopted project-local dependency links and explicit peers.
- [#561](https://github.com/atomly/journl/pull/561) aligned shared dependencies in the pnpm catalog.
- See the [tool pins](../../mise.toml), [catalog](../../pnpm-workspace.yaml) and [UI manifest](../../packages/ui/package.json).
