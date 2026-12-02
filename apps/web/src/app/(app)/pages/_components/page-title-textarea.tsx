"use client";

import { useEditorInstance } from "@acme/better-editor/ui/editor-root";
import type { Page } from "@acme/db/schema";
import { cn } from "@acme/ui/utils";
import { useRef, useSyncExternalStore } from "react";
import { usePageEditorDraft } from "~/components/editor/page-drafts-provider";
import { ExpandingTextarea } from "~/components/ui/expanding-textarea";
import { PageCreatedEvent } from "~/events/page-created-event";
import { useAppEventHandler } from "~/hooks/use-app-event-handler";

const DEFAULT_PLACEHOLDER = "New page";
const DEFAULT_DEBOUNCE_TIME = 1000;
const MAX_TITLE_LENGTH = 100;

type PageEditorTitleProps = {
  page: Pick<Page, "id" | "node_id" | "parent_node_id" | "title">;
  placeholder?: string;
  className?: string;
  debounceTime?: number;
  onTitleChange?: (title: string) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
} & Omit<React.ComponentProps<"textarea">, "value" | "onChange" | "onKeyDown">;

export function PageTitleTextarea({
  page,
  placeholder = DEFAULT_PLACEHOLDER,
  className,
  debounceTime = DEFAULT_DEBOUNCE_TIME,
  onTitleChange,
  onKeyDown,
  ...rest
}: PageEditorTitleProps) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const editor = useEditorInstance();
  const { draft, retainDraft } = usePageEditorDraft();
  const snapshot = useSyncExternalStore(
    draft.subscribe,
    draft.getSnapshot,
    draft.getSnapshot,
  );
  function handleChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    retainDraft(page.id);
    draft.updateTitle(e.target.value, debounceTime);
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
    <ExpandingTextarea
      ref={ref}
      value={snapshot.title ?? page.title}
      rows={1}
      maxLength={MAX_TITLE_LENGTH}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      placeholder={placeholder}
      className={cn(
        "border-0 bg-transparent px-0 font-bold text-3xl outline-none placeholder:text-muted-foreground/60 md:text-4xl lg:text-5xl forced-colors:focus-visible:outline-2",
        className,
      )}
      {...rest}
    />
  );
}
