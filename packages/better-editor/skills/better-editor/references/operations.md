# Read, edit and export blocks

Use `spec/reader` and `spec/tree` in workers, server jobs and tests without a browser.
The example uses the [handbook definition](definitions.md). It inserts a callout
after the first paragraph. Save the example as `export.ts`.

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

## Choose the operation

| Operation | Effect |
| --- | --- |
| `insert` | Adds a block at the specified position. |
| `move` | Moves the block and its children together. Their IDs stay the same. |
| `update` | Replaces the body of the block. Its children stay in place. |
| `remove` | Removes the block and all its children. |

Use `parentId: null` for a block at the root. Use `afterId: null` for the first
block in a group of siblings. Otherwise, `afterId` must identify a sibling
at the destination.

- To copy a block, give the copy and each descendant a new ID.
- Keep the target of each atom, such as the user ID in a mention.
- Before you remove a parent, move any children that must remain in the document.

A single block read cannot detect duplicate IDs across siblings. Apply the
entire batch before you publish the result. Duplicate IDs, cycles and missing
destinations must leave the original tree intact.

For a shared document, use the replica and writer in [Collaboration](collaboration.md).
A direct replacement of stored blocks bypasses the shared history.

## Move, update and index a subtree

This batch turns the introductory paragraph into the parent of the tip.
The update changes the paragraph body and keeps its new child.

```ts
import { applyOperations, walkBlocks } from "@acme/better-editor/spec/tree";
import { definition } from "./definition";
import { blocks } from "./export";

export const nested = applyOperations(definition, blocks, [
  { type: "move", id: "tip", parentId: "intro", afterId: null },
  {
    type: "update",
    id: "intro",
    data: { type: "paragraph", content: "Getting help" },
  },
]);
export const parents = new Map<string, string | null>();
walkBlocks(nested, (block, parentId) => parents.set(block.id, parentId));
```

Expect `parents.get("tip")` to return `"intro"`. For a new copy, use
`duplicateBlock` from `spec/tree` with a function that generates unique IDs.
Read the copy with `readBlock` before insertion. A `DocumentOperationError`
identifies the failed operation by its zero-based index.

## Choose a format

Store the blocks that pass validation. For collaboration, also store the
shared snapshot. HTML and Markdown can lose information. For example, the
exported label `@Ada` omits the user ID. Test how each format handles special
characters and unsafe URLs.

For a ProseMirror conversion, import these functions from `serialization/tiptap`.

1. Call `toTiptapDocument(definition, blocks)`.
2. Pass the result to `fromTiptapDocument(definition, doc)`.
3. Use the same definition instance for both calls.

If either call fails, keep the original input.

## Handle a paste

Accept a paste only if the extension recognizes the content and can insert it
at the selection. Otherwise, return control to the editor. Its clipboard handler
can preserve marks, nested blocks and atoms.

For an asynchronous lookup, record which occurrence the user inserted.
Before you replace it, check that the original occurrence still exists.
Test a copy, a move and a deletion while the lookup is pending.
