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
import { z } from "zod/v4";
import { defineBlock } from "../spec/block";
import { compose } from "../spec/compose";
import { defineInline } from "../spec/inline";
import type { DocumentOperation as EngineOperation } from "../spec/reader";
import { readBlock } from "../spec/reader";
import { editTree } from "../spec/tree";
import type { BlockOf, OperationOf } from "../spec/types";

const atom = {
  content: "none" as const,
  fallback: ({ label }: { label: string }) => ({ text: label }),
  props: z.strictObject({
    label: z.string(),
    page: z.number().int().optional(),
    source: z.string(),
  }),
};
export const custom = compose(
  defineInline("citation", atom),
  defineBlock("bookmark", atom),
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
  bulletListItem,
  toggleListItem,
  numberedListItem,
  checkListItem,
);
const media = compose(image, video, audio, file);
export const testDocument = compose(
  paragraph,
  heading,
  quote,
  callout,
  ...lists,
  codeBlock,
  divider,
  tableOfContents,
  ...media,
  ...formatting,
  table,
  ...custom,
);

export type DocumentBlock = BlockOf<typeof testDocument>;
export type DocumentOperation = OperationOf<typeof testDocument>;
export function parseBlock(input: unknown) {
  return readBlock(testDocument, input);
}
export function applyDocumentOperations(
  blocks: readonly DocumentBlock[],
  operations: readonly EngineOperation[],
) {
  return editTree(blocks, operations, parseBlock).map(parseBlock);
}
