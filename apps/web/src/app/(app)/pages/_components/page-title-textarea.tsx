"use client";

import { startWriting } from "@acme/better-editor/engine/open-note";
import { useEditorInstance } from "@acme/better-editor/ui/editor-root";
import type { Page } from "@acme/db/schema";
import { Textarea } from "@acme/ui/textarea";
import { cn } from "@acme/ui/utils";
import { useRef, useSyncExternalStore } from "react";
import type { PageTitle } from "~/components/editor/page-titles";
import { PageCreatedEvent } from "~/events/page-created-event";
import { useAppEventHandler } from "~/hooks/use-app-event-handler";

const DEFAULT_PLACEHOLDER = "New page";
const DEFAULT_DEBOUNCE_TIME = 1000;
const MAX_TITLE_LENGTH = 100;
/**
 * Safari before iOS 26.2 can't grow a text field (`field-sizing`). There, an
 * invisible copy of the title lies behind the field and gives both its height.
 * Delete this, `data-title` and the `div` when we stop supporting iOS 26.1.
 */
const GROW_ON_OLD_IPHONES =
  "not-supports-[field-sizing:content]:grid not-supports-[field-sizing:content]:*:[grid-area:1/1] not-supports-[field-sizing:content]:after:invisible not-supports-[field-sizing:content]:after:whitespace-pre-wrap not-supports-[field-sizing:content]:after:py-2 not-supports-[field-sizing:content]:after:[grid-area:1/1] not-supports-[field-sizing:content]:after:content-[attr(data-title)]";

type PageEditorTitleProps = {
  write: PageTitle;
  page: Pick<Page, "id" | "node_id" | "parent_node_id" | "title">;
  placeholder?: string;
  className?: string;
  debounceTime?: number;
  onTitleChange?: (title: string) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
} & Omit<React.ComponentProps<"textarea">, "value" | "onChange" | "onKeyDown">;

/**
 * Editable page title. Saves while typing, and explains itself when it cannot.
 * Enter and Tab continue into the document, like in a word processor.
 */
export function PageTitleTextarea({
  page,
  write,
  placeholder = DEFAULT_PLACEHOLDER,
  className,
  debounceTime = DEFAULT_DEBOUNCE_TIME,
  onTitleChange,
  onKeyDown,
  ...rest
}: PageEditorTitleProps) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const editor = useEditorInstance();
  const snapshot = useSyncExternalStore(
    write.subscribe,
    write.getSnapshot,
    write.getSnapshot,
  );
  function handleChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    write.update(e.target.value, debounceTime);
    onTitleChange?.(e.target.value);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    onKeyDown?.(e);
    if (
      e.defaultPrevented ||
      e.nativeEvent.isComposing ||
      e.shiftKey ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey
    )
      return;
    if (e.key !== "Enter" && e.key !== "Tab") return;
    if (!editor?.isEditable) return;
    e.preventDefault();
    startWriting(editor, e.key === "Enter" ? "start" : "last cursor");
  }

  useAppEventHandler(
    ({ payload }) => {
      if (!payload.title && ref.current) {
        ref.current.focus();
      }
    },
    [PageCreatedEvent, page.id],
  );

  return (
    <div
      data-title={`${snapshot.title} `}
      className={cn("journl-editor-title", GROW_ON_OLD_IPHONES, className)}
    >
      <Textarea
        ref={ref}
        value={snapshot.title}
        rows={1}
        maxLength={MAX_TITLE_LENGTH}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className="journl-editor-title block min-h-0 resize-none rounded-none border-0 bg-transparent px-0 py-2 placeholder:text-muted-foreground/60 focus-visible:ring-0 focus-visible:ring-offset-0 forced-colors:focus-visible:outline-2"
        {...rest}
      />
    </div>
  );
}
