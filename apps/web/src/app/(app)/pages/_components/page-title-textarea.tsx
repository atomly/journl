"use client";

import { useEditorInstance } from "@acme/better-editor/ui/editor-root";
import type { Page } from "@acme/db/schema";
import { cn } from "@acme/ui/utils";
import { useRef, useSyncExternalStore } from "react";
import { TitleNotice } from "~/components/editor/document-notices";
import type { PageTitleWrite } from "~/components/editor/page-title-write";
import { ExpandingTextarea } from "~/components/ui/expanding-textarea";
import { PageCreatedEvent } from "~/events/page-created-event";
import { useAppEventHandler } from "~/hooks/use-app-event-handler";

const DEFAULT_PLACEHOLDER = "New page";
const DEFAULT_DEBOUNCE_TIME = 1000;
const MAX_TITLE_LENGTH = 100;

type PageEditorTitleProps = {
  write: PageTitleWrite;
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
    if (e.key === "Enter" && editor?.isEditable && !editor.isDestroyed) {
      e.preventDefault();
      editor.commands.focus("start");
      return;
    }
    if (e.key !== "Tab") return;
    const content = e.currentTarget
      .closest("[data-better-editor-root]")
      ?.querySelector<HTMLElement>('[role="textbox"][contenteditable="true"]');
    if (content) {
      e.preventDefault();
      content.focus();
    }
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
    <>
      <ExpandingTextarea
        ref={ref}
        value={snapshot.title}
        rows={1}
        maxLength={MAX_TITLE_LENGTH}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className={cn(
          "journl-editor-title border-0 bg-transparent px-0 outline-none placeholder:text-muted-foreground/60 forced-colors:focus-visible:outline-2",
          className,
        )}
        {...rest}
      />
      {(snapshot.state === "failed" || snapshot.state === "conflict") && (
        <TitleNotice
          state={snapshot.state}
          onRetry={() => void write.retry()}
          onUseSaved={() => void write.loadSavedTitle()}
        />
      )}
    </>
  );
}
