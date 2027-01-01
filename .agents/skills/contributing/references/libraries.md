# Upgrade a library, or work around its fault

## Before a workaround

Do this as soon as you think "the library does this". It takes minutes.

1. **Compare the versions.**

   ```sh
   mise exec -- pnpm view <package> version
   mise exec -- pnpm why <package>
   ```

   Use `pnpm`. `npm` refuses to run in this repository, and with hidden errors its
   answer looks like "nothing new".

2. **Run your failing test on the newest version.** A proof on our version shows that
   the library did this. It doesn't show that it still does.
3. **Search its tracker and its change list** since our version. Some projects moved
   away from GitHub, so follow the address in the newest `package.json`.
4. **Decide:**

| You found | Do |
| --- | --- |
| The newest version repairs it | Upgrade |
| It is reported, and open | Write the smallest workaround, with the address |
| Nobody reported it | Tell the maintainer. A report goes out in their name, so they decide, and some projects don't take text from agents |

## Write a workaround

```ts
// Workaround for prosemirror-view 1.42.6: <address of the issue>
// The cursor jumps back 20 ms after the focus.
```

Name our version, the newest version and the issue in the pull request too. When the
same workaround needs a second repair, start at step 1 again.

Don't patch a package, and don't read its private fields.

## Upgrade

Renovate opens one pull request for each group of packages on Mondays. New major
versions wait on its dashboard until somebody ticks them.

1. Read the change list of each package, not only the version number.
2. Search the code for `Workaround for` and the name of the package. Delete each one
   that the new version makes unnecessary, and run its test without it. Try every case
   it was written for, on a phone's browser too: a closed issue covers the case of its
   author, not all of ours.
3. If the new version behaves differently, describe what a person notices.
4. Keep packages on the same version that have to match, such as Tiptap's.
