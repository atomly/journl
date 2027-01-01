---
name: contributing
description: >
  How we work on Journl. Use it before you write or change a test, when a test
  or CI fails, when you look for the cause of a bug, before you add a button,
  list, menu, dialog or any other UI part, before you work around a fault in a
  library, and before you change the editor (Tiptap, ProseMirror, Yjs).
---

# Contributing to Journl

Read the page for your task before you start. Each one is short. The rules that
always apply are in the root `AGENTS.md`.

| You want to | Read |
| --- | --- |
| Write, change or delete a test | [write-tests.md](references/write-tests.md) |
| Find out why a test or CI failed | [failing-tests.md](references/failing-tests.md) |
| Repair a bug | [debugging.md](references/debugging.md) |
| Add or change a part of the interface | [ui-components.md](references/ui-components.md) |
| Upgrade a library, or work around its fault | [libraries.md](references/libraries.md) |
| Change how the editor types, selects, pastes or saves | [editor.md](references/editor.md), and the `better-editor` skill for its API |

## For every task

1. **Look at what exists first:** the code nearby, our packages, the registry of
   shadcn, the newest version of the library.
2. **Prefer to take something away.** If a repair adds a second owner of the same
   fact, look for the first one.
3. **Prove it, and say what you didn't check.** Write the full output of a command
   to a file and read its exit code. Never add `2>/dev/null` or `| tail` to a
   command whose answer decides something.
4. **Stop and ask** if a rule is in your way. Good results aren't a reason to go
   past it.

## Change these pages

A page holds what somebody learned the hard way and would need again. Add a
lesson in the pull request that taught it, in one or two sentences. Leave out
numbers of issues, dates and temporary states. Delete what a check finds by
itself now.
