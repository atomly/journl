"use client";

import { useEditorSelector } from "@acme/better-editor/ui/editor-root";
import type { ReferencePreviewData } from "@acme/references";
import { useIsMobile } from "@acme/ui/use-mobile";
import {
  autoUpdate,
  flip,
  offset,
  shift,
  size,
  useFloating,
} from "@floating-ui/react";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { Editor } from "@tiptap/core";
import {
  type CSSProperties,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useDebounce } from "use-debounce";
import { useAppLayout } from "~/app/_components/app-layout-provider";
import { journalToday } from "~/lib/journal-date";
import { useTRPC } from "~/trpc/react";
import { useWorkspaces } from "~/workspaces/use-workspaces";
import { type LinkableNote, NoteLinkList } from "./note-link-list";
import {
  closeNoteLinks,
  insertNoteLink,
  type NoteLinkKeys,
  noteLinkQuery,
} from "./note-links";

type Query = NonNullable<ReturnType<typeof noteLinkQuery>>;

/** The list under `@`. Mount it next to the editor that has `createNoteLinks`. */
export function NoteLinkMenu(props: {
  /** The note being written, which has no use for a link to itself. */
  documentId?: string;
  editor: Editor;
  keys: NoteLinkKeys;
}) {
  const { editor } = props;
  const query = useEditorSelector(
    (instance) => (instance.isDestroyed ? undefined : noteLinkQuery(instance)),
    editor,
  );
  if (!query) return null;
  // A new list for every "@", so it opens in the current workspace again.
  return createPortal(<OpenMenu {...props} query={query} />, document.body);
}

function OpenMenu({
  documentId,
  editor,
  keys,
  query,
}: Parameters<typeof NoteLinkMenu>[0] & { query: Query }) {
  const id = useId();
  const { active: workspace, list: workspaces } = useWorkspaces();
  const [everywhere, setEverywhere] = useState(false);
  const [today] = useState(journalToday);
  const typed = query.text.trim();
  const search = useNoteSearch({ documentId, everywhere, today, typed });
  const { notes, status } = search;
  const rows = notes.length + (workspace && workspaces.length > 1 ? 1 : 0);

  // The selection starts again at the top for every search.
  const place = `${everywhere} ${typed}`;
  const [selected, setSelected] = useState({ index: 0, place });
  const active =
    selected.place === place ? Math.min(selected.index, rows - 1) : 0;
  const select = (index: number) => setSelected({ index, place });

  const pick = (index: number) => {
    const note = notes[index];
    if (!note) {
      setEverywhere(!everywhere);
      return;
    }
    search.remember(note);
    insertNoteLink(editor, note);
  };

  // Enter can come before the results. It then waits for the ones it is about.
  const [waiting, setWaiting] = useState<string>();
  useEffect(() => {
    if (waiting === undefined || search.pending) return;
    setWaiting(undefined);
    if (waiting === place && notes.length) pick(active);
  });

  useLayoutEffect(() => {
    keys.onKeyDown = (event) => {
      if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey)
        return false;
      if (event.key === "Enter" && !event.shiftKey) {
        if (search.pending) setWaiting(place);
        else if (rows) pick(active);
        return search.pending || rows > 0;
      }
      if (!rows || event.shiftKey) return false;
      if (event.key === "ArrowDown") select((active + 1) % rows);
      else if (event.key === "ArrowUp") select((active + rows - 1) % rows);
      else return false;
      return true;
    };
    return () => {
      keys.onKeyDown = undefined;
    };
  });

  // Nothing is called this, so the "@" was just part of the text.
  const abandoned =
    !search.fetching &&
    !notes.length &&
    Boolean(typed) &&
    /\s$/.test(query.text);
  useEffect(() => {
    if (abandoned) closeNoteLinks(editor);
  }, [abandoned, editor]);

  useEffect(() => {
    const { dom } = editor.view;
    dom.setAttribute("aria-controls", id);
    dom.setAttribute("aria-autocomplete", "list");
    if (rows) dom.setAttribute("aria-activedescendant", `${id}-${active}`);
    return () => {
      dom.removeAttribute("aria-controls");
      dom.removeAttribute("aria-autocomplete");
      dom.removeAttribute("aria-activedescendant");
    };
  }, [active, editor, id, rows]);

  const position = useMenuPosition(editor, query.from);
  if (abandoned) return null;
  return (
    <NoteLinkList
      {...position}
      data-tiptap-controls=""
      data-tiptap-owner={editor.instanceId}
      active={active}
      everywhere={everywhere}
      id={id}
      notes={notes}
      onActiveChange={select}
      onPick={pick}
      query={typed}
      status={status}
      today={today}
      workspace={workspace}
      workspaces={workspaces}
    />
  );
}

