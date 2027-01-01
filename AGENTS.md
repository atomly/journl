Read [README.md](README.md) for setup and commands, and [CONTRIBUTING.md](CONTRIBUTING.md) for scope, validation and pull requests.

## Never build UI primitives by hand

Every list, picker, combobox, menu, popover, dialog, drawer, tooltip, toast,
tab, button and input comes from `@acme/ui`, which has them from
shadcn. This holds for the app, for BetterEditor and for bug fixes.

1. **Use what `@acme/ui` has.**
2. **If it isn't there, install it from shadcn** into `@acme/ui`. Check the current Base UI registry first. [`packages/ui/README.md`](packages/ui/README.md) says how.
3. **If it has a mistake, repair it in `@acme/ui`** or use it differently. Never replace it with your own version, not even to fix a bug.
4. **If nothing fits, stop before you write it.** Show the user the code that blocks the shared one and wait for a yes. Passing tests, identical pixels or a small diff are not a reason to go on.

You are building a primitive by hand if you write any of these outside `packages/ui`:

- a `role` such as `listbox`, `option`, `combobox`, `menu`, `dialog` or `tab` on a plain element
- your own `aria-activedescendant`, arrow keys through a list, focus trap, or placing of a popup
- a bare `<button>`, `<input>`, `<select>` or `<textarea>`
- an import from `@base-ui/react`, `cmdk` or `@floating-ui/react`
- a `biome-ignore` for an accessibility rule

Older code that still does this is a leftover to clean up ([#843](https://github.com/atomly/journl/issues/843)), not an example. Reviewers, people and agents, don't approve or merge a pull request that adds to it.

## Write conventional tests

Read the `playwright-cli` skill before you write or change a browser test, and
`write-stories` before a story. Where a skill allows retries or fixed waits, this
file and [CONTRIBUTING.md](CONTRIBUTING.md#validation) win: we use none of them.

1. **Test at the lowest level that can show it.** Logic belongs in Vitest, one component in its story, and only a flow through the running app in Playwright.
2. **Do what a person does, and check what a person sees.** Find things with `getByRole`, `getByLabel` or `getByText`, and use assertions that wait by themselves, such as `toBeVisible`.
3. **Keep it short enough to read as a description of the feature.**

Don't write these in a browser test:

- a script in the page that records, changes or replaces what the app does (`addInitScript`, or `evaluate` for more than reading a value)
- made-up events (`dispatchEvent`) in place of a real click, key or scroll
- counting frames or redraws, or comparing positions to find out if something is ready
- a loop that repeats an action until it works (`toPass` around a click or a mouse move)
- a click at a chosen offset, to miss something that is in the way

If a test seems to need one of them, the app doesn't show a state that people need too, or the test belongs at a lower level. Fix that, or stop and ask the user. Older tests that do this are leftovers, not examples.

## Working in this repository

- Use mise and the pinned pnpm version. Use `virtualStoreType: project` with pnpm’s shared content store. Do not interpolate YAML enum values or relocate dependencies outside the checkout. Clear generated Next caches after layout changes.
- Declare dependencies and peers in package manifests. Use explicit missing peer declarations instead of `addMissingPeerTypes` or `.pnpmfile.cjs`, hoisting exceptions, vendor patches, or readers of pnpm's internal metadata.
- When more than one workspace uses a dependency, keep its version in the `catalog` in `pnpm-workspace.yaml` and write `catalog:` in each manifest, so every workspace gets the same version.
- Change a database's structure only through the Drizzle schema and `pnpm db:push`. Don't run hand-written SQL that changes tables, columns, indexes or constraints, and don't edit them in Supabase or Drizzle Studio. Preview with `pnpm --filter @acme/db push --explain` first, and don't use `--force` on a database with real data. If push can't make a change, fix the schema or open an issue. [#636](https://github.com/atomly/journl/issues/636) tracks the move to committed migrations.
- Read the `drizzle` skill before changing schemas, queries or `drizzle.config.ts`. Reinstall it from the matching tag when you upgrade `drizzle-kit`.
- Each app and package exports one `env` from its `env.ts`. Other code reads settings from it and never chooses between them. Pass values worked out from other settings through `runtimeEnv` and declare them in the schema.
- Run the existing Playwright tests directly. Install their browser binaries and OS dependencies when needed. Do not create Docker validation wrappers, copied CI workspaces, custom test images, or global npm tool installs.
- Use Docker only for test services that need it. Preserve running workloads, database volumes, Workflow data, and useful failure evidence. Inspect stopped containers before removing them; never blanket-prune volumes.
- Stop builds and servers before cleaning caches. Keep persistent Workflow state outside `.next`. Preserve `.workflow-data` during cleanup. Keep reports once, avoid nested artifact copies, and remove temporary resources after success, failure, or cancellation.
- Cache production output only. Exclude `.next/dev` and Workflow state from Turbo caches and build artifacts.
- Before Next.js changes, read the installed guides in `apps/web/node_modules/next/dist/docs`. Keep Next-generated guidance out of the change set.
- Use Turbopack. Do not add Webpack overrides or loader/watch-path patches to conceal unsupported dependency layouts. Verify production builds after toolchain changes.
- Report actual failures and skips; never imply browser acceptance passed from unit tests or static checks.
- For editor work, follow [BetterEditor guidance](packages/better-editor/AGENTS.md) and the [web app guidance](apps/web/src/AGENTS.md). See [the document contract](packages/document/README.md) before changing stored content.
- Follow the [documentation conventions](CONTRIBUTING.md#documentation). Write lasting decisions as high-level designs in [docs/decisions](docs/decisions/README.md). Trace a concrete case and its failure modes, explain trade-offs and cite the evidence. Use Mermaid when it clarifies the design. Keep temporary logs outside tracked source.
- Keep reusable UI primitives in `@acme/ui` and app compositions in Journl. Use native Base UI `render`, explicit non-native button semantics, and real styled links for navigation. Do not reintroduce owned `asChild` shims or Slot adapters. Verify shadcn install destinations with a dry run.

- Avoid type casts (`value as Type`). Narrow with `instanceof` or `in`, validate with Zod, annotate, or use `satisfies`. Biome reports casts as errors, except in tests and stories, where they are warnings. If a cast can't be avoided, add a `biome-ignore` comment that says why.

- Name source files in `kebab-case`, including components, stories, and specs: `document-notice.stories.tsx`, not `DocumentNotice.stories.tsx`. Keep names that a tool requires, such as `README.md`, `SKILL.md`, and Next.js route files.

- Compose chat with Base UI AI Elements and native AI SDK state. Keep application chat behavior out of shared UI primitives; do not restore assistant-ui runtime adapters.

- Manage project skills in `apm.yml`, then run `mise exec -- apm install`. Only add skills that the project they are about publishes itself. Don't edit installed skills or `apm.lock.yaml` by hand. Claude finds them through the link `.claude/skills`, and our own skills live in the same folder.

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
