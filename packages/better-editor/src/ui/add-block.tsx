"use client";

import { Button } from "@acme/ui/button";
import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { Plus } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { BlockDropLine } from "../engine/block-drop-line";
import { blockId } from "../engine/block-id";
import { editBlocks, selectedBlock } from "../engine/commands";
import { createEditorId } from "../engine/id";
import { blockAt } from "../engine/identity";
import { onPagePointer } from "../engine/page-pointer";
import { BlockSelection } from "../engine/selection";
import { slashKey } from "../engine/suggestions";
import { EditorHint, isPointerClick } from "./controls";

/** How far from the text the mouse is in the margin. */
const MARGIN = { from: 64, to: 6 };

/** Put an empty block above or below another one, and open the slash menu. */
function addBlock(editor: Editor, id: string, above: boolean) {
  if (editor.isDestroyed || !editor.isEditable) return;
  const { doc } = editor.state;
  editor.view.dispatch(
    editor.state.tr.setSelection(BlockSelection.at(doc, blockAt(doc, id).pos)),
  );
  const target = selectedBlock(editor.state);
  if (!target) return;
  const { index, node, parentId, siblings } = target;
  const before = index ? blockId(siblings.child(index - 1)) : null;
  const body = node.firstChild;
  const reuse = body?.type.name === "paragraph" && !body.content.size;
  const fresh = reuse ? id : createEditorId();
  const tr = reuse
    ? editor.state.tr
    : editBlocks(
        editor.state.tr,
        [
          {
            afterId: above ? before : id,
            block: { id: fresh, type: "paragraph" },
            parentId,
            type: "insert",
          },
        ],
        fresh,
      );
  tr.setSelection(TextSelection.create(tr.doc, blockAt(tr.doc, fresh).pos + 2));
  editor.view.focus();
  editor.view.dispatch(tr.setMeta(slashKey, { open: true }).scrollIntoView());
}

/**
 * The "+" beside the handle of a block. It goes along with a mouse in the
 * margin: in the upper half of the handle it adds a block above, and in the
 * lower half below. From the keyboard it always adds below.
 */
export function AddBlock({ editor, id }: { editor: Editor; id: string }) {
  const button = useRef<HTMLButtonElement>(null);
  const mouse = useRef<{ x: number; y: number }>(undefined);
  const [above, setAbove] = useState(false);
  const [pointed, setPointed] = useState(false);
  const place = useCallback(() => {
    const plus = button.current;
    const handle = plus?.parentElement?.getBoundingClientRect();
    if (!plus || !handle) return;
    const { x, y } = mouse.current ?? { x: Number.NaN, y: Number.NaN };
    const beside =
      x > handle.right + MARGIN.to - MARGIN.from &&
      x < handle.right + MARGIN.to &&
      y >= handle.top &&
      y <= handle.bottom;
    const { height } = plus.getBoundingClientRect();
    const top = Math.min(y - handle.top - height / 2, handle.height - height);
    plus.toggleAttribute("data-beside-mouse", beside);
    plus.style.top = beside ? `${Math.max(top, 0)}px` : "";
    setAbove(beside && y < handle.top + handle.height / 2);
  }, []);
  useEffect(
    () =>
      onPagePointer((event) => {
        if (
          event.type !== "pointermove" ||
          !("pointerType" in event) ||
          event.pointerType === "touch" ||
          event.buttons
        )
          return;
        mouse.current = { x: event.clientX, y: event.clientY };
        place();
      }),
    [place],
  );
  // The handle goes to another block a moment after the mouse does.
  useLayoutEffect(place);
  useEffect(() => {
    if (!pointed) return;
    const block = editor.view.nodeDOM(blockAt(editor.state.doc, id).pos);
    if (!(block instanceof HTMLElement)) return;
    const line = new BlockDropLine();
    line.show(editor.view, block, !above);
    return () => line.hide();
  }, [above, editor, id, pointed]);
  return (
    <EditorHint label={above ? "Add a block above" : "Add a block below"}>
      <Button
        ref={button}
        aria-label="Add block"
        className="better-editor-add-block"
        variant="ghost"
        size="icon-sm"
        onPointerEnter={() => setPointed(true)}
        onPointerLeave={() => setPointed(false)}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => {
          setPointed(false);
          addBlock(editor, id, above && isPointerClick(event));
        }}
      >
        <Plus />
      </Button>
    </EditorHint>
  );
}
