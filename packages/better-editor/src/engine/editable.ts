import { type Editor, Extension } from "@tiptap/core";
import { type EditorState, Plugin, PluginKey } from "@tiptap/pm/state";
import { isCollaborationTransaction } from "./collaboration";

declare module "@tiptap/core" {
  interface EditorEvents {
    /** `editor.isEditable` can have changed. */
    editableChange: { editor: Editor };
  }
}

/**
 * Why nobody can type for now, although the editor is meant for writing:
 *
 * - `draft`: a draft of the same text is on screen.
 * - `unsaved`: what is typed could not be saved any more.
 */
export type EditingLock = "draft" | "unsaved";

const key = new PluginKey<ReadonlySet<EditingLock>>("better-editor-editable");

/** Has no locks if the editor doesn't use this extension. */
const isLocked = (state: EditorState) => Boolean(key.getState(state)?.size);

/**
 * Decides if a person can edit. `editor.isEditable` has the answer: the
 * `editable` option is on, and there is no lock.
 *
 * While the answer is no, it refuses every change to the document except those
 * that come from the shared one. So a menu that is still open can't change
 * anything, and what others write still shows.
 */
export const editableExtension = Extension.create({
  addProseMirrorPlugins() {
    const { editor } = this;
    return [
      new Plugin<ReadonlySet<EditingLock>>({
        filterTransaction: (transaction, state) =>
          !transaction.docChanged ||
          (editor.options.editable && !isLocked(state)) ||
          isCollaborationTransaction(transaction),
        key,
        props: { editable: (state) => !isLocked(state) },
        state: {
          apply: (transaction, locks) => transaction.getMeta(key) ?? locks,
          init: () => new Set(),
        },
        view(view) {
          let editable = view.editable;
          // Controls drawn before the view existed read the answer again.
          editor.emit("editableChange", { editor });
          return {
            // Runs for a new state and for new options.
            update() {
              if (view.editable === editable) return;
              editable = view.editable;
              editor.emit("editableChange", { editor });
            },
          };
        },
      }),
    ];
  },
  name: "better-editor-editable",
});

/** Nobody can edit, and not because a draft is on screen for now. */
export const isPaused = ({ options, state }: Editor) =>
  !options.editable || Boolean(key.getState(state)?.has("unsaved"));

/**
 * Stop people from editing, whatever the `editable` option says.
 *
 * @returns Takes this lock away again. Others stay.
 */
export function lockEditing(editor: Editor, lock: EditingLock): () => void {
  const change = (update: (locks: Set<EditingLock>) => void) => {
    const locks = new Set(key.getState(editor.state));
    update(locks);
    editor.view.dispatch(editor.state.tr.setMeta(key, locks));
  };
  change((locks) => locks.add(lock));
  return () => {
    if (!editor.isDestroyed) change((locks) => locks.delete(lock));
  };
}
