"use client";

import { Command, CommandList } from "@acme/ui/command";
import type { Editor } from "@tiptap/core";
import { cn } from "cn";
import {
  Children,
  type ComponentProps,
  type ReactNode,
  useEffect,
  useRef,
} from "react";

/**
 * A command list for what is being typed, such as the ones under `/` and `@`.
 * Focus stays in the editor, which sends the keys and tells which row is active.
 * Fill it with the parts of `@acme/ui/command`.
 */
export function SuggestionList({
  active,
  busy,
  children,
  className,
  editor,
  label,
  onActiveChange,
  status,
  ...props
}: Omit<ComponentProps<typeof Command>, "label" | "onValueChange" | "value"> & {
  /** The `value` of the active `CommandItem`. */
  active: string | undefined;
  busy?: boolean;
  /** Tells screen readers about the active row while they are in this editor. */
  editor?: Editor;
  label: string;
  /** The pointer moved to another row. */
  onActiveChange?: (value: string) => void;
  /** Shown above the rows, or instead of them. */
  status?: ReactNode;
}) {
  const list = useRef<HTMLDivElement>(null);
  const shown = useRef<Element>(undefined);
  useEffect(() => {
    const row = [
      ...(list.current?.querySelectorAll<HTMLElement>("[cmdk-item]") ?? []),
    ].find((item) => item.dataset.value === active);
    if (row !== shown.current) row?.scrollIntoView({ block: "nearest" });
    shown.current = row;
    if (!editor || editor.isDestroyed) return;
    const { dom } = editor.view;
    if (list.current) dom.setAttribute("aria-controls", list.current.id);
    dom.setAttribute("aria-autocomplete", "list");
    if (row) dom.setAttribute("aria-activedescendant", row.id);
    else dom.removeAttribute("aria-activedescendant");
  });
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const { dom } = editor.view;
    return () => {
      dom.removeAttribute("aria-controls");
      dom.removeAttribute("aria-autocomplete");
      dom.removeAttribute("aria-activedescendant");
    };
  }, [editor]);
  return (
    <Command
      {...props}
      className={cn(
        "z-50 h-auto w-64 rounded-lg! border border-glass-popup-edge bg-glass-popup shadow-md",
        className,
      )}
      // Pressing a row keeps the caret, and on a phone the keyboard, in the text.
      onMouseDown={(event) => event.preventDefault()}
      onValueChange={onActiveChange}
      shouldFilter={false}
      value={active ?? ""}
    >
      {status && (
        <div role="status" className="px-3 py-2 text-muted-foreground text-sm">
          {status}
        </div>
      )}
      {Children.toArray(children).length > 0 && (
        <CommandList
          ref={list}
          aria-busy={busy}
          className="min-h-0 overscroll-contain"
          label={label}
        >
          {children}
        </CommandList>
      )}
    </Command>
  );
}
