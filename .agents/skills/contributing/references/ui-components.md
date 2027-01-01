# Add or change a part of the interface

We don't build lists, menus, dialogs, buttons or inputs by hand. They come from
shadcn, through `@acme/ui`. `AGENTS.md` has the rule and the signs of a part made by
hand. This page is how to follow it.

## Choose

1. **Does `@acme/ui` have it?** Look into `packages/ui/src` and its Storybook. Use it,
   with its variants.
2. **Can you build it from parts that we have?** A settings page is tabs, a card and
   form fields. A picker is a popover with a `Command` list. Build that in the app.
3. **Does shadcn have it?** Search, and look at the newest list, because it grows:

   ```sh
   mise exec -- pnpm dlx shadcn@latest search @shadcn -q "drawer"
   mise exec -- pnpm dlx shadcn@latest docs drawer
   ```

   Install it into `@acme/ui`, first with a dry run. Then add an export and a story:

   ```sh
   mise exec -- pnpm dlx shadcn@latest add drawer --cwd apps/web --dry-run
   ```

4. **Nothing fits? Stop.** Show the maintainer what you need, what the registry has,
   and why it doesn't fit. A new part needs their yes before you write it. Then it
   goes into `packages/ui`, with a story, and on the list of parts that are ours on
   purpose in `packages/ui/README.md`.

"shadcn has nothing for this" is a claim. Say where you looked.

## If a shared part is wrong

Repair it in `packages/ui`, or use it differently. Don't replace it, not even for a
small bug. Before you change it, read what the newest version of shadcn does: the
repair may be there.

Two owners are the usual cause. If the part already keeps the open state, the marked
row or the focus, let it. Don't keep it in the app too.

## Before you ask for a review

- Pictures before and after, in light and dark, on a phone and a computer. Compare
  them, and only then write "looks the same".
- Search `styles.css` for rules on the structure that you changed.
- A real mouse and the keyboard, in Chromium and WebKit. Made-up events in a story
  have passed while a real click failed.
- New looks need an approved design first.
