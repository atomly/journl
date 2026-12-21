import { defineBlock } from "@acme/better-editor/spec/block";
import { compose } from "@acme/better-editor/spec/compose";
import { defineInline } from "@acme/better-editor/spec/inline";
import { defineMark } from "@acme/better-editor/spec/mark";
import { z } from "zod/v4";

const paragraph = defineBlock("paragraph", {
  content: "inline",
  default: true,
  optionalProps: true,
  props: z.strictObject({}),
});
export const callout = defineBlock("callout", {
  content: "inline",
  props: z.strictObject({
    tone: z.enum(["note", "warning", "danger"]).default("note"),
  }),
});
export const mention = defineInline("mention", {
  content: "none",
  fallback: ({ label }) => ({ text: `@${label}` }),
  props: z.strictObject({ label: z.string(), userId: z.string() }),
});
export const comments = compose(
  paragraph,
  mention,
  defineMark("bold", "boolean"),
);
export const handbook = compose(...comments, callout);
