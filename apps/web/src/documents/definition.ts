import { defineBlock } from "@acme/better-editor/spec/block";
import { compose } from "@acme/better-editor/spec/compose";
import { defineInline } from "@acme/better-editor/spec/inline";
import { defineMark } from "@acme/better-editor/spec/mark";
import {
  blockProps,
  type ReferenceProps,
  zReferenceProps,
} from "@acme/document";

function referenceFallback({ label, url }: ReferenceProps) {
  return { href: url, text: label || url || "Reference" };
}
const reference = {
  content: "none" as const,
  fallback: referenceFallback,
  props: zReferenceProps,
};
export const references = compose(
  defineInline("contentReference", reference),
  defineBlock("referenceCard", reference),
  defineBlock("contentEmbed", {
    ...reference,
    props: zReferenceProps.refine(
      (p) => p.targetKind === "document",
      "Only documents can be embedded",
    ),
  }),
);
const paragraph = defineBlock("paragraph", {
  content: "inline",
  default: true,
  optionalProps: true,
  props: blockProps.paragraph,
});
const heading = defineBlock("heading", {
  content: "inline",
  optionalProps: true,
  props: blockProps.heading,
});
const quote = defineBlock("quote", {
  content: "inline",
  optionalProps: true,
  props: blockProps.quote,
});
const bulletListItem = defineBlock("bulletListItem", {
  content: "inline",
  optionalProps: true,
  props: blockProps.bulletListItem,
});
const toggleListItem = defineBlock("toggleListItem", {
  content: "inline",
  optionalProps: true,
  props: blockProps.toggleListItem,
});
const numberedListItem = defineBlock("numberedListItem", {
  content: "inline",
  optionalProps: true,
  props: blockProps.numberedListItem,
});
const checkListItem = defineBlock("checkListItem", {
  content: "inline",
  optionalProps: true,
  props: blockProps.checkListItem,
});
const codeBlock = defineBlock("codeBlock", {
  content: "text",
  optionalProps: true,
  props: blockProps.codeBlock,
});
const table = defineBlock("table", {
  content: "table",
  optionalProps: true,
  props: blockProps.table,
});
const divider = defineBlock("divider", {
  content: "none",
  fallback: () => ({ text: "---" }),
  optionalProps: true,
  props: blockProps.divider,
});
const image = defineBlock("image", {
  content: "none",
  fallback: (p) => ({
    href: p.url,
    text: p.caption || p.name || p.url || "image",
  }),
  optionalProps: true,
  props: blockProps.image,
});
const video = defineBlock("video", {
  content: "none",
  fallback: (p) => ({
    href: p.url,
    text: p.caption || p.name || p.url || "video",
  }),
  optionalProps: true,
  props: blockProps.video,
});
const audio = defineBlock("audio", {
  content: "none",
  fallback: (p) => ({
    href: p.url,
    text: p.caption || p.name || p.url || "audio",
  }),
  optionalProps: true,
  props: blockProps.audio,
});
const file = defineBlock("file", {
  content: "none",
  fallback: (p) => ({
    href: p.url,
    text: p.caption || p.name || p.url || "file",
  }),
  optionalProps: true,
  props: blockProps.file,
});
const formatting = compose(
  defineMark("bold", "boolean"),
  defineMark("italic", "boolean"),
  defineMark("underline", "boolean"),
  defineMark("strike", "boolean"),
  defineMark("code", "boolean"),
  defineMark("textColor", "string"),
  defineMark("backgroundColor", "string"),
  defineMark("link", "link"),
);
const lists = compose(
  bulletListItem,
  toggleListItem,
  numberedListItem,
  checkListItem,
);
const media = compose(image, video, audio, file);
export const journlDocument = compose(
  paragraph,
  heading,
  quote,
  ...lists,
  codeBlock,
  divider,
  ...media,
  ...formatting,
  table,
  ...references,
);
