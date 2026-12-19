Read [README.md](README.md) for setup and commands, and [CONTRIBUTING.md](CONTRIBUTING.md) for scope, validation and pull requests.

- Use mise and the pinned pnpm version. Use `virtualStoreType: project` with pnpm’s shared content store. Do not interpolate YAML enum values or relocate dependencies outside the checkout. Clear generated Next caches after layout changes.
- Declare dependencies and peers in package manifests. Use explicit missing peer declarations instead of `addMissingPeerTypes` or `.pnpmfile.cjs`, hoisting exceptions, vendor patches, or readers of pnpm's internal metadata.
- When more than one workspace uses a dependency, keep its version in the `catalog` in `pnpm-workspace.yaml` and write `catalog:` in each manifest, so every workspace gets the same version.
- Fix a security alert by updating the package that brings in the vulnerable one. If no update exists and the vulnerable code can't run in Journl, dismiss the alert and say why. Don't add an override for it: nothing removes it later.
- Change a database's structure only through the Drizzle schema and `pnpm db:push`. Don't run hand-written SQL that changes tables, columns, indexes or constraints, and don't edit them in Supabase or Drizzle Studio. Preview with `pnpm --filter @acme/db push --explain` first, and don't use `--force` on a database with real data. If push can't make a change, fix the schema or open an issue. [#636](https://github.com/atomly/journl/issues/636) tracks the move to committed migrations.
- Read the `drizzle` skill before changing schemas, queries or `drizzle.config.ts`. Reinstall it from the matching tag when you upgrade `drizzle-kit`.
- Each app and package exports one `env` from its `env.ts`. Other code reads settings from it and never chooses between them. Pass values worked out from other settings through `runtimeEnv` and declare them in the schema.
- Run the existing Playwright tests directly. Install their browser binaries and OS dependencies when needed. Do not create Docker validation wrappers, copied CI workspaces, custom test images, or global npm tool installs.
- Use Docker only for test services that need it. Preserve running workloads, database volumes, Workflow data, and useful failure evidence. Inspect stopped containers before removing them; never blanket-prune volumes.
- Stop builds and servers before cleaning caches. Keep persistent Workflow state outside `.next`. Preserve `.workflow-data` and any legacy `.next/workflow-data` before builds or cleanup. Keep reports once, avoid nested artifact copies, and remove temporary resources after success, failure, or cancellation.
- Cache production output only. Exclude `.next/dev` and Workflow state from Turbo caches and build artifacts.
- Before Next.js changes, read the installed guides in `apps/web/node_modules/next/dist/docs`. Keep Next-generated guidance out of the change set.
- Use Turbopack. Do not add Webpack overrides or loader/watch-path patches to conceal unsupported dependency layouts. Verify production builds after toolchain changes.
- Report actual failures and skips; never imply browser acceptance passed from unit tests or static checks.
- Keep BetterEditor independent of Journl behavior, routes, persistence policy, menu choices, and styling. Consumers compose the experience. Do not add library presets or component-injection providers.
- Keep one BetterEditor package with explicit leaf exports and no barrels. Keep document/reference dependencies for now; do not add a second stored-content schema or speculative AI/server abstractions.
- Preserve draft/history, stored identities, selection, accessibility, read-only enforcement, and gesture cancellation. Resolve retained actions against current editor state.
- Prefer narrow subscriptions, targeted transactions, bounded geometry work, and optional presentation/highlighting. Measure performance and bundle claims.
- Follow the [documentation conventions](CONTRIBUTING.md#documentation). Write lasting decisions as high-level designs in [docs/decisions](docs/decisions/README.md). Trace a concrete case and its failure modes, explain trade-offs and cite the evidence. Use Mermaid when it clarifies the design. Keep temporary logs outside tracked source.
- Keep reusable UI primitives in `@acme/ui` and app compositions in Journl. Use native Base UI `render`, explicit non-native button semantics, and real styled links for navigation. Do not reintroduce owned `asChild` shims or Slot adapters. Verify shadcn install destinations with a dry run.

- Avoid type casts (`value as Type`). Narrow with `instanceof` or `in`, validate with Zod, annotate, or use `satisfies`. Biome reports casts as errors, except in tests and stories, where they are warnings. If a cast can't be avoided, add a `biome-ignore` comment that says why.

- Name source files in `kebab-case`, including components, stories, and specs: `document-notice.stories.tsx`, not `DocumentNotice.stories.tsx`. Keep names that a tool requires, such as `README.md`, `SKILL.md`, and Next.js route files.

- Compose chat with Base UI AI Elements and native AI SDK state. Keep application chat behavior out of shared UI primitives; do not restore assistant-ui runtime adapters.

- Manage project skills with `mise exec -- pnpm skills add <source> --skill <name> --agent codex --copy --yes`. Let the CLI generate `skills-lock.json`; do not edit it manually.

## Component stories

Keep stories next to the component they cover. Stories for `@acme/ui`
primitives live in `packages/ui/src` and use its Storybook; stories for Journl
components live in `apps/web/src` and use the app's Storybook. Stories render
components only: keep routes, providers and service credentials out of them.
Read `packages/ui/README.md` and the official project-level Storybook skills
before editing stories. Fix component defects in the component; do not mask
them in stories.

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