function useNoteSearch({
  documentId,
  everywhere,
  today,
  typed,
}: {
  documentId?: string;
  everywhere: boolean;
  today: string;
  typed: string;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [query] = useDebounce(typed, 100);
  const options = { placeholderData: keepPreviousData, retry: false };
  const here = useQuery({
    ...trpc.references.searchTargets.queryOptions({ query, today }),
    ...options,
  });
  const all = useQuery({
    ...trpc.references.searchTargets.queryOptions({
      query,
      today,
      workspaceId: "all",
    }),
    ...options,
    enabled: everywhere,
  });
  const searches = everywhere ? [here, all] : [here];
  // The current workspace comes first, so asking for more never hides a note.
  const found = new Map<string, LinkableNote>();
  for (const { data } of searches)
    for (const note of data?.items ?? [])
      if (note.documentId !== documentId && !found.has(note.documentId))
        found.set(note.documentId, note);
  const notes = [...found.values()];
  const failed = searches.some(
    (search) => search.isError || search.fetchStatus === "paused",
  );
  const pending =
    !failed &&
    (query !== typed ||
      searches.some((search) => search.isPending || search.isPlaceholderData));
  return {
    fetching: pending || searches.some((search) => search.isFetching),
    notes,
    /** The notes shown are not yet the ones for what was typed. */
    pending,
    /** Name the new link at once. The rest of its preview loads as usual. */
    remember({ documentId, href, kind, title }: LinkableNote) {
      const target = { documentId, kind: "document" } as const;
      const preview: ReferencePreviewData = {
        href,
        kind,
        status: "ready",
        title,
      };
      queryClient.setQueryData(
        trpc.references.getPreviews.queryKey({ targets: [target] }),
        (known) => known ?? { items: [{ preview, target }] },
        { updatedAt: 0 },
      );
    },
    status: failed
      ? "failed"
      : searches.some((search) => !search.data)
        ? "loading"
        : "ready",
  } as const;
}

/** Below `@` on a computer. On a phone, right above the keyboard. */
function useMenuPosition(
  editor: Editor,
  from: number,
): { ref: (node: HTMLDivElement | null) => void; style: CSSProperties } {
  const isMobile = useIsMobile();
  const { refs, floatingStyles, update } = useFloating({
    middleware: [
      offset(6),
      flip({ padding: 8 }),
      shift({ padding: 8 }),
      size({
        apply: ({ availableHeight, elements }) => {
          elements.floating.style.maxHeight = `${Math.max(0, availableHeight)}px`;
        },
        padding: 8,
      }),
    ],
    placement: "bottom-start",
    strategy: "fixed",
    whileElementsMounted: isMobile ? undefined : autoUpdate,
  });
  useLayoutEffect(() => {
    refs.setPositionReference({
      contextElement: editor.view.dom,
      getBoundingClientRect: () => {
        if (editor.isDestroyed) return new DOMRect();
        const { bottom, left, top } = editor.view.coordsAtPos(from);
        return new DOMRect(left - 4, top, 0, bottom - top);
      },
    });
    update();
  }, [editor, from, refs, update]);

  const menu = useRef<HTMLDivElement>(null);
  const bottom = useKeyboardTop(isMobile);
  const { scrollElement } = useAppLayout();
  // The list must not cover the words that are being typed.
  useEffect(() => {
    const node = menu.current;
    if (!isMobile || !node || !scrollElement || bottom === undefined) return;
    const reveal = () => {
      const hidden =
        editor.view.coordsAtPos(from).bottom +
        12 -
        node.getBoundingClientRect().top;
      if (hidden > 0) scrollElement.scrollBy({ top: hidden });
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(node);
    return () => observer.disconnect();
  }, [bottom, editor, from, isMobile, scrollElement]);

  return {
    ref: (node) => {
      menu.current = node;
      refs.setFloating(node);
    },
    style: isMobile
      ? {
          bottom: (bottom ?? 0) + 8,
          left: 8,
          position: "fixed",
          width: "calc(100vw - 16px)",
        }
      : floatingStyles,
  };
}

/** How far the keyboard reaches above the bottom edge of the window. */
function useKeyboardTop(enabled: boolean) {
  const [bottom, setBottom] = useState<number>();
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!enabled || !viewport) return;
    const measure = () =>
      setBottom(
        Math.max(
          0,
          Math.round(
            document.documentElement.clientHeight -
              viewport.height -
              viewport.offsetTop,
          ),
        ),
      );
    measure();
    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    return () => {
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
    };
  }, [enabled]);
  return bottom;
}
