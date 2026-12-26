import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import {
  type EditorState,
  Plugin,
  PluginKey,
  TextSelection,
} from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { selectedBlock } from "./commands";
import { definitionOf } from "./compile";

/** The hint that the definition of a block has for an empty one. */
function hintOf(body: Node): string | undefined {
  const { name, schema } = body.type;
  const block = definitionOf(schema).find((node) => node.name === name);
  if (block?.kind !== "block") return undefined;
  return block.placeholder?.(body.attrs.props ?? {});
}

/** The position of the block under the mouse, or null. */
const hoverKey = new PluginKey<number | null>("better-editor-placeholder");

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
  const hovered = hoverKey.getState(state);
  if (typeof hovered === "number") shown.set(hovered, "always");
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

function hover(view: EditorView, target: EventTarget | null) {
  const element =
    target instanceof Element
      ? target.closest("[data-better-editor-block]")
      : null;
  let next: number | null = null;
  if (element && view.dom.contains(element)) {
    const pos = view.posAtDOM(element, 0) - 1;
    if (emptyBody(view.state.doc, pos)) next = pos;
  }
  if (next !== hoverKey.getState(view.state))
    view.dispatch(view.state.tr.setMeta(hoverKey, { pos: next }));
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
      new Plugin<number | null>({
        key: hoverKey,
        props: {
          attributes(state): Record<string, string> {
            const body = editor.isEditable && onlyParagraph(state.doc);
            const text = body && (options.emptyDocument?.() || hintOf(body));
            return text ? { "aria-placeholder": text } : {};
          },
          decorations: (state) =>
            editor.isEditable ? placeholders(state, options) : null,
          handleDOMEvents: {
            pointerleave: (view) => {
              hover(view, null);
              return false;
            },
            // Touch has no hover, and a tap puts the cursor in the block.
            pointermove: (view, event) => {
              if (event.pointerType === "mouse" && view.editable)
                hover(view, event.buttons ? null : event.target);
              return false;
            },
          },
        },
        state: {
          apply(tr, hovered) {
            const change: { pos: number | null } | undefined =
              tr.getMeta(hoverKey);
            if (change) return change.pos;
            if (hovered === null || !tr.docChanged) return hovered;
            const mapped = tr.mapping.mapResult(hovered);
            return mapped.deleted ? null : mapped.pos;
          },
          init: () => null,
        },
      }),
    ];
  },
  name: "better-editor-placeholder",
});
