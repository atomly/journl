# Define content once

Use the built-ins from `@acme/better-editor/nodes/*` for content the editor
already understands. Import only the definitions the host accepts. Keep them
at module scope so the hook and adapter see the same objects on every render.

## Add custom content

This `definition.ts` lets a comment mention people. The handbook also permits
a callout with editable text. Zod is the example validator. A consumer can
use any synchronous Standard Schema V1 implementation that meets the output
requirements below.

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

- Names become serialized types. Choose stable, unique names across nodes
  and marks. A group can omit a default. A mountable document needs exactly
  one default inline block whose validator accepts `{}`. The built-in
  paragraph supplies it.
- Use `inline` for rich text, `text` for plain text, `none` for atomic bodies.
  For a grid include `table` from `nodes/table`. Cell content must obey the
  document's inline and mark definitions. Layout is a separate choice.
- For custom styles use `defineMark` from `spec/mark` with `"boolean"` or
  `"string"`. Use the built-in `link` for links. A mark changes a text range.
  An atomic mention carries its own identity and properties.
- Every atom needs a pure fallback returning `{ text, href? }`. It must work
  without a DOM, network request or React view. Store the authored user ID
  and label. Keep transient presence or avatar data in the host.

## Check the boundary

Validators run inside synchronous editing paths. Return deterministic values
that can be read again after a JSON round trip. For example, return an array
of entries instead of a Map. A promise, a sparse array or an object property
set to `undefined` fails validation. Use strict object schemas when unknown
properties would otherwise be silently dropped.

Derive types from the composition. Widening it to a general definition
loses the union of valid names. In a test, read a callout with
`readBlock(definition, input)` from `spec/reader`, then read the same input
with `comments`. The second read must fail. Also try a malformed mention
inside a valid paragraph. Preserve the input and report the failing location.
