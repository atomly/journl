# Journl

[![Open the app](https://img.shields.io/badge/app-open_Journl-c4ccff)](https://journl-snowy.vercel.app)
[![View the component stories](https://img.shields.io/badge/Storybook-view_stories-FF4785?logo=storybook&logoColor=white)](https://atomly.github.io/journl/)

Journl is an open-source app for keeping a daily journal and organizing notes.
Use pages to collect related ideas, then ask the AI assistant to find connections
across your writing.

<a href="https://journl-snowy.vercel.app/">
  <img src="docs/images/website-preview.png" alt="Journl homepage showing A notebook for everyday life and a preview of the workspace" width="960">
</a>

## Run locally

From the repository root, use [mise](https://mise.jdx.dev/) to install the
project’s pinned tools and dependencies.

```sh
mise install
mise run pnpm-install
```

Copy [`.env.example`](.env.example) to `.env` if you don’t already have one.
Set `POSTGRES_URL` to a development database. For a direct connection, remove
the example `POSTGRES_LISTEN_URL` so it defaults to the same URL. If you use a
transaction pool, set `POSTGRES_LISTEN_URL` to a direct or session-mode URL for
the same database. Fill in credentials for the services you use.

To run Supabase locally, start Docker and run
`mise exec -- pnpm supabase:start`.

Check that `POSTGRES_URL` points to the database you want to change, then
follow the [upgrade steps](#upgrading-a-database-with-existing-notes) if it
contains pre-workspace data. For an empty database, preview and apply the
schema, then start development.

```sh
mise exec -- pnpm --filter @acme/db push --explain
mise exec -- pnpm db:push
mise run dev
```

### Upgrading a database with existing notes

Back up the database and pause the app and background jobs for both pushes.
Review each preview before applying it. Stop if Drizzle proposes to truncate
data. Use the schema for all structural changes.

```sh
mise exec -- pnpm --filter @acme/db push --config=drizzle.workspace-expand.config.ts --explain
mise exec -- pnpm db:push -- --config=drizzle.workspace-expand.config.ts
mise exec -- pnpm --filter @acme/db backfill:workspaces
mise exec -- pnpm --filter @acme/db push --explain
mise exec -- pnpm db:push
```

The first push adds temporary empty workspace keys and releases the old
Explore ownership constraints. The backfill creates Personal for each account,
fills only empty keys and checks ownership, counts, identities and page
order in one transaction. If it fails, investigate the reported mismatch and
rerun the backfill before the final push. That push removes the defaults and
enforces workspace ownership. Confirm the preview reports no changes before
restarting. Use the normal schema for all later pushes.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) before you open an issue or pull
request. Read [AGENTS.md](AGENTS.md) for project conventions. See the
[documentation index](docs/README.md) for package guides, design references
and [architecture decisions](docs/decisions/README.md).

Start in [apps/web](apps/web) for the application or [packages](packages) for
shared code. Saving, live editing between tabs and agent edits start in
[apps/web/src/documents](apps/web/src/documents). See the
[UI package guide](packages/ui/README.md#stories) for Storybook.

Run unit tests with `mise exec -- pnpm test:unit`. The full suite requires
Docker and Playwright browsers.

```sh
mise exec -- pnpm --filter @acme/web exec playwright install --with-deps chromium webkit
mise exec -- pnpm test
```

To run the browser tests against a production build, as CI does:

```sh
mise exec -- pnpm --filter @acme/web build
BROWSER_TEST_SERVER=build mise exec -- pnpm --filter @acme/web test:browser
```

See [package.json](package.json) for all workspace commands and
[mise.toml](mise.toml) for setup tasks.

## License

[MIT](LICENSE)
