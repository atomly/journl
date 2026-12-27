import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { type EditorState, Plugin, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { selectedBlock } from "./commands";
import { blockDefinition } from "./compile";
import { blockAt } from "./identity";
import { hoveredBlock } from "./meant-block";

/** The hint that the definition of a block has for an empty one. */
function hintOf(body: Node): string | undefined {
  return blockDefinition(body)?.placeholder?.(body.attrs.props ?? {});
}

function emptyBody(doc: Node, pos: number): Node | undefined {
  const block = doc.nodeAt(pos);
  const body = block?.firstChild;
  return block?.type.name === "betterEditorBlock" &&
    body?.isTextblock &&
    !body.content.size
    ? body
    : undefined;
}

/** The body of a document that holds one empty paragraph and nothing else. */
function onlyParagraph(doc: Node): Node | undefined {
  if (doc.childCount !== 1 || doc.firstChild?.childCount !== 1) return;
  const body = emptyBody(doc, 0);
  return body?.type.name === "paragraph" ? body : undefined;
}

type PlaceholderOptions = {
  /**
   * The hint of a document with nothing in it. Without one, it is the hint of
   * its first block.
   */
  emptyDocument?: () => string | undefined;
};

function placeholders(
  state: EditorState,
  { emptyDocument }: PlaceholderOptions,
) {
  const { doc, selection } = state;
  const shown = new Map<number, "always" | "focus">();
  if (selection instanceof TextSelection && selection.empty) {
    const pos = selectedBlock(state)?.pos;
    if (pos !== undefined && selection.from === pos + 2)
      shown.set(pos, "focus");
  }
  const hovered = hoveredBlock(state);
  if (hovered) shown.set(blockAt(doc, hovered).pos, "always");
  const only = onlyParagraph(doc);
  if (only) shown.set(0, "always");
  const decorations: Decoration[] = [];
  for (const [pos, when] of shown) {
    const body = emptyBody(doc, pos);
    const placeholder =
      (body === only && emptyDocument?.()) || (body && hintOf(body));
    if (body && placeholder)
      decorations.push(
        Decoration.node(pos + 1, pos + 1 + body.nodeSize, {
          "data-placeholder": placeholder,
          "data-placeholder-when": when,
        }),
      );
  }
  return DecorationSet.create(doc, decorations);
}

/**
 * Shows a hint in an empty block while it has the cursor or the mouse is over
 * it, and always in a document with nothing but one empty paragraph.
 *
 * The hint is not part of the document. It is left out of read-only documents.
 *
 * What a block says is in its definition. An app passes only the words for an
 * empty document.
 *
 * @example
 * ```ts
 * placeholderExtension.configure({ emptyDocument: () => "Start writing" });
 * ```
 */
export const placeholderExtension = Extension.create<PlaceholderOptions>({
  addProseMirrorPlugins() {
    const { editor, options } = this;
    return [
      new Plugin({
        props: {
          attributes(state): Record<string, string> {
            const body = editor.isEditable && onlyParagraph(state.doc);
            const text = body && (options.emptyDocument?.() || hintOf(body));
            return text ? { "aria-placeholder": text } : {};
          },
          decorations: (state) =>
            editor.isEditable ? placeholders(state, options) : null,
        },
      }),
    ];
  },
  name: "better-editor-placeholder",
});
