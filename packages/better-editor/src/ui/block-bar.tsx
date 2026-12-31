"use client";

import { Drawer, DrawerContent, DrawerTitle } from "@acme/ui/drawer";
import type { Editor } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { isInTable } from "@tiptap/pm/tables";
import { Undo2 } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { outlineBlocks } from "../engine/block-outline";
import { selectBlocks } from "../engine/block-selection";
import { selectedBlocks } from "../engine/commands";
import { blockAt } from "../engine/identity";
import {
  BarTile,
  BlockBarContext,
  type BlockBarParts,
  type OpenList,
  useBlockBar,
} from "./block-menu";
import { useEditorSelector } from "./editor-root";
import { scrollParent } from "./scroll-near-edge";

/** The space between the blocks and what covers the page around them. */
const GAP = 12;

/**
 * The actions for a block on a phone. It takes the place of the keyboard, and
 * stays open for one action after another.
 *
 * @param onFollow - The bar goes on with another block, such as a copy.
 */
export function BlockBar({
  children,
  editor,
  onClose,
  onFollow,
  open,
}: {
  children: ReactNode;
  editor: Editor;
  onClose: () => void;
  onFollow: (id: string) => void;
  open: boolean;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const [above, setAbove] = useState<HTMLElement | null>(null);
  const [lists, setLists] = useState<HTMLElement | null>(null);
  const [list, setList] = useState<OpenList>();
  const [height, setHeight] = useState(0);
  const [actions, setActions] = useState(0);
  const outline = open ? (list?.untinted ? "line" : "tint") : undefined;
  useEffect(() => outlineBlocks(editor, outline), [editor, outline]);
  useEffect(() => () => outlineBlocks(editor), [editor]);
  useEffect(() => {
    const element = sheet.current;
    // The sheet is on the page as soon as its parts are.
    if (!element || !above) return;
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, [above]);
  // Also after every action, because it can move the blocks.
  useEffect(() => {
    if (open && height) scrollAbove(editor, height);
  }, [actions, editor, height, open]);
  const bar: BlockBarParts = {
    above,
    close: onClose,
    follow(ids) {
      const id = selectAgain(editor, ids);
      if (id) onFollow(id);
      setActions(actions + 1);
    },
    list,
    lists,
    setList,
  };
  return (
    <>
      <Drawer
        modal={false}
        showSwipeHandle
        open={open}
        onOpenChange={(value, { cancel, event, reason }) => {
          if (value) return;
          // The handle closes the bar itself, or starts a drag.
          if (reason === "outside-press" && isHandleOf(editor, event.target))
            cancel();
          else onClose();
        }}
        onOpenChangeComplete={(value) => {
          if (!value) setList(undefined);
        }}
      >
        <DrawerContent
          ref={sheet}
          className="max-h-[min(26rem,60dvh)] select-none border-popover-edge pb-[env(safe-area-inset-bottom,0px)] text-base shadow-lg data-[swipe-direction=down]:rounded-t-2xl motion-reduce:transition-none"
          data-better-editor-block-bar=""
          data-tiptap-controls=""
          data-tiptap-owner={editor.instanceId}
          // The focus leaves the note, so the keyboard closes. It only goes
          // back to the handle, because the note would open the keyboard again.
          initialFocus={sheet}
          finalFocus={(how) => (how === "keyboard" ? handleOf(editor) : false)}
        >
          <DrawerTitle className="sr-only">Block actions</DrawerTitle>
          <BlockBarContext value={bar}>
            <div className="overflow-y-auto" hidden={Boolean(list)}>
              <div ref={setAbove} className="px-2.5" />
              <div className="grid grid-cols-5 gap-x-1.5 gap-y-2 p-2.5">
                {children}
                <UndoTile editor={editor} />
              </div>
            </div>
            <div ref={setLists} className="flex min-h-0 flex-col" />
          </BlockBarContext>
        </DrawerContent>
      </Drawer>
      {/* Room to scroll the last lines of the note above the bar. */}
      {open && <div aria-hidden style={{ height }} />}
    </>
  );
}

/** Always the last button of the first row. */
function UndoTile({ editor }: { editor: Editor }) {
  const bar = useBlockBar();
  const can = useEditorSelector((instance) => instance.can().undo(), editor);
  return (
    <BarTile
      className="col-start-5 row-start-1"
      disabled={!can}
      icon={<Undo2 />}
      onClick={() => {
        if (editor.isDestroyed) return;
        const ids = selectedBlocks(editor.state).map(({ id }) => id);
        editor.commands.undo();
        bar?.follow(ids);
      }}
    >
      Undo
    </BarTile>
  );
}

const handleOf = (editor: Editor) =>
  document.querySelector<HTMLElement>(
    `[data-tiptap-side-menu][data-tiptap-owner="${editor.instanceId}"] [aria-label="Block actions"]`,
  );

const isHandleOf = (editor: Editor, target: EventTarget | null) =>
  target instanceof Node && Boolean(handleOf(editor)?.contains(target));

function exists(editor: Editor, id: string) {
  try {
    return Boolean(blockAt(editor.state.doc, id));
  } catch {
    return false;
  }
}

/**
 * Select whole blocks after an action, which can leave a cursor in the text.
 * These ones, or the ones that the action selected.
 *
 * @returns The first of them.
 */
function selectAgain(editor: Editor, ids: readonly string[] = []) {
  if (editor.isDestroyed) return;
  const { state } = editor;
  const now = selectedBlocks(state).map(({ id }) => id);
  const next = ids.length && ids.every((id) => exists(editor, id)) ? ids : now;
  const first = next[0];
  const last = next.at(-1);
  if (!first || !last) return;
  // The next action for a table can be for the same cells.
  if (isInTable(state) && now.length === 1 && now[0] === first) return first;
  editor.view.dispatch(
    first === last
      ? state.tr.setSelection(
          NodeSelection.create(state.doc, blockAt(state.doc, first).pos),
        )
      : selectBlocks(state, first, last),
  );
  return first;
}

/** Scroll as little as needed to see the blocks between a toolbar and the bar. */
function scrollAbove(editor: Editor, height: number) {
  const blocks = [
    ...editor.view.dom.querySelectorAll("[data-block-outline]"),
  ].map((block) => block.getBoundingClientRect());
  const first = blocks[0];
  const last = blocks.at(-1);
  if (!first || !last) return;
  const scroller = scrollParent(editor.view.dom);
  const toolbar = document.querySelector(
    `[data-tiptap-toolbar="mobile"][data-tiptap-owner="${editor.instanceId}"]`,
  );
  const start = Math.max(
    0,
    scroller === document.scrollingElement
      ? 0
      : scroller.getBoundingClientRect().top,
    toolbar?.getBoundingClientRect().bottom ?? 0,
  );
  const above = first.top - start - GAP;
  const below = last.bottom - (window.innerHeight - height - GAP);
  // Blocks that are taller than the space can fill it, and then stay.
  const top =
    above > 0 && below > 0
      ? Math.min(above, below)
      : above < 0 && below < 0
        ? Math.max(above, below)
        : 0;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (top) scroller.scrollBy({ behavior: still ? "auto" : "smooth", top });
}
