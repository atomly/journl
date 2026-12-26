# Define the content of a document

Import the built-in nodes that the host accepts from `@acme/better-editor/nodes/*`.
Define each group at module scope. The editor and the adapter need the same
objects on each render.

## Choose built-in content

Start with the [note definition](getting-started.md#define-and-read-the-saved-data).
Add each feature to the shared definition before exposing its controls.

| Feature | Exports under `nodes/` | Example data |
| --- | --- | --- |
| Headings and quotes | `heading` from `heading`, `quote` from `quote` | A heading can set `props: { level: 2 }`. |
| Callouts | `callout` from `callout` | Text in a box. Put more blocks in `children`. |
| Table of contents | `tableOfContents` from `table-of-contents` | Omit the body. Draw it with `TableOfContents` from `ui/table-of-contents`. |
| Lists | `bulletListItem`, `numberedListItem`, `checkListItem`, `toggleListItem` from `lists` | Set `checked` on a task. Put nested items in `children`. |
| Code and separators | `codeBlock` from `code-block`, `divider` from `divider` | Use plain text and a language for code. Omit the divider body. |
| Attachments | `image`, `video`, `audio`, `file` from `media` | Use a permanent `url` and an optional `caption`. |
| Text and links | `bold`, `italic`, `underline`, `strike`, `code`, `textColor`, `backgroundColor`, `link` from `formatting` | A text node can set `styles: { bold: true }`. A link has `href` and `content`. |
| Tables | `table` from `table` | A `tableContent` body has rows of cells. Wrap each value in a cell, for example `{ type: "tableCell", content: "Name" }`. |

Before removing a node, check stored documents, shared snapshots and older
writers. Migrate incompatible content before readers stop accepting it.
Keep the same names and rules across the versions that still exchange edits.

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

## Say what menus and hints show

A block also says how people add it and what an empty one says. The `/` menu,
"Turn into" and the hint read it from here, so there is no second list to keep.

```ts
import star from "@lucide/icons/icons/star";
import { defineBlock } from "@acme/better-editor/spec/block";
import { z } from "zod/v4";

export const tip = defineBlock("tip", {
  content: "inline",
  menu: [{ group: "Text", icon: star, keywords: ["hint"], title: "Tip" }],
  placeholder: "Share a tip",
  props: z.strictObject({}),
});
```

- **`menu`** has one entry for each way to add the block. A heading has one for
  each level, with different `props`. Without a `menu`, no menu offers the block.
- **`icon`** is data in the format of `@lucide/icons`, because the server reads
  definitions too. Import single icons, because the index loads all of them. They
  have no types yet, so declare the module `@lucide/icons/icons/*` once.
  An entry can go without an icon.
- **`shortcut`** is only shown. It does not make the editor react to it.
- **`placeholder`** can be a function of the properties.
- **`outline`** returns the level of a heading. The table of contents lists every
  block that has one.
- **`collapsible`** says if the block has an arrow that hides what is inside it.

Menus follow the order of the definition. To change a built-in block, spread it:
`{ ...paragraph, placeholder: () => "Write a comment" }`.

## Reuse a validator in a codec

If you only select built-in nodes, use `readBlock` directly.
For other validators, access each definition's `props` through Standard Schema.

Some apps also have a storage codec that reads and writes a different
format. For a Zod codec, share the built-in validators with the editor.
This example checks a plain text import before conversion to blocks.

```ts
import { blockProps } from "@acme/better-editor/nodes/properties";
import { plainText, tableSchemas } from "@acme/better-editor/spec/content";
import { z } from "zod/v4";

const paragraphContent = z.string();
const { zTableContent } = tableSchemas(paragraphContent);

export const importedSection = z.strictObject({
  heading: blockProps.heading,
  paragraph: paragraphContent,
  code: plainText.optional(),
  table: zTableContent.optional(),
});
```

Here a cell accepts the same text as a paragraph. For rich content,
pass the app's full inline validator to `tableSchemas`. Use the returned
`zTableCell` for a single formatted cell or `zTableContent` for the whole table.
Check the resulting blocks against the document definition after conversion.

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
