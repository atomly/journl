import { encodeBytes } from "./collaboration/document-transport";
import type { EditorValue } from "./editor-value";
import { seedCollaborationState } from "./engine/collaboration";
import { interchange } from "./serialization/interchange";
import { type DocumentSchemas, documentSchemas } from "./spec/schemas";
import type { BlockOf, DocumentDefinition } from "./spec/types";

/** Turns the blocks of one kind of editor into something else, and checks them. */
export type EditorParser<D extends DocumentDefinition> = {
  /** Checks a block that comes from a browser or a language model. */
  readonly blockSchema: DocumentSchemas<D>["block"];
  /**
   * What a change may look like. Give it to a language model, so it answers
   * with changes that fit your blocks.
   */
  readonly operationSchema: DocumentSchemas<D>["operation"];
  /** For search, for a language model, or to send it somewhere. */
  toMarkdown(blocks: readonly BlockOf<D>[]): string;
  /**
   * What to store for something new, such as a template, a copy or an import.
   * The same blocks give the same value.
   */
  toValue(blocks: readonly BlockOf<D>[]): EditorValue;
};

/** Works in a browser and on a server, and needs no editor on the screen. */
export function createEditorParser<const D extends DocumentDefinition>({
  definition,
}: {
  definition: D;
}): EditorParser<D> {
  const { block, operation } = documentSchemas(definition);
  const { markdown } = interchange(definition);
  return {
    blockSchema: block,
    operationSchema: operation,
    toMarkdown: (blocks) => markdown(blocks),
    toValue: (blocks) => ({
      revision: 0,
      state: encodeBytes(seedCollaborationState({ blocks, definition })),
    }),
  };
}
