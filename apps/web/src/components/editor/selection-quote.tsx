"use client";

import { isDragging } from "@acme/better-editor/engine/block-drag";
import { clearBlockSelection } from "@acme/better-editor/engine/block-selection";
import { restoreEditorFocus } from "@acme/better-editor/ui/controls";
import { useEditorSelector } from "@acme/better-editor/ui/editor-root";
import { textBox } from "@acme/better-editor/ui/selection-box";
import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";
import { Popover, PopoverContent } from "@acme/ui/popover";
import {
  autoUpdate,
  flip,
  offset,
  shift,
  useFloating,
} from "@floating-ui/react";
import type { Editor } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import { ArrowUpIcon, MessageSquareQuoteIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useComposerDraft } from "~/components/chat/chat-presentation";

const CHAT_COMPOSER_DRAFT_SELECTOR =
  'form[aria-label="Chat composer"] textarea[aria-label="Message"]';

/** Below the selected text, wherever it goes. */
const selectionAnchor = (editor: Editor) => ({
  contextElement: editor.view.dom,
  getBoundingClientRect: () =>
    editor.isDestroyed
      ? new DOMRect()
      : textBox(editor, editor.state.selection),
});

/**
 * At once, because the next letter would replace the selected words. The
 * popover would wait for the next frame. It has no place yet, so don't scroll.
 */
const focusNow = (field: HTMLInputElement | null) =>
  field?.focus({ preventScroll: true });

/**
 * App-layer affordance anchored to the editor selection. The editor package
 * only exposes selection state and geometry; everything about the chat quote
 * (draft, labels, persistence of the popover) belongs to Journl.
 */
export function SelectionQuoteAction({ editor }: { editor: Editor }) {
  const { draft, setDraft } = useComposerDraft();
  const selection = useEditorSelector((instance) => {
    if (instance.isDestroyed) return undefined;
    const { empty, from, to } = instance.state.selection;
    return {
      dragging: isDragging(instance),
      editable: instance.isEditable,
      empty,
      from,
      text: empty ? "" : instance.state.doc.textBetween(from, to, "\n").trim(),
      to,
    };
  }, editor);
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [comment, setComment] = useState("");
  const text = selection?.text ?? "";
  const visible = Boolean(
    selection?.editable &&
      !selection.dragging &&
      !selection.empty &&
      text &&
      !dismissed &&
      (focused || open),
  );
  const floating = useFloating({
    middleware: [offset(8), flip({ padding: 8 }), shift({ padding: 8 })],
    open: visible && !open,
    placement: "bottom",
    strategy: "fixed",
    whileElementsMounted: autoUpdate,
  });

  useLayoutEffect(() => {
    setFocused(editor.isFocused);
    const focus = () => setFocused(true);
    const blur = () => setFocused(false);
    editor.on("focus", focus);
    editor.on("blur", blur);
    return () => {
      editor.off("focus", focus);
      editor.off("blur", blur);
    };
  }, [editor]);

  // Any new selection reopens the affordance and closes a stale popover.
  // Selection-setting transactions count even when the range is unchanged,
  // because tiptap dedupes equal selections and never emits selectionUpdate
  // for them; a re-select of the same text must still reopen the affordance.
  useEffect(() => {
    const onTransaction = ({ transaction }: { transaction: Transaction }) => {
      if (!transaction.selectionSet) return;
      setDismissed(false);
      setOpen(false);
      setComment("");
    };
    editor.on("transaction", onTransaction);
    return () => {
      editor.off("transaction", onTransaction);
    };
  }, [editor]);

  const { setPositionReference } = floating.refs;
  useLayoutEffect(
    () => setPositionReference(selectionAnchor(editor)),
    [editor, setPositionReference],
  );
  const { update } = floating;
  const { from, to } = selection ?? {};
  // The selection moves it.
  useLayoutEffect(update, [from, to, update]);

  // Escape puts the button away. Only keys aimed at the editor or the button
  // are handled, so an open block menu or formatting toolbar still consumes
  // its own Escape.
  useEffect(() => {
    if (!visible || open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      if (!(event.target instanceof Element)) return;
      const ours =
        floating.refs.floating.current?.contains(event.target) ||
        editor.view.dom.contains(event.target);
      if (!ours) return;
      event.preventDefault();
      event.stopPropagation();
      setDismissed(true);
      const cleared = clearBlockSelection(editor.state);
      if (cleared) editor.view.dispatch(cleared);
      restoreEditorFocus(editor);
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  });

  function close() {
    setOpen(false);
    setComment("");
  }

  /** At once too. The popover would wait until it is gone. */
  function closeAndWrite() {
    close();
    editor.view.focus();
  }

  function saveQuote() {
    const quoted = `> ${text}`;
    const addition = comment.trim() ? `${quoted}\n${comment.trim()}` : quoted;
    setDraft(draft.trim() ? `${draft.trimEnd()}\n${addition}` : addition);
    close();
    setDismissed(true);
    // Continue in the composer when it is on screen; otherwise keep writing.
    const chatDraft = document.querySelector<HTMLTextAreaElement>(
      CHAT_COMPOSER_DRAFT_SELECTOR,
    );
    if (chatDraft && chatDraft.getClientRects().length > 0)
      chatDraft.focus({ preventScroll: true });
    else editor.view.focus();
  }

  return (
    <>
      {visible &&
        !open &&
        createPortal(
          <Button
            aria-haspopup="dialog"
            aria-label="Quote to assistant"
            // In Safari, selecting text stops on a button that can't be selected.
            className="journl-quote-button z-40 size-8.5 cursor-pointer select-auto rounded-full shadow-(--depth) hover:brightness-108"
            onClick={() => setOpen(true)}
            onMouseDown={(event) => event.preventDefault()}
            ref={floating.refs.setFloating}
            size="icon"
            style={floating.floatingStyles}
          >
            <MessageSquareQuoteIcon className="size-4.5" />
          </Button>,
          document.body,
        )}
      <Popover
        onOpenChange={(_, { reason }) =>
          reason === "escape-key" ? closeAndWrite() : close()
        }
        open={open && visible}
      >
        <PopoverContent
          anchor={selectionAnchor(editor)}
          aria-label="Quote selection"
          className="journl-selection-quote w-66 gap-2 rounded-sm"
          collisionPadding={8}
          finalFocus={false}
          sideOffset={8}
        >
          <blockquote className="max-h-19 overflow-hidden border-accent border-l-2 pl-2 text-foreground text-xs/normal">
            {text}
          </blockquote>
          <Input
            aria-label="Comment (optional)"
            className="h-9 rounded-[7px] bg-(--paper) px-2 py-0 text-muted-foreground"
            onChange={(event) => setComment(event.target.value)}
            placeholder="Add a comment (optional)"
            ref={focusNow}
            type="text"
            value={comment}
          />
          <div className="flex items-center justify-between">
            <Button
              className="h-7.5 font-normal text-[13px] text-muted-foreground hover:bg-hover hover:text-muted-foreground dark:hover:bg-hover"
              onClick={closeAndWrite}
              onMouseDown={(event) => event.preventDefault()}
              size="sm"
              variant="ghost"
            >
              Cancel
            </Button>
            <Button
              aria-label="Save"
              className="journl-quote-button size-8.5 rounded-full"
              onClick={saveQuote}
              onMouseDown={(event) => event.preventDefault()}
              size="icon"
            >
              <ArrowUpIcon className="size-6" />
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </>
  );
}
