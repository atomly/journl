import { type Editor, Extension } from "@tiptap/core";
import { type EditorState, Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { blockDrag } from "./block-drag";
import { blockBodyAtPointer, leftEdge } from "./block-hit-test";
import { selectedBlock } from "./commands";
import { blockAt } from "./identity";
import { onPagePointer } from "./page-pointer";
import { inToolbarCorridor } from "./pointer-corridor";

/** The handle of a block is beside the text, this far from it at most. */
const HANDLE_ROOM = 64;
/** The controls of a block reach from its "+" to its text. */
const LANE = { from: 45, to: 4 };
/** The controls of a table are around it, this far from it at most. */
const TABLE_ROOM = 32;

type Meant = {
  id?: string;
  /** What chose it: the cursor, or a pointer of this type. */
  by: string;
  /** While a menu, a press or a drag is about the block, it stays. */
  holds: number;
};
type Change = { hold: 1 | -1 } | { id: string | undefined; by: string };

const key = new PluginKey<Meant>("better-editor-meant-block");

function hasBlock(state: EditorState, id: string) {
  try {
    return Boolean(blockAt(state.doc, id));
  } catch {
    return false;
  }
}

const atCursor = (state: EditorState, meant: Meant): Meant => {
  const id = selectedBlock(state)?.id;
  return id ? { ...meant, by: "cursor", id } : meant;
};

function change(editor: Editor, meta: Change) {
  editor.view.dispatch(editor.state.tr.setMeta(key, meta));
}

const isHeld = (editor: Editor) =>
  Boolean(key.getState(editor.state)?.holds) || Boolean(blockDrag(editor));

/**
 * The ID of the block that the controls are for. It is the one that the
 * pointer or the cursor went to last. A locked note has none.
 */
export function meantBlock(editor: Editor): string | undefined {
  return editor.isEditable ? key.getState(editor.state)?.id : undefined;
}

/** The block that shows its hint because the mouse is over it. */
export function hoveredBlock(state: EditorState): string | undefined {
  const meant = key.getState(state);
  return meant?.by === "mouse" ? meant.id : undefined;
}

/** Mean another block. Does nothing if it is gone. */
export function setMeantBlock(editor: Editor, id: string) {
  if (key.getState(editor.state)?.id !== id && hasBlock(editor.state, id))
    change(editor, { by: "cursor", id });
}

/**
 * Keep the meant block while a menu, a press or a drag is about it. Only a
 * block that is deleted gives way.
 *
 * @returns Lets it follow the pointer and the cursor again.
 */
export function holdMeantBlock(editor: Editor): () => void {
  change(editor, { hold: 1 });
  return () => {
    if (!editor.isDestroyed) change(editor, { hold: -1 });
  };
}

/** The editors on the page. A pointer is over one of them at most. */
const editors = new Set<Editor>();
let stopListening: (() => void) | undefined;

function letGo(except?: Editor) {
  for (const editor of editors)
    if (
      editor !== except &&
      key.getState(editor.state)?.id !== undefined &&
      !isHeld(editor)
    )
      change(editor, { by: "cursor", id: undefined });
}

/** The blocks at one height, from the outside in, and where each begins. */
type Chain = readonly { id: string; left: number }[];

/**
 * The block that a mouse means at one height. Up and down it stays on the same
 * level, or the deepest that there is. Going right past the handle means the
 * block inside, and going left past the "+" the one around it. So a handle
 * never goes away under the mouse.
 *
 * Over the text, that is always the deepest block.
 */
function blockInLane(chain: Chain, x: number, level: number) {
  let at = Math.min(level, chain.length - 1);
  const left = () => chain[at]?.left ?? 0;
  while (at < chain.length - 1 && x > left() - LANE.to) at++;
  while (at > 0 && x < left() - LANE.from) at--;
  return chain[at]?.id;
}

function chainAt(root: HTMLElement, body: HTMLElement): Chain {
  const chain: { id: string; left: number }[] = [];
  let block = body.closest<HTMLElement>("[data-block-id]");
  while (block && root.contains(block)) {
    const own = block.querySelector("[data-better-editor-body]") ?? block;
    const id = block.dataset.blockId;
    if (id) chain.unshift({ id, left: leftEdge(own) });
    block =
      block.parentElement?.closest<HTMLElement>("[data-block-id]") ?? null;
  }
  return chain;
}

/** How many blocks are around the meant one. */
function levelOf(editor: Editor) {
  const id = meantBlock(editor);
  const { doc } = editor.state;
  return id
    ? doc.resolve(blockAt(doc, id).pos).depth / 2
    : Number.POSITIVE_INFINITY;
}

function follow(event: PointerEvent | FocusEvent) {
  if (!("pointerType" in event) || !(event.target instanceof Element)) return;
  const tap = event.pointerType === "touch";
  // The handle of a tall block is beside many others.
  const controls = event.target.closest("[data-tiptap-controls]");
  if (controls && (tap || !controls.matches("[data-tiptap-side-menu]"))) return;
  if (tap ? event.type !== "pointerup" : event.type !== "pointermove") return;
  // Something else is going on, such as selecting text.
  if (event.buttons) return;
  for (const editor of editors)
    if (isHeld(editor) || editor.view.composing || staysWith(editor, event))
      return;
  const editor = editorAt(event, event.target);
  // A tap beside the notes means none of them.
  if (editor || !tap) letGo(editor);
  if (!editor) return;
  const root = editor.view.dom;
  const body = blockBodyAtPointer(root, event.target, event.clientY);
  const chain = body ? chainAt(root, body) : [];
  const id = tap
    ? chain.at(-1)?.id
    : blockInLane(chain, event.clientX, levelOf(editor));
  const meant = key.getState(editor.state);
  if (id && (meant?.id !== id || meant.by !== event.pointerType))
    change(editor, { by: event.pointerType, id });
}

function editorAt({ clientX, clientY }: PointerEvent, target: Element) {
  const open = [...editors].filter((editor) => editor.isEditable);
  return (
    open.find((editor) => editor.view.dom.contains(target)) ??
    open.find((editor) => {
      const { bottom, left, right, top } =
        editor.view.dom.getBoundingClientRect();
      return (
        clientX >= left - HANDLE_ROOM &&
        clientX <= right &&
        clientY >= top &&
        clientY <= bottom
      );
    })
  );
}

/** Whether the pointer is on its way from the block to its controls. */
function staysWith(editor: Editor, event: PointerEvent) {
  const id = meantBlock(editor);
  if (!id || event.pointerType === "touch") return false;
  const node = editor.view.nodeDOM(blockAt(editor.state.doc, id).pos);
  const body =
    node instanceof HTMLElement &&
    node.querySelector<HTMLElement>("[data-better-editor-body]");
  if (!body) return false;
  const { clientX, clientY, target } = event;
  const toolbar = document.querySelector<HTMLElement>(
    `[data-tiptap-toolbar="selection"][data-tiptap-owner="${editor.instanceId}"]`,
  );
  if (
    toolbar &&
    inToolbarCorridor(
      clientX,
      clientY,
      body.getBoundingClientRect(),
      toolbar.getBoundingClientRect(),
    )
  )
    return true;
  const table = body.querySelector("table");
  if (
    !table ||
    (target instanceof Element && target.closest("[data-better-editor-body]"))
  )
    return false;
  const { bottom, right, top } = table.getBoundingClientRect();
  return (
    // On the left is the handle of the whole table, like that of any block.
    clientX >= leftEdge(body) &&
    clientX <= right + TABLE_ROOM &&
    clientY >= top - TABLE_ROOM &&
    clientY <= bottom + TABLE_ROOM
  );
}

function join(editor: Editor) {
  editors.add(editor);
  stopListening ??= onPagePointer(follow);
  return () => {
    editors.delete(editor);
    if (editors.size) return;
    stopListening?.();
    stopListening = undefined;
  };
}

/**
 * Knows which block the person means. The handle, the hint of an empty line,
 * the table controls and the menu on right click all read it here.
 *
 * It isn't part of the document, so a change of it saves nothing and can't be
 * undone.
 */
export const meantBlockExtension = Extension.create({
  addProseMirrorPlugins() {
    const { editor } = this;
    return [
      new Plugin<Meant>({
        key,
        state: {
          apply(transaction, meant, before, after) {
            const meta: Change | undefined = transaction.getMeta(key);
            let next = meant;
            if (meta)
              next =
                "hold" in meta
                  ? { ...meant, holds: meant.holds + meta.hold }
                  : { ...meant, ...meta };
            // A tap comes first, then the focus, and then the cursor. Without the
            // focus, nobody moved the cursor: the note was just opened, or
            // somebody else wrote in it.
            else if (
              editor.isFocused &&
              !isHeld(editor) &&
              (!before.selection.eq(after.selection) ||
                (transaction.getMeta("focus") && meant.by !== "touch"))
            )
              next = atCursor(after, meant);
            return transaction.docChanged &&
              next.id &&
              !hasBlock(after, next.id)
              ? atCursor(after, { ...next, id: undefined })
              : next;
          },
          init: () => ({ by: "cursor", holds: 0 }),
        },
        view() {
          return {
            destroy: join(editor),
            update(view: EditorView, before) {
              const meant = key.getState(view.state);
              if (
                meant?.id &&
                meant.by === "cursor" &&
                meant !== key.getState(before) &&
                view.hasFocus()
              )
                letGo(editor);
            },
          };
        },
      }),
    ];
  },
  name: "better-editor-meant-block",
});
