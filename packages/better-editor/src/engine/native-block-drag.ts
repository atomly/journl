import { type Editor, Extension, isMacOS } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import {
  blockDrag,
  cancelBlockDrag,
  dropBlockDrag,
  moveBlockDrag,
  startBlockDrag,
} from "./block-drag";
import { selectedBlocks } from "./commands";

export const BLOCK_DRAG_MIME = "application/x-better-editor-block-drag";
const key = new PluginKey("better-editor-native-block-drag");

/**
 * Let the browser drag the selected blocks. The mark that this puts into the
 * data tells our own drops from those of other editors and older drags.
 *
 * @returns Whether the drag started. It doesn't in a note that can't be edited.
 */
export function beginNativeBlockDrag(
  editor: Editor,
  transfer: DataTransfer,
): boolean {
  const [block] = selectedBlocks(editor.state);
  if (!block || !key.get(editor.state)) return false;
  const drag = startBlockDrag(editor, block.id);
  if (!drag) return false;
  transfer.setData(
    BLOCK_DRAG_MIME,
    JSON.stringify({ drag: drag.key, owner: editor.instanceId }),
  );
  return true;
}

/** The mark of the editor and the drag that this data is from. */
function markOf(event: DragEvent): { drag?: unknown; owner?: unknown } {
  try {
    const mark: unknown = JSON.parse(
      event.dataTransfer?.getData(BLOCK_DRAG_MIME) ?? "",
    );
    return typeof mark === "object" && mark ? mark : {};
  } catch {
    return {};
  }
}

const copies = (event: DragEvent) => (isMacOS() ? event.altKey : event.ctrlKey);

/**
 * Reports the browser's own drag of a block. A block can only leave the note
 * by a drop in the note. Anywhere else, the browser puts a copy.
 */
export const nativeBlockDragExtension = Extension.create({
  addProseMirrorPlugins() {
    const { editor } = this;
    return [
      new Plugin({
        key,
        props: {
          handleDOMEvents: {
            // Safari takes what it dropped somewhere else out of the note.
            beforeinput(_, event) {
              if (event.inputType !== "deleteByDrag" || !blockDrag(editor))
                return false;
              event.preventDefault();
              return true;
            },
            dragleave(view, { relatedTarget }) {
              if (
                !(relatedTarget instanceof Node) ||
                !view.dom.contains(relatedTarget)
              )
                moveBlockDrag(editor, undefined);
              return false;
            },
            dragover(_, event) {
              if (!blockDrag(editor)) return false;
              moveBlockDrag(
                editor,
                { x: event.clientX, y: event.clientY },
                { copy: copies(event) },
              );
              // ProseMirror's own drop cursor follows the caret position, which
              // is not where whole blocks land. It listens on this element too.
              event.preventDefault();
              event.stopImmediatePropagation();
              return true;
            },
            drop(view, event) {
              const mark = markOf(event);
              if (mark.owner !== editor.instanceId) return false;
              // Never import the copy that came along in the data.
              event.preventDefault();
              if (mark.drag !== blockDrag(editor)?.key) cancelBlockDrag(editor);
              else {
                dropBlockDrag(editor, { copy: copies(event) });
                view.focus();
              }
              return true;
            },
          },
        },
        view(view) {
          const page = view.dom.ownerDocument;
          const end = () => {
            if (!editor.isDestroyed) cancelBlockDrag(editor);
          };
          page.addEventListener("dragend", end);
          return { destroy: () => page.removeEventListener("dragend", end) };
        },
      }),
    ];
  },
  name: "better-editor-native-block-drag",
  priority: 2000,
});
