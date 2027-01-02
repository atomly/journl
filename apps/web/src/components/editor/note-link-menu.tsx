"use client";

import { openMenu } from "@acme/better-editor/engine/keys";
import { useEditorSelector } from "@acme/better-editor/ui/editor-root";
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
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useDebounce } from "use-debounce";
import { useAppLayout } from "~/app/_components/app-layout-provider";
import {
  keepPreview,
  shownPreviewKey,
} from "~/components/references/shown-preview";
import { journalToday } from "~/lib/journal-date";
import { useTRPC } from "~/trpc/react";
import { useWorkspaces } from "~/workspaces/use-workspaces";
import { type LinkableNote, NoteLinkList } from "./note-link-list";
import { closeNoteLinks, insertNoteLink, noteLinkQuery } from "./note-links";

type Query = NonNullable<ReturnType<typeof noteLinkQuery>>;

/** The list under `@`. Mount it next to the editor that has `noteLinks`. */
export function NoteLinkMenu(props: {
  /** The note being written, which has no use for a link to itself. */
  documentId?: string;
  editor: Editor;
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
  query,
}: Parameters<typeof NoteLinkMenu>[0] & { query: Query }) {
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
    search.remember(
      note,
      workspaces.find(
        ({ id }) => id === note.workspaceId && id !== workspace?.id,
      ),
    );
    insertNoteLink(editor, note);
  };

  // Enter can come before the notes it is about. Once they are there, the key
  // comes again, so it does the same as if someone had waited for them. Another
  // key or a search that fails cancels it.
  const [early, setEarly] = useState<{ enter: KeyboardEvent; place: string }>();
  if (early && early.place !== place) setEarly(undefined);
  useEffect(() => {
    if (!early || search.pending) return;
    setEarly(undefined);
    if (status === "failed") return;
    const { view } = editor;
    view.someProp("handleKeyDown", (press) => press(view, early.enter));
  });

  useLayoutEffect(() => {
    return openMenu(editor, (event) => {
      setEarly(undefined);
      if (event.key === "Escape") {
        closeNoteLinks(editor);
        return true;
      }
      if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey)
        return false;
      if (event.key === "Enter" && !event.shiftKey) {
        if (search.pending) setEarly({ enter: event, place });
        else if (rows) pick(active);
        return search.pending || rows > 0;
      }
      if (!rows || event.shiftKey) return false;
      if (event.key === "ArrowDown") select((active + 1) % rows);
      else if (event.key === "ArrowUp") select((active + rows - 1) % rows);
      else return false;
      return true;
    });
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

  const position = useMenuPosition(editor, query.from);
  if (abandoned) return null;
  return (
    <NoteLinkList
      {...position}
      data-tiptap-controls=""
      data-tiptap-owner={editor.instanceId}
      active={active}
      editor={editor}
      everywhere={everywhere}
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
      readFrom: "all",
      today,
    }),
    ...options,
    enabled: everywhere,
  });
  const searches = everywhere ? [here, all] : [here];
  // The current workspace comes first, so asking for more never hides a note.
  const found = new Map<string, LinkableNote & { readAt: number }>();
  for (const search of searches) {
    // Without a connection, no answer comes to replace the one for older letters.
    if (search.isPlaceholderData && search.isPaused) continue;
    for (const note of search.data?.items ?? [])
      if (note.documentId !== documentId && !found.has(note.documentId))
        found.set(note.documentId, { ...note, readAt: search.dataUpdatedAt });
  }
  const notes = [...found.values()];
  const failed = searches.some(
    (search) => search.isError || search.fetchStatus === "paused",
  );
  const pending =
    query !== typed ||
    (!failed &&
      searches.some((search) => search.isPending || search.isPlaceholderData));
  return {
    fetching: pending || searches.some((search) => search.isFetching),
    notes,
    /** The notes shown are not yet the ones for what was typed. */
    pending,
    /**
     * The new link starts with what the list says about the note.
     *
     * @param home - The workspace of the note, if the reader is in another.
     */
    remember(
      { documentId, href, kind, readAt, title }: (typeof notes)[number],
      home?: { icon: string; name: string },
    ) {
      const target = { documentId, kind: "document" } as const;
      // What another link already shows can say more than the list.
      if (queryClient.getQueryData(shownPreviewKey(trpc, target))) return;
      keepPreview(queryClient, trpc, target, {
        preview: {
          href,
          kind,
          status: "ready",
          title,
          workspace: home && { icon: home.icon, name: home.name },
        },
        readAt,
      });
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
