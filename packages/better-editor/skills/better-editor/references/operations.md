# Read, edit and export blocks

Use `spec/reader` and `spec/tree` in workers, server jobs and headless tests.
Import the host's definition. The example uses the handbook definition in
[Definitions](definitions.md).

```ts
import { interchange } from "@acme/better-editor/serialization/interchange";
import { readBlock } from "@acme/better-editor/spec/reader";
import { applyOperations } from "@acme/better-editor/spec/tree";
import { definition } from "./definition";

const first = readBlock(definition, {
  id: "intro",
  type: "paragraph",
  content: "Start here",
});

export const blocks = applyOperations(definition, [first], [
  {
    type: "insert",
    parentId: null,
    afterId: first.id,
    block: {
      id: "tip",
      type: "callout",
      props: { tone: "note" },
      content: ["Ask ", {
        type: "mention",
        props: { userId: "42", label: "Ada" },
      }],
    },
  },
]);

const formats = interchange(definition);
export const html = formats.html(blocks);
export const markdown = formats.markdown(blocks);
```

## Choose the right operation

- `parentId: null` selects the root. `afterId: null` means first in that
  sibling group. Otherwise the predecessor must be in the destination.
- Use `move` to keep a block's ID and subtree. Give a copy fresh IDs at
  every depth. Keep authored targets such as the mentioned user's ID.
- `update` replaces body data and preserves children. `remove` removes the
  subtree. Move surviving children before removing a parent.
- A single block read cannot check identities across siblings. Apply the
  whole batch before publishing its result. Duplicate IDs, cycles and
  missing destinations must leave the original tree untouched.

For a shared document, send changes through a replica and the existing writer
as described in [Collaboration](collaboration.md). Replacing the blocks in
storage would bypass other writers' shared history.

## Choose a format

Keep validated blocks and, for collaboration, the shared snapshot. HTML and
Markdown describe content for people. The example exports `@Ada` but that
label cannot reconstruct the user ID. Check escaping and unsafe URLs with
real user text.

For a ProseMirror round trip, use `toTiptapDocument(definition, blocks)` and
`fromTiptapDocument(definition, doc)` from `serialization/tiptap`. Use the
same definition instance both ways. Preserve the original input on failure.

A host paste extension should claim only data it recognizes and can insert at
the current selection. Decline other content so the rich clipboard path can
retain marks, nested blocks and atoms. For asynchronous work, identify the
inserted occurrence and check it still exists before replacing it. Test a
copy, a move and a deletion while the lookup is pending.
