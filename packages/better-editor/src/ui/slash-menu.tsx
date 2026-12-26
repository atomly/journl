"use client";

import { CommandGroup, CommandItem, CommandShortcut } from "@acme/ui/command";
import {
  autoUpdate,
  flip,
  offset,
  shift,
  size,
  useFloating,
} from "@floating-ui/react";
import type { Editor } from "@tiptap/core";
import { cn } from "cn";
import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { definitionOf } from "../engine/compile";
import {
  defaultSlashItems,
  executeSlashItem,
  type SlashItemSource,
  type SlashMenuItem,
  setSlashItems,
} from "../engine/slash-items";
import { slashKey } from "../engine/suggestions";
import { BlockIcon } from "./block-icon";
import { useEditorInstance, useEditorSelector } from "./editor-root";
import { SuggestionList } from "./suggestion-list";

export function useSlashMenu({
  editor: explicit,
  items: source,
  onError,
}: {
  editor?: Editor;
  /** Without it, every block that the definition of the editor offers. */
  items?: SlashItemSource;
  onError?: (error: unknown) => void;
}) {
  const editor = useEditorInstance(explicit);
  const items =
    source ?? (editor && defaultSlashItems(definitionOf(editor.schema)));
  const query = useEditorSelector(
    (instance) => slashKey.getState(instance.state),
    editor,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>();
  const text = query?.query;
  const from = query?.from;
  useEffect(() => {
    if (!editor || !items) return;
    const controller = new AbortController();
    setError(undefined);
    if (typeof items !== "function") {
      setLoading(false);
      setSlashItems(editor, { enabled: true, items, onError });
      return () => controller.abort();
    }
    setSlashItems(editor, {
      enabled: true,
      from,
      items: [],
      onError,
      query: text ?? "",
    });
    if (text === undefined) {
      setLoading(false);
      return () => controller.abort();
    }
    setLoading(true);
    Promise.resolve()
      .then(() => items(text, { editor, signal: controller.signal }))
      .then((results) => {
        const current = slashKey.getState(editor.state);
        if (
          controller.signal.aborted ||
          editor.isDestroyed ||
          current?.query !== text ||
          current.from !== from
        )
          return;
        setSlashItems(editor, {
          enabled: true,
          from,
          items: results,
          onError,
          query: text,
        });
        setLoading(false);
      })
      .catch((failure) => {
        if (!controller.signal.aborted && !editor.isDestroyed) {
          setLoading(false);
          setError(failure);
          onError?.(failure);
        }
      });
    return () => controller.abort();
  }, [editor, items, text, from, onError]);
  useEffect(
    () => () => {
      if (editor && !editor.isDestroyed)
        setSlashItems(editor, { enabled: false, items: [] });
    },
    [editor],
  );
  return {
    dismiss: () => {
      if (editor && !editor.isDestroyed)
        editor.view.dispatch(
          editor.state.tr.setMeta(slashKey, { dismiss: true }),
        );
    },
    editor,
    error,
    loading,
    query,
    select: (id: string) => (editor ? executeSlashItem(editor, id) : false),
  };
}

/** Items in their order, split where the name of the group changes. */
function groupItems(items: readonly SlashMenuItem[]) {
  const groups: { group?: string; items: SlashMenuItem[] }[] = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last && last.group === item.group) last.items.push(item);
    else groups.push({ group: item.group, items: [item] });
  }
  return groups;
}

export type SlashMenuProps = Omit<
  ComponentProps<typeof SuggestionList>,
  | "active"
  | "busy"
  | "children"
  | "editor"
  | "label"
  | "onActiveChange"
  | "status"
> & {
  editor?: Editor;
  /** Without it, every block that the definition of the editor offers. */
  items?: SlashItemSource;
  /** Draws one row. Its shortcut is added after it. */
  renderItem?: (item: SlashMenuItem, state: { active: boolean }) => ReactNode;
  empty?: ReactNode;
  loadingContent?: ReactNode;
  errorContent?: ReactNode;
  onError?: (error: unknown) => void;
  portalContainer?: HTMLElement;
};
export function SlashMenu({
  editor: explicit,
  items,
  renderItem,
  empty = "No commands found",
  loadingContent = "Loading commands…",
  errorContent = "Commands could not be loaded",
  onError,
  portalContainer,
  ...props
}: SlashMenuProps) {
  const { editor, query, loading, error, select } = useSlashMenu({
    editor: explicit,
    items,
    onError,
  });
  const floating = useFloating({
    middleware: [
      offset(4),
      flip(),
      shift({ padding: 8 }),
      size({
        apply: ({ availableHeight, elements }) => {
          elements.floating.style.maxHeight = `${Math.max(0, Math.min(340, availableHeight))}px`;
        },
        padding: 8,
      }),
    ],
    open: Boolean(query),
    placement: "bottom-start",
    strategy: "fixed",
    whileElementsMounted: autoUpdate,
  });
  useEffect(() => {
    if (!editor || !query) return;
    floating.refs.setPositionReference({
      contextElement: editor.view.dom,
      getBoundingClientRect: () => {
        if (editor.isDestroyed) return new DOMRect();
        const rect = editor.view.coordsAtPos(query.from);
        return new DOMRect(
          rect.left,
          rect.top,
          rect.right - rect.left,
          rect.bottom - rect.top,
        );
      },
    });
    floating.update();
  }, [editor, query, floating.refs, floating.update]);
  if (!editor || !query || editor.view.composing) return null;
  const status = loading
    ? loadingContent
    : error
      ? errorContent
      : query.items.length
        ? undefined
        : empty;
  return createPortal(
    <SuggestionList
      {...props}
      ref={floating.refs.setFloating}
      className={cn("[&_[cmdk-list]]:max-h-none", props.className)}
      active={query.items[query.index]?.id}
      busy={loading}
      data-tiptap-controls=""
      data-tiptap-owner={editor.instanceId}
      editor={editor}
      label={props["aria-label"] ?? "Block commands"}
      status={status}
      style={{ ...floating.floatingStyles, ...props.style }}
    >
      {status === undefined &&
        groupItems(query.items).map(({ group, items }) => (
          <CommandGroup
            key={items[0]?.id}
            className="not-first:mt-1 rounded-none not-first:border-t p-0 not-first:pt-1"
            heading={group}
          >
            {items.map((item) => (
              <CommandItem
                key={item.id}
                className="px-3 max-md:min-h-11"
                disabled={item.disabled}
                onSelect={() => select(item.id)}
                value={item.id}
              >
                {renderItem?.(item, {
                  active: item === query.items[query.index],
                }) ?? (
                  <>
                    {item.icon && (
                      <BlockIcon
                        className="text-muted-foreground"
                        icon={item.icon}
                      />
                    )}
                    <span className="min-w-0 truncate">{item.title}</span>
                  </>
                )}
                {item.shortcut && (
                  // Screen readers would spell this out after every name.
                  <CommandShortcut aria-hidden className="tracking-normal">
                    {item.shortcut}
                  </CommandShortcut>
                )}
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
    </SuggestionList>,
    portalContainer ?? document.body,
  );
}
