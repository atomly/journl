"use client";

import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";
import { Popover, PopoverContent } from "@acme/ui/popover";
import type { Editor } from "@tiptap/core";
import type { SelectionBookmark, Transaction } from "@tiptap/pm/state";
import { useEffect, useRef, useState } from "react";
import { setTextMark } from "../engine/commands";
import { captureLink } from "../engine/links";
import { safeEditorUrl } from "../engine/schema";
import { restoreEditorFocus } from "./controls";
import { useEditorInstance } from "./editor-root";
import { selectionBox } from "./selection-box";
import { useEditorEditable } from "./use-editor-editable";

/**
 * The form that puts an address on the selected words, or changes the address
 * of the link that has the cursor. It opens beside them, so the app decides how
 * to open it, such as with a shortcut.
 */
export function LinkMenu({
  editor: explicit,
  open,
  onOpenChange,
}: {
  editor?: Editor;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const editor = useEditorInstance(explicit);
  const editable = useEditorEditable(editor);
  const [url, setUrl] = useState("");
  const bookmark = useRef<SelectionBookmark | undefined>(undefined);
  const valid = useRef(true);
  useEffect(() => {
    if (!editor || !editable || editor.isDestroyed || !open) return;
    bookmark.current = editor.state.selection.getBookmark();
    valid.current = true;
    setUrl(captureLink(editor.state)?.href ?? "");
    const map = ({ transaction }: { transaction: Transaction }) => {
      try {
        const selection = bookmark.current?.resolve(transaction.before);
        if (
          selection &&
          !selection.empty &&
          transaction.mapping.map(selection.from, 1) >=
            transaction.mapping.map(selection.to, -1)
        )
          valid.current = false;
        bookmark.current = bookmark.current?.map(transaction.mapping);
      } catch {
        valid.current = false;
      }
    };
    editor.on("transaction", map);
    return () => {
      editor.off("transaction", map);
      bookmark.current = undefined;
    };
  }, [editor, open, editable]);
  if (!editor || editor.isDestroyed) return null;
  return (
    <Popover open={open && editable} onOpenChange={onOpenChange}>
      <PopoverContent
        align="start"
        anchor={{
          contextElement: editor.view.dom,
          getBoundingClientRect: () => selectionBox(editor),
        }}
        data-tiptap-controls=""
        data-tiptap-owner={editor.instanceId}
        finalFocus={() => restoreEditorFocus(editor)}
      >
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const href = safeEditorUrl(url);
            if (
              !href ||
              editor.isDestroyed ||
              !valid.current ||
              !bookmark.current
            )
              return;
            try {
              const selection = bookmark.current.resolve(editor.state.doc);
              const state = editor.state.apply(
                editor.state.tr.setSelection(selection),
              );
              const mark = state.schema.marks.link;
              if (!mark) return;
              const existing = captureLink(state);
              const transaction =
                !existing && state.selection.empty
                  ? state.tr.replaceSelectionWith(
                      state.schema.text(url, [mark.create({ href })]),
                    )
                  : setTextMark(state, "link", { href }, existing ?? undefined);
              if (transaction) editor.view.dispatch(transaction);
              onOpenChange(false);
              editor.view.focus();
            } catch {
              valid.current = false;
            }
          }}
        >
          <label
            className="flex flex-col gap-2"
            htmlFor={`link-${editor.instanceId}`}
          >
            Link URL
            <Input
              id={`link-${editor.instanceId}`}
              className="focus-visible:ring-0 focus-visible:ring-offset-0"
              type="text"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              required
            />
          </label>
          <Button type="submit" size="sm">
            Apply link
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
