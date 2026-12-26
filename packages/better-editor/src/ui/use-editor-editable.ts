import type { Editor } from "@tiptap/core";
import { useCallback, useSyncExternalStore } from "react";
import "../engine/editable";

/** Whether a person can edit now. Draws again only when the answer changes. */
export function useEditorEditable(editor: Editor | undefined) {
  const subscribe = useCallback(
    (notify: () => void) => {
      editor?.on("editableChange", notify);
      editor?.on("unmount", notify);
      return () => {
        editor?.off("editableChange", notify);
        editor?.off("unmount", notify);
      };
    },
    [editor],
  );
  return useSyncExternalStore(
    subscribe,
    () => Boolean(editor && !editor.isDestroyed && editor.isEditable),
    () => false,
  );
}
