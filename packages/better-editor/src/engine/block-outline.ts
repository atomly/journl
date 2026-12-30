import { type Editor, Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { selectedBlocks } from "./commands";

/** `line` is only the outline, `tint` also colors the inside. */
export type BlockOutline = "line" | "tint";

const key = new PluginKey<BlockOutline | undefined>(
  "better-editor-block-outline",
);

/**
 * Draw an outline around the selected blocks, also while only something inside
 * them is selected, such as a cell of a table. `undefined` takes it away.
 *
 * It isn't part of the document, so it saves nothing and can't be undone.
 */
export function outlineBlocks(editor: Editor, outline?: BlockOutline) {
  if (editor.isDestroyed || key.getState(editor.state) === outline) return;
  editor.view.dispatch(editor.state.tr.setMeta(key, { outline }));
}

/** Marks outlined blocks with `data-block-outline`. */
export const blockOutlineExtension = Extension.create({
  addProseMirrorPlugins: () => [
    new Plugin<BlockOutline | undefined>({
      key,
      props: {
        decorations(state) {
          const outline = key.getState(state);
          if (!outline) return null;
          return DecorationSet.create(
            state.doc,
            selectedBlocks(state).map(({ node, pos }) =>
              Decoration.node(pos, pos + node.nodeSize, {
                "data-block-outline": outline,
              }),
            ),
          );
        },
      },
      state: {
        apply(transaction, outline) {
          const change: { outline?: BlockOutline } | undefined =
            transaction.getMeta(key);
          return change ? change.outline : outline;
        },
        init: () => undefined,
      },
    }),
  ],
  name: "better-editor-block-outline",
});
