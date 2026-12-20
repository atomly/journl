# Define the content of a document

Import the built-in nodes that the host accepts from `@acme/better-editor/nodes/*`.
Define each group at module scope. The editor and the adapter need the same
objects on each render.

## Add custom content

Save this example as `definition.ts`. Both comments and the handbook accept
mentions. Only the handbook accepts callouts with editable text.

The example uses Zod. Other validators can implement Standard Schema V1
if they meet the requirements below.

```ts
import { bold } from "@acme/better-editor/nodes/formatting";
import { paragraph } from "@acme/better-editor/nodes/paragraph";
import { defineBlock } from "@acme/better-editor/spec/block";
import { compose } from "@acme/better-editor/spec/compose";
import { defineInline } from "@acme/better-editor/spec/inline";
import type { BlockOf, OperationOf } from "@acme/better-editor/spec/types";
import { z } from "zod/v4";

const mention = defineInline("mention", {
  content: "none",
  props: z.strictObject({ label: z.string(), userId: z.string() }),
  fallback: ({ label }) => ({ text: "@" + label }),
});

const callout = defineBlock("callout", {
  content: "inline",
  props: z.strictObject({ tone: z.enum(["note", "warning"]) }),
});

export const mentions = compose(mention);
export const comments = compose(paragraph, bold, ...mentions);
export const definition = compose(...comments, callout);
export type Block = BlockOf<typeof definition>;
export type Operation = OperationOf<typeof definition>;
```

## Choose the content rules

Use a unique, stable name for each node and mark. The editor stores that
name with the content. A group can omit a default block. An editable document
needs exactly one default block that accepts inline content and empty properties
(`{}`). The built-in paragraph meets both requirements.

| Content kind | Use |
| --- | --- |
| `inline` | Rich text with the selected inline nodes and marks |
| `text` | Plain text, such as code |
| `none` | An atomic body, such as a mention |
| `table` | Rows of cells with the same inline content rules as paragraphs |

Import `table` from `nodes/table` for a grid. Choose the table layout separately.
For a custom mark, use `defineMark` from `spec/mark` with `"boolean"` or `"string"`.
Use the built-in `link` for links.

Give each atom a pure fallback function that returns `{ text, href? }`.
The function must work without React, a browser or a network request.
For a mention, store the user ID and label. Keep the current avatar
and presence status in the host.

## Check the boundary

A validator runs during an edit. It must return the same result for the same
input. It must return synchronously. Its output must survive a JSON round trip.
For example, represent a map as an array of entries. The editor rejects promises,
sparse arrays and properties with the value `undefined`.

Use a strict schema to reject unknown properties. Derive types from the
result of `compose`. An explicit `DocumentDefinition` annotation can erase
the list of valid names from the inferred type.

1. Read a callout with `readBlock(definition, input)` from `spec/reader`.
2. Read the same callout with `readBlock(comments, input)`. This read must fail.
3. Test a malformed mention inside a valid paragraph.
4. On failure, keep the original input. Report the location of the error.
