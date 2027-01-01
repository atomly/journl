# Write a test

## Choose the level

Start at the top and take the first row that fits.

| What you test | Level | File | Run |
| --- | --- | --- | --- |
| A rule: what goes in, what comes out | Unit test | `*.spec.ts` | `pnpm test:unit` |
| A query or a transaction | Test with a database | `*.integration.spec.ts` | `pnpm test:integration` |
| Keys, the cursor or pasting in a note | Key test, in a real browser without the app | `*.keys.spec.ts` | `pnpm test:keys` |
| One component: how it looks and reacts | Story | `*.stories.tsx` | `pnpm test:stories` |
| Several parts together, saving, two tabs, or anything that could lose text | Browser test, with the whole app | `*.browser.spec.ts` | `pnpm --filter @acme/web test:browser <file>` |

Put `mise exec --` before each command.

**Go one level up** if the test has to

- make up positions or sizes
- replace more than two or three parts of the app
- use a trick to press a key

A test that fakes the browser can pass while the real thing is broken.

## Before you add one

1. Look for a test that already covers it. Extend that one, or replace it.
2. Ask what it costs. A browser test runs in two browsers, and five times in the
   pull request that changes it.
3. When you delete a test, write down each thing that it checks, and the line in
   another test that checks the same. Comparing names isn't enough.

## Write it

- **Do what a person does, and check what a person sees.** Find things by role,
  label or text.
- **One test tells one story.** If its name needs an "and", split it.
- **Go on until the next thing a person does.** After "Add row", type into the new
  row. Counting rows misses a cursor in the wrong place.
- **Each test makes its own data,** because all repeats share one database.
- **Wait for what a person waits for:** the new text, the closed menu, "Saved".
  Never wait for a time. A new address in the browser doesn't mean that the page
  is ready.

A key test, from [`shortcut-backspace.keys.spec.ts`](../../../../packages/better-editor/src/engine/shortcut-backspace.keys.spec.ts):

```ts
test("Backspace brings the typed characters back", async () => {
  const note = await openNote([text("")]);
  await click(note.getByRole("paragraph").first());
  await userEvent.keyboard("# ");
  await expect.element(note.getByRole("heading")).toBeVisible();
  await userEvent.keyboard("{Backspace}hello");
  await expect.poll(() => linesOf(note)).toEqual(["# hello"]);
});
```

`click` comes from `src/testing/note.ts` and holds the button for 100 ms, as a
person does. A click of 0 ms has hidden real faults. Move the mouse in small steps
for the same reason.

The helpers of the browser tests are in `apps/web/src/testing/browser`.

## Prove that it tests something

1. Break the code on purpose, and see the test fail.
2. For a bug, see it fail before the repair.
3. Run a browser test five times: add `--repeat-each=5`.

## When it gets hard

If you need a script in the page, a made-up event, a fixed wait or a loop that
tries again, stop. Either the test is at the wrong level, or the app doesn't show
a state that people need too. Say so in the pull request, or ask.

## Official guides

[Playwright: best practices](https://playwright.dev/docs/best-practices) ·
[Vitest: browser mode](https://vitest.dev/guide/browser/). Retries and fixed waits
appear there too. We don't use them.
