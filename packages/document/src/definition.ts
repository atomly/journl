import { callout } from "@acme/better-editor/nodes/callout";
import { codeBlock } from "@acme/better-editor/nodes/code-block";
import { divider } from "@acme/better-editor/nodes/divider";
import {
  backgroundColor,
  bold,
  code,
  italic,
  link,
  strike,
  textColor,
  underline,
} from "@acme/better-editor/nodes/formatting";
import { heading } from "@acme/better-editor/nodes/heading";
import {
  bulletListItem,
  checkListItem,
  numberedListItem,
  toggleListItem,
} from "@acme/better-editor/nodes/lists";
import { audio, file, image, video } from "@acme/better-editor/nodes/media";
import { paragraph } from "@acme/better-editor/nodes/paragraph";
import { quote } from "@acme/better-editor/nodes/quote";
import { table } from "@acme/better-editor/nodes/table";
import { tableOfContents } from "@acme/better-editor/nodes/table-of-contents";
import { defineBlock } from "@acme/better-editor/spec/block";
import { compose } from "@acme/better-editor/spec/compose";
import { defineInline } from "@acme/better-editor/spec/inline";

import { type ReferenceProps, zEmbedProps, zReferenceProps } from "./reference";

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
    props: zEmbedProps,
  }),
);
const formatting = compose(
  bold,
  italic,
  underline,
  strike,
  code,
  textColor,
  backgroundColor,
  link,
);
const lists = compose(
  checkListItem,
  bulletListItem,
  numberedListItem,
  toggleListItem,
);
const media = compose(image, video, audio, file);
/** What a note can hold. The menus list the blocks in this order. */
export const journlDocument = compose(
  { ...paragraph, placeholder: () => "Type text or / for commands" },
  heading,
  quote,
  callout,
  ...lists,
  table,
  divider,
  codeBlock,
  tableOfContents,
  ...media,
  ...formatting,
  ...references,
);
