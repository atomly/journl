# BetterEditor

BetterEditor is a block editor for typed documents. Use its document
operations on the server, mount an editor in the browser, or compose React
views. The host chooses content, presentation, transport and storage.

## Build an editor

Start with [the integration guide](skills/better-editor/SKILL.md). It links
to examples for document definitions, headless edits, React and collaboration.
Import individual modules from [the package exports](package.json).

## Work in this repository

Run these commands from the workspace root.

```sh
mise exec -- pnpm --filter @acme/better-editor typecheck
mise exec -- pnpm --filter @acme/better-editor test:unit
mise exec -- pnpm --filter @acme/better-editor test:keys
mise exec -- pnpm --filter @acme/better-editor bench
```

`test:keys` runs the `*.keys.spec.ts` files. They press real keys in Chromium and
WebKit, without the app or a server. The files where a phone can differ also run
with the settings of an iPhone and an Android phone. Install both browsers with
`mise exec -- pnpm --filter @acme/better-editor exec playwright install --with-deps chromium webkit`
when needed.

The benchmark measures document conversion and cached delivery. Measure
typing latency in a browser.

## Maintain the integration guide

The package ships one [TanStack Intent](https://tanstack.com/intent/latest)
skill. Update its linked examples when changing public behavior. Check the
skill and load it as a consumer from any workspace.

```sh
mise exec -- pnpm --workspace-root exec intent maintainer validate packages/better-editor/skills
mise exec -- pnpm --workspace-root exec intent load @acme/better-editor#better-editor
```
