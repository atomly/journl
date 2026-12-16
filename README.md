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
- **Document saving and live editing:** [`apps/web/src/documents`](./apps/web/src/documents)
- **AI/workflow logic:** [`apps/web/src/ai`](./apps/web/src/ai) and [`apps/web/src/workflows`](./apps/web/src/workflows)
- **Auth and usage guards:** [`apps/web/src/auth`](./apps/web/src/auth) and [`apps/web/src/usage`](./apps/web/src/usage)
- **DB schema and usage domain:** [`packages/db/src/schema.ts`](./packages/db/src/schema.ts) and [`packages/db/src/usage`](./packages/db/src/usage)

---

## Development Workflow

Use the scripts in [`package.json`](./package.json) as the canonical source for
day-to-day commands. Tool versions are pinned in [`mise.toml`](./mise.toml) and
`package.json`.

- Install the toolchain: `mise install`
- Install dependencies: `mise run pnpm-install`
- Start development tasks: `mise run dev`
- Run quality gates: `pnpm check` and `pnpm typecheck`
- Build the workspace: `pnpm build`

Stop development and test processes before running `pnpm clean:cache`. Run it
after changing the dependency layout. Keep `apps/web/.workflow-data`, which holds
local Workflow state.

### Environment

Copy [`.env.example`](./.env.example) to `.env` in the repository root and fill it
in. The comments there explain each setting.

- If your local Postgres does not support TLS, set `POSTGRES_SSL_MODE=disable`.
- If `POSTGRES_URL` points to a transaction pooler (port 6543 on Supabase), set
  `POSTGRES_LISTEN_URL` to a session-mode or direct connection to the same
  database (port 5432). Without it, edits save but other tabs do not update live.

### Database

Edit the schema in [`packages/db/src`](./packages/db/src), then apply it with
`pnpm db:push`. It changes the database that `POSTGRES_URL` points to, so check the
target first. Browse data with `pnpm db:studio`.

### Documents and live editing

Start in [`apps/web/src/documents`](./apps/web/src/documents) to change how writing
is saved, shared between tabs, or edited by agents. To make another kind of document
editable, add a `DocumentSource` in
[`document-session.ts`](./apps/web/src/components/editor/document-session.ts).
Read the [editor content inventory](docs/editor-inventory/README.md) before changing
stored block types.

## Tests

Keep tests next to their source. Use `.spec.ts` or `.spec.tsx` for unit and UI tests,
`.integration.spec.ts` for database tests, and `.browser.spec.ts` for browser tests.

- `pnpm test:unit`: logic, state changes, and component behavior.
- `pnpm test:stories`: component stories and accessibility checks.
- `pnpm test:integration`: database queries and transactions. Needs Docker.
- `pnpm test:browser`: user workflows in the running app. Needs Docker.
- `pnpm test`: unit, integration, and browser tests.

Install the browsers once:

```sh
pnpm --filter @acme/web exec playwright install --with-deps chromium webkit
```

To test AI writing against the real OpenAI API, set `BROWSER_TEST_OPENAI_API_KEY`.
This makes paid calls:

```sh
pnpm --filter @acme/web test:browser ai-writing.live.browser.spec.ts --project=desktop-chromium
```

---

## License

This project is licensed under the MIT License. See [`LICENSE`](./LICENSE).
