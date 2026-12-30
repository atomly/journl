"use client";

import "./reference.css";
import { isCollaborationTransaction } from "@acme/better-editor/engine/collaboration";
import { removeLink } from "@acme/better-editor/engine/edit-link";
import { captureLink } from "@acme/better-editor/engine/links";
import { safeEditorUrl } from "@acme/better-editor/engine/schema";
import {
  EditorHint,
  EditorToolbarControl,
} from "@acme/better-editor/ui/controls";
import { useEditorSelector } from "@acme/better-editor/ui/editor-root";
import { textBox } from "@acme/better-editor/ui/selection-box";
import { EditorToolbarSeparator } from "@acme/better-editor/ui/toolbar-separator";
import { Button } from "@acme/ui/button";
import { Popover, PopoverContent } from "@acme/ui/popover";
import { toast } from "@acme/ui/toast";
import type { Editor } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import { Check, Copy, ExternalLink, Link, Unlink } from "lucide-react";
import { useEffect, useState } from "react";
import { copyTextToClipboard } from "~/lib/clipboard";
import { CardButton } from "./card-button";

const linkAt = (editor: Editor) =>
  editor.isDestroyed ? null : captureLink(editor.state);

/** The card under a link that someone clicked. */
export function LinkCard({
  editor,
  onEdit,
}: {
  editor: Editor;
  onEdit: () => void;
}) {
  const [open, setOpen] = useState(false);
  const link = useEditorSelector(linkAt, editor);
  useEffect(() => {
    const { dom } = editor.view;
    const onClick = (event: MouseEvent) => {
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        // The second click of a double click, which opens the website.
        event.detail > 1 ||
        !(event.target instanceof Element) ||
        !event.target.closest("a[data-better-editor-link]") ||
        !getSelection()?.isCollapsed
      )
        return;
      setOpen(true);
    };
    const onTransaction = ({ transaction }: { transaction: Transaction }) => {
      const isTyping =
        transaction.docChanged && !isCollaborationTransaction(transaction);
      // Selected words have the toolbar instead.
      if (
        isTyping ||
        !editor.state.selection.empty ||
        !captureLink(editor.state)
      )
        setOpen(false);
    };
    dom.addEventListener("click", onClick);
    editor.on("transaction", onTransaction);
    return () => {
      dom.removeEventListener("click", onClick);
      editor.off("transaction", onTransaction);
    };
  }, [editor]);
  const href = safeEditorUrl(link?.href ?? "");
  if (!link || !href) return null;
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverContent
        align="start"
        anchor={{
          contextElement: editor.view.dom,
          getBoundingClientRect: () => textBox(editor, link),
        }}
        aria-label="Link"
        className="content-link-card content-reference-preview"
        data-tiptap-controls=""
        data-tiptap-owner={editor.instanceId}
        // The cursor stays in the text, so that typing goes on.
        finalFocus={false}
        initialFocus={false}
        sideOffset={6}
      >
        <LinkCardContent
          href={href}
          onEdit={() => {
            setOpen(false);
            onEdit();
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/** The address of a link, and what to do with it. */
function LinkCardContent({
  href,
  onEdit,
}: {
  href: string;
  onEdit: () => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <ExternalLink aria-hidden className="content-reference-icon" />
      <a
        className="content-reference-open"
        href={href}
        rel="noopener noreferrer"
        target="_blank"
        title={href}
      >
        <span>{href.replace(/^https?:\/\//i, "")}</span>
      </a>
      <EditorHint label={copied ? "Copied" : "Copy link"}>
        <CardButton
          aria-label={copied ? "Copied" : "Copy link"}
          onClick={() =>
            void copyTextToClipboard(href)
              .then(() => setCopied(true))
              .catch(() =>
                toast.add({
                  description: "Could not copy the link. Please try again.",
                  priority: "high",
                  type: "error",
                }),
              )
          }
        >
          {copied ? <Check /> : <Copy />}
        </CardButton>
      </EditorHint>
      <Button
        className="h-9 cursor-pointer rounded-lg px-2 dark:hover:bg-muted"
        onClick={onEdit}
        size="sm"
        variant="ghost"
      >
        Edit
      </Button>
    </>
  );
}

/** Changes the address and the words of the selected link. */
export function EditLinkButton({
  editor,
  onEdit,
}: {
  editor: Editor;
  onEdit: () => void;
}) {
  const link = useEditorSelector(linkAt, editor);
  if (!link) return null;
  return (
    <EditorToolbarControl label="Edit link" shortcut="Mod-k">
      <Button
        aria-label="Edit link"
        className="text-(--better-editor-link) hover:text-(--better-editor-link)"
        onClick={onEdit}
        onMouseDown={(event) => event.preventDefault()}
        size="icon"
        variant="ghost"
      >
        <Link />
      </Button>
    </EditorToolbarControl>
  );
}

/** On a phone, what to do with a link comes first in the toolbar. */
export function PhoneLinkButtons({
  editor,
  onEdit,
}: {
  editor: Editor;
  onEdit: () => void;
}) {
  const link = useEditorSelector(linkAt, editor);
  if (!link) return null;
  return (
    <>
      <EditorToolbarControl label="Edit link">
        <Button
          onClick={onEdit}
          onMouseDown={(event) => event.preventDefault()}
          size="sm"
          variant="ghost"
        >
          <Link className="size-4" />
          Edit link
        </Button>
      </EditorToolbarControl>
      <EditorToolbarControl label="Remove link">
        <Button
          aria-label="Remove link"
          onClick={() => {
            const tr = removeLink(editor.state);
            if (tr && editor.isEditable) editor.view.dispatch(tr);
          }}
          onMouseDown={(event) => event.preventDefault()}
          size="icon"
          variant="ghost"
        >
          <Unlink />
        </Button>
      </EditorToolbarControl>
      <EditorToolbarSeparator />
    </>
  );
}
