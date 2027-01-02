import type { Editor } from "@tiptap/core";
import { useLayoutEffect } from "react";
import { openMenu } from "../engine/keys";

/**
 * Keep the keys of an open menu away from the note. The menu takes the focus a
 * moment after it opens, and until then the note would hear them: Escape would
 * also take back the selection of the blocks that the menu is for.
 */
export function useMenuKeys(editor: Editor | undefined, open: boolean) {
  useLayoutEffect(() => {
    if (editor && open)
      return openMenu(editor, (event) => !event.ctrlKey && !event.metaKey);
  }, [editor, open]);
}
