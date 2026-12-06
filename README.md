<div align="center">
  <img src="docs/images/website-preview.png" alt="Website Preview" width="720" />
  <h1><a href="https://journl-snowy.vercel.app/">Journl</a></h1>
</div>

<p align="center">
  <a href="https://journl-snowy.vercel.app/">
    <img src="https://img.shields.io/badge/Website-journl-111111?logo=vercel&logoColor=white" alt="https://journl-snowy.vercel.app/" />
  </a>
</p>

<p align="center">
  Open source AI-driven journaling app that turns daily writing into structured reflection.
</p>

---

## Repository Structure

This is a monorepo powered by [Turborepo](https://turborepo.dev/) and
[pnpm](https://pnpm.io/).

- Workspace layout is defined in [`pnpm-workspace.yaml`](./pnpm-workspace.yaml).
- Shared task pipeline and env wiring live in [`turbo.json`](./turbo.json).

---

## What Lives Here

- **Web app:** [`apps/web`](./apps/web), including marketing pages,
  authenticated journaling views, API routes, and editor UI.
- **Shared packages:** [`packages`](./packages) for auth, database access,
  usage domain logic, the framework-independent [`document contract`](packages/document/README.md),
  the [`BetterEditor engine and React UI`](packages/better-editor/README.md),
  reference previews, shared UI primitives.
- **Local dev utilities:** [`apps/drizzle-studio`](./apps/drizzle-studio) and
  [`apps/stripe`](./apps/stripe).
- **Agents & Contributor guidance:** [`AGENTS.md`](./AGENTS.md).

---

## Architecture Entry Points

Use these paths as the fastest way to understand the product and core systems.

- **App surfaces:** [`apps/web/src/app`](./apps/web/src/app)
- **Journal experience:** `apps/web/src/app/(app)/journal`
- **API routes:** [`apps/web/src/app/api`](./apps/web/src/app/api)
- **Chat UI:** `apps/web/src/components/chat` composes shadcn AI Elements from `@acme/ui` around the existing AI SDK chat.
- **Editor UI:** [`packages/better-editor`](./packages/better-editor), with app sessions and data integration in [`apps/web/src/components/editor`](./apps/web/src/components/editor)
- **AI/workflow logic:** [`apps/web/src/ai`](./apps/web/src/ai) and [`apps/web/src/workflows`](./apps/web/src/workflows)
- **Auth and usage guards:** [`apps/web/src/auth`](./apps/web/src/auth) and [`apps/web/src/usage`](./apps/web/src/usage)
- **DB schema and usage domain:** [`packages/db/src/schema.ts`](./packages/db/src/schema.ts) and [`packages/db/src/usage`](./packages/db/src/usage)

---

## Editor parity inventory

The [editor feature/content inventory](docs/editor-inventory/README.md) records the
installed editor contract, synthetic recovery fixtures, remaining production
uncertainty, and preservation checks for the Tiptap frontend migration on Journl-owned
block documents. Performance benchmarks are outside this migration scope.
Content checks run with `pnpm --filter @acme/document test:unit` and
`pnpm --filter @acme/better-editor test:unit`. Historical content fixtures run
through the document contract and current editor without a legacy editor dependency.

## Development Workflow

Use the scripts in [`package.json`](./package.json) as the canonical source for
day-to-day commands.

- Install the toolchain: `mise install` (Node 26 from `mise.toml`, pnpm 12.15.0 from `package.json`).
- Install dependencies: `mise run pnpm-install`
- Start development tasks: `mise run dev`
- Run quality gates: `pnpm check` and `pnpm typecheck`
- Build the workspace: `pnpm build`

Dependencies use a project-local virtual store and pnpm's shared global content
store. Main and worktrees keep separate dependency links while reusing package
files through hard links on the same filesystem. This layout supports the current
Workflow/Turbopack transforms. React type peers are declared explicitly in package
manifests and targeted `packageExtensions`.
After changing the dependency layout, stop Next processes and run `pnpm clean:cache`
before restarting.
CI dev servers disable the persistent Turbopack dev cache because each run uses
disposable services. Normal development and production builds retain caching.
Turbo caches and CI artifacts exclude dev output and Workflow state.
CI runs the individual check, typecheck, test, and build commands. Browser tests use
Playwright directly; install its browsers with the command below.

Renovate replaces Dependabot version updates. It covers npm workspace packages,
GitHub Actions, Node in `mise.toml`, and pnpm in `devEngines.packageManager`.
Updates stay in one cross-ecosystem group during Monday's 09:00–09:59 window in
`America/New_York`. Renovate polls within that window rather than starting at an
exact minute. Security updates bypass the weekly window. The organization's
Renovate GitHub App covers all repositories, so no Actions runner or bot token
is required. The configuration takes effect after it reaches the default branch.

Environment variables are loaded from a root `.env` file. See
[`turbo.json`](./turbo.json) for shared env names used by tasks.
If your local Postgres instance does not support TLS, set `POSTGRES_SSL_MODE=disable` in `.env` (default `auto` already disables SSL on loopback hosts).

For database workflows, use root scripts (`pnpm db:push`, `pnpm db:studio`) or
the dedicated utility app in [`apps/drizzle-studio`](./apps/drizzle-studio).

Database schema changes live in [`packages/db/src`](./packages/db/src) and are
applied through `pnpm db:push`, which runs Drizzle Kit's schema comparison and
update flow.

Editing a chat prompt or retrying a response creates a separate Mastra thread.
Each application load starts a fresh conversation, including after a reload.
Navigation keeps that conversation active. There are no chat creation or switching
controls while conversation management UX is deferred. Saved history remains intact.
Mastra owns saved history; requests send only new input or the
current tool continuation. Branching preserves chat history; it does not reverse
editor changes already saved by a tool. User-level working memory, including
preferences, remains shared across conversations and branches.

AI writing starts from chat. The application binds it to the current page or
journal entry, using highlighted text when present. The model does not choose an
editor ID. Explicit AI navigation rebinds writing only after the destination is
ready. New block IDs are assigned by the server and remain stable while streaming.
Generated blocks appear inline while the editor is locked. Scrolling keeps the changed line near the viewport center until the user scrolls away; Follow
writing resumes it. The accepted document and history remain intact during
streaming. Cancellation or failure restores them. Completed, validated edits use
the normal editor commit and save queue, with one Undo step. Mastra gives an
invalid operation batch up to two correction attempts with specific validation
feedback (three generation attempts total). Each chat request permits
one writing run; navigation and repeated tool calls cannot reset that allowance.
Retries go through chat and start a new run using the current page and selection. Cancellation, access/quota failures and
document conflicts stop without automatic correction.
The write tool takes no arguments. The writer receives the original user request
as its final user message, with actual recent conversation text for references
such as "write that recipe". Context is limited to 12 messages and 32,000 characters;
model-authored tool arguments are excluded.
Editing requests use the writing-capable model even when they also contain search
or navigation instructions. A completed writing action ends tool execution for
that request. The application stores and reports its actual outcome through native
Mastra history and AI SDK messages, without another model call. The writer reads
user preferences from native working memory without loading or changing chat history.
Public research runs through one server tool that returns bounded findings and source
links. The writer has no search tool and reuses that evidence, including during
validation corrections. Identical queries (ignoring case and whitespace) share one
in-flight result within an HTTP chat request. Different queries and later requests
can research again. Research token and hosted-search usage is accounted separately.
New tables start with one completed row. Each appended row or column is a separate
model operation, so completed structures appear while later ones are generated.
The model uses singular row/column fields; the server compiles these into the
existing document update contract. The stored document format is unchanged.
The stream compiler retains its current snapshot and folds adjacent table additions,
which avoids replaying earlier rows as separate full-table updates. Existing-cell
rewrites remain atomic. Timing logs separate first output, first complete operation,
and total generation time. Received output length and the last output gap help
identify slow output versus a stalled stream without logging writing.
Native generation limits
allow 120 seconds per attempt, 240 seconds per run, and 16,000 output tokens per attempt.
The first implementation supports exact selections inside one text block and
complete sibling blocks. Partial selections across blocks and structural rewrites
of partial inline selections return an error instead of expanding their scope.

Page and journal content saves require the version loaded by the editor. The
version check and write run in one transaction, including the first journal
entry for a date. Versions advance monotonically; retries keep the original
version so a lost response cannot apply a batch twice. Both editors retain local
drafts and pending saves across app navigation and journal row unmounts, warn
before leaving with unsaved changes, and offer retry, draft download, and explicit
conflict recovery. Page titles share the content save queue. A small header icon shows autosave status. A persistent notice identifies offline edits and save failures and offers
recovery at any scroll position and across navigation. Saving resumes on
reconnection; confirmed conflicts always require explicit recovery. Draft recovery keeps exact rich copies before
loading a newer saved version, with read-only viewing/copying and complete JSON
backup downloads. These copies live in the current tab, not durable browser
storage; importing backup files is not yet supported.

In development, add `?collaboration=1` to the URL of a disposable page and
choose **Enable collaboration**. Open the same page in two tabs. Use **Run
scripted agent** to rewrite its first paragraph and **Undo agent edit** to
reverse the rewrite. You can also ask Journl chat to edit the whole saved page
when your instance has a model provider configured. Clear any selection before
sending the request. The server saves block rows and Yjs state together, and
the browser receives the committed change through the session.
A stale tab checks for updates before it enables editing again. Use a local
database with the current Drizzle schema. Run the focused browser test with
`mise exec -- pnpm --filter @acme/web test:browser src/components/editor/page-collaboration.browser.spec.ts`.

Collaboration SSE uses a session connection for PostgreSQL notifications. When
`POSTGRES_URL` points to the Supabase shared pooler, Journl connects to the same
host on port 5432 and verifies its certificate with the Supabase root CA.
Writes keep their configured connection. Local and Supabase direct connections
also work. For other hosts, set `POSTGRES_LISTEN_URL` to a direct or session-mode
connection to the same database.
SSE carries committed Yjs updates for consecutive revisions. Editors use
tRPC to catch up when a revision is missing or an incremental update is
unavailable. When the listener fails, SSE reconnects with backoff.

Run `pnpm test:browser` to exercise the running Next.js application with
Playwright, including real journal/page editors and save recovery.

Library items use linked sibling ordering. Folder deletion records background
cleanup requests in the Drizzle-defined `folder_deletion_outbox` table within
the deletion transaction. The existing Vercel Workflow handles cleanup; initial
Library reads and the scheduled recovery workflow retry interrupted dispatches.

Tests are colocated with their source modules as `.spec.ts` or `.spec.tsx`;
database suites use `.integration.spec.ts`.

- `pnpm test`: run all unit, UI, database integration, and browser tests.
- `pnpm test:unit` runs Vitest unit and UI tests without Docker. Use these for logic, state transitions, and component contracts.
- `pnpm test:stories` runs the Vite-based Storybook component interactions and accessibility checks in Chromium without Docker.
- `pnpm test:integration` exercises real database queries and transactions against disposable PostgreSQL.
- `pnpm --filter @acme/web test:browser` runs functional Playwright tests for user workflows across the running app.

The full suite and integration shortcut require a running Docker-compatible
container runtime, such as Docker Desktop or Colima. They fail if it is unavailable
rather than skipping database tests. Vitest global setup uses Testcontainers to
start PostgreSQL 17 on a random port, passes its connection to the shared fixture
through Vitest's provided context, and stops the container after the run. No
database URL or application environment file is needed locally or in CI.

Each suite uses `src/testing/postgres.ts` to create a unique disposable database,
build its tables from the actual Drizzle definitions, and drop it afterward,
including when setup fails. Select the tables and foreign-key dependencies needed
by the suite; keep queries and transactions real, and mock external providers and
queue dispatch. The unit configuration excludes integration suites. CI runs both
shortcuts in separate jobs, using the same commands as local development without
a separately configured database service. Integration tasks are never cached.

Browser acceptance uses Playwright Test with desktop Chromium and mobile WebKit.
Install browsers once with `pnpm --filter @acme/web exec playwright install --with-deps chromium webkit`,
then run `pnpm test:browser`. It requires Docker, provisions its own disposable
PostgreSQL database from Drizzle definitions, seeds fixture accounts, and signs in
through Better Auth's normal API. It never reads the root `.env` or uses an
application database URL. The runner owns the local server on port 3100 and
refuses to reuse an existing server. CI runs Playwright's native file-level
shards over the full functional suite, with one worker per shard because tests
within a server share fixture records. Each shard uploads a JSON result summary
and failure artifacts. The Storybook component job runs separately.

For real-provider writing acceptance, set `BROWSER_TEST_OPENAI_API_KEY` and run
`pnpm --filter @acme/web test:browser ai-writing.live.browser.spec.ts --project=desktop-chromium`.
This opts into paid OpenAI calls through the real chat and writer routes, using
the same disposable database and fixture accounts. It checks page creation,
unfocused edits, selected text, navigation, structured content, and reload
persistence. The ordinary browser suite excludes live-provider specs and uses a fake key.

`pnpm test` includes browser acceptance as well as unit and database tests; install
its browser dependencies before running it. Unit tests remain Docker-free.

Recurring Explore refresh and folder cleanup recovery jobs remain required
runtime functionality.

Stop development and test processes before running `pnpm clean:cache` to remove
generated Next and Turbo caches. Workflow state and failure reports are preserved.
Local Workflow state lives in `apps/web/.workflow-data`, outside Next's build
output. Browser tests use a separate temporary directory. Keep existing local
Workflow data when changing build or storage settings.

---

## License

This project is licensed under the MIT License. See [`LICENSE`](./LICENSE).
