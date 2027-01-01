Read [README.md](README.md) for setup and commands, and [CONTRIBUTING.md](CONTRIBUTING.md) for scope, validation, documentation and pull requests. Before you start, read the page for your task in the [`contributing` skill](.agents/skills/contributing/SKILL.md): tests, debugging, UI components, libraries or the editor.

If the code around you goes against a rule here, follow the rule. Old code isn't an example.

## Always

- **Look before you build.** Our packages, shadcn's registry or a newer version of a library may have it already.
- **Keep one owner for each fact.** If a repair needs a second copy of some state, find the first one and repair that.
- **Say what failed and what you skipped.** Unit tests and static checks don't show that something works in a browser. Never hide the errors of a command whose answer decides something, such as with `2>/dev/null` or `| tail`.
- **Stop and ask when a rule is in your way.** A passing test, identical pixels or a small diff are not a reason to go past it.

## Never build UI primitives by hand

Every list, picker, combobox, menu, popover, dialog, drawer, tooltip, toast, tab, button and input comes from `@acme/ui`, which has them from shadcn. This holds for the app, for BetterEditor and for bug fixes.

1. **Use what `@acme/ui` has.**
2. **If it isn't there, install it from shadcn** into `@acme/ui`. Check the current Base UI registry first. [`packages/ui/README.md`](packages/ui/README.md) says how.
3. **If it has a mistake, repair it in `@acme/ui`** or use it differently. Never replace it with your own version, not even to fix a bug.
4. **If nothing fits, stop before you write it.** Show the user the code that blocks the shared one and wait for a yes.

You are building a primitive by hand if you write any of these outside `packages/ui`:

- a `role` such as `listbox`, `option`, `combobox`, `menu`, `dialog` or `tab` on a plain element
- your own `aria-activedescendant`, arrow keys through a list, focus trap, or placing of a popup
- a bare `<button>`, `<input>`, `<select>` or `<textarea>`
- an import from `@base-ui/react`, `cmdk` or `@floating-ui/react`
- a `biome-ignore` for an accessibility rule

Reviewers, people and agents, don't approve or merge a pull request that adds one.

Compose parts with Base UI's `render`, and use real links for navigation. What belongs to Journl, such as the behavior of the chat, stays in the app.

## Tests

1. **Choose the level first.** A rule is a unit test. Keys, the cursor and pasting in a note are key tests. One component is a story. Several parts together, or anything that could lose text, is a browser test. If a test has to fake the browser, it belongs one level up.
2. **Do what a person does, and check what a person sees.** Find things with `getByRole`, `getByLabel` or `getByText`, and use assertions that wait by themselves.
3. **Keep it short enough to read as a description of the feature.**
4. **Find the cause of every failure.** Never start a test again to get it green.

Don't write these in a browser test:

- a script in the page that records, changes or replaces what the app does (`addInitScript`, or `evaluate` for more than reading a value)
- made-up events (`dispatchEvent`) in place of a real click, key or scroll
- counting frames or redraws, or comparing positions to find out if something is ready
- a loop that repeats an action until it works (`toPass` around a click or a mouse move)
- a click at a chosen offset, to miss something that is in the way
- retries or fixed waits, also where a skill or a guide allows them

If a test seems to need one of them, the app doesn't show a state that people need too, or the test belongs at another level. Fix that, or stop and ask.

Run the Playwright tests directly, and install their browsers when needed. Don't wrap them in Docker images or copies of the repository.

A story renders one component, next to its file, without routes, providers or credentials. Read the `write-stories` skill first. Repair a fault in the component, not in the story.

## When main or the merge queue is red

Repair it first. Nothing else merges until it's green, and nobody cancels a run of main.

## Libraries and tools

- **Before you work around a fault in a library,** run the failing test on its newest version, and search its tracker and change list. Ask with `pnpm view <package> version` and read the whole answer. `npm` doesn't run here.
- **Mark a workaround that stays:** `Workaround for <package> <version>: <address of the issue>`, and one sentence on what goes wrong. Each upgrade searches for it.
- Don't patch packages, read their private fields, or hide a wrong dependency with `.pnpmfile.cjs`, `addMissingPeerTypes` or hoisting. Declare what is missing in the manifest.
- Use mise and the pinned pnpm. If more than one workspace uses a dependency, its version goes into the `catalog` in `pnpm-workspace.yaml`.
- Read a tool's installed guides before you change how we use it: `apps/web/node_modules/next/dist/docs` for Next.js, and the skills for the rest. We build with Turbopack, without Webpack settings. After a change of tools, check a production build.
- Cache only production output in Turborepo, not `.next/dev` or the state of Workflow.
- Add a skill only if the project that it is about publishes it. List it in `apm.yml`, run `mise exec -- apm install`, and don't edit the installed files.

## Database and settings

- Change a database's structure only through the Drizzle schema and `pnpm db:push`. Don't run hand-written SQL that changes tables, columns, indexes or constraints, and don't edit them in Supabase or Drizzle Studio. Preview with `pnpm --filter @acme/db push --explain` first, and don't use `--force` on a database with real data. If push can't make a change, fix the schema or open an issue.
- Read the `drizzle` skill before you change schemas, queries or `drizzle.config.ts`.
- Each app and package exports one `env` from its `env.ts`. Other code reads settings from it and never chooses between them. Pass values worked out from other settings through `runtimeEnv` and declare them in the schema.

## Code

- Don't silence Biome to get past it. Instead of a type cast, narrow with `instanceof` or `in`, validate with Zod, annotate, or use `satisfies`. If a `biome-ignore` can't be avoided, it says why.
- Read the guidelines of the part you change: [BetterEditor](packages/better-editor/AGENTS.md) and the [web app](apps/web/src/AGENTS.md). Read [the document contract](packages/document/README.md) before you change stored content.

## You share this computer and this repository

- Leave other people's servers, containers, database volumes, uncommitted files and `.workflow-data` alone. Look into a stopped container before you remove it, and never prune volumes.
- Use Docker only for test services that need it.
- Stop your own builds and servers before you clean a cache. Remove your temporary files when you are done, also after a failure, and keep logs out of the repository.

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
