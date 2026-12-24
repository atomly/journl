"use client";

import { focusEmptyEditor } from "@acme/better-editor/ui/focus-empty-editor";
import type { DocumentBlock } from "@acme/document";
import { cn } from "@acme/ui/utils";
import { useQueryClient } from "@tanstack/react-query";
import type { Editor } from "@tiptap/core";
import {
  type ComponentProps,
  createContext,
  type RefObject,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ConnectedDocumentEditor,
  ConnectedDocumentPreview,
} from "~/components/editor/document-editor";
import type { DocumentSource } from "~/components/editor/document-session";
import { useDocumentSession } from "~/components/editor/use-document-session";
import { ExploreNoteLink } from "~/components/references/explore-note-link";
import { ReferenceBacklinks } from "~/components/references/reference-backlinks";
import { documentProtocol } from "~/documents/protocol";
import { formatDate } from "~/lib/format-date";
import { journalTitle } from "~/lib/journal-date";
import type { JournalListEntry } from "~/trpc";
import { useTRPC } from "~/trpc/react";
import Link from "~/workspaces/link";
import { weekday } from "./journal-dates";
import { JournalEntryConvertToPage } from "./journal-entry-convert-to-page";
import { JournalEntryMove } from "./journal-entry-move";
import { useJournal } from "./journal-provider";

type JournalEntryContextValue = {
  documentId: string | null;
  date: string;
  /** The mounted editor, for the blank space around it. */
  editor: RefObject<Editor | undefined>;
  formattedDate: string;
  flush?: () => Promise<void>;
  today: string;
};

const JournalEntryContext = createContext<JournalEntryContextValue | undefined>(
  undefined,
);

export function JournalEntryProvider({
  children,
  entry,
}: {
  children?: React.ReactNode;
  entry: JournalListEntry;
}) {
  const editor = useRef<Editor>(undefined);
  const { today } = useJournal();
  const value = useMemo(
    () => ({
      date: entry.date,
      documentId: "document_id" in entry ? entry.document_id : null,
      editor,
      formattedDate: formatDate(new Date(`${entry.date}T00:00:00`)),
      today,
    }),
    [entry, today],
  );
  return (
    <JournalEntryContext.Provider value={value}>
      {children}
    </JournalEntryContext.Provider>
  );
}

function useJournalEntry() {
  const context = useContext(JournalEntryContext);
  if (!context) {
    throw new Error(
      "useJournalEntry must be used within a JournalEntryProvider",
    );
  }
  return context;
}

export function JournalEntryWrapper({
  className,
  children,
  ...rest
}: ComponentProps<"section">) {
  const { date, editor } = useJournalEntry();

  return (
    <section
      aria-label={journalTitle(date)}
      data-journal-day={date}
      data-journal-entry
      data-reading-surface
      onPointerDown={(event) =>
        focusEmptyEditor(event, editor.current, "[data-journal-backlinks]")
      }
      className={cn("journal-column journal-day", className)}
      {...rest}
    >
      {children}
    </section>
  );
}

export function JournalEntryHeader({
  className,
  ...rest
}: Omit<ComponentProps<"div">, "children">) {
  const { openDay } = useJournal();
  const { date, formattedDate, today, documentId, flush } = useJournalEntry();

  return (
    <div className={cn("journal-day-heading", className)} {...rest}>
      <div className="min-w-0 flex-1">
        <p>
          {weekday(date)}
          {date === today && " · Today"}
          {date > today && " · Upcoming"}
        </p>
        <h2 className="journl-editor-title">
          <Link
            href={date === today ? "/journal" : `/journal/${date}`}
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey) return;
              event.preventDefault();
              openDay(date);
            }}
          >
            {journalTitle(date)}
          </Link>
        </h2>
      </div>
      <div
        className="-my-1 flex shrink-0 items-center gap-0"
        data-journal-day-actions
      >
        {documentId && <ExploreNoteLink documentId={documentId} />}
        {documentId && (
          <JournalEntryMove
            flush={flush}
            date={date}
            title={formattedDate}
            documentId={documentId}
          />
        )}
        {documentId && (
          <JournalEntryConvertToPage
            flush={flush}
            date={date}
            title={formattedDate}
            documentId={documentId}
          />
        )}
      </div>
    </div>
  );
}

type JournalEntryEditorProps = Pick<
  ComponentProps<typeof ConnectedDocumentEditor>,
  "children" | "className"
> & {
  previewBlocks: readonly DocumentBlock[];
  /** The reader came for this day: `picked` starts typing on an empty one. */
  arriving?: "picked" | "opened";
  onArrived?: () => void;
  /** Someone started writing on a day without an entry. */
  onDraft?: (date: string) => void;
  /** Writing was saved. Can run after the row has left the page. */
  onWritten?: (date: string) => void;
};

/**
 * Edit the entry of one date.
 *
 * The feed already has the saved blocks, so they are shown read-only until the
 * live document has loaded.
 */
export function JournalEntryEditor({
  previewBlocks,
  arriving,
  onArrived,
  onDraft,
  onWritten,
  className,
  children,
}: JournalEntryEditorProps) {
  const entry = useJournalEntry();
  const live = useJournalDocument(entry.date, onWritten);
  const [editor, setEditor] = useState<Editor>();
  const empty = useIsEmpty(editor) ?? previewBlocks.length === 0;
  const editable = live.status === "ready";
  const documentId = (live.persisted && live.documentId) || entry.documentId;

  const drafting = !empty && !documentId;
  useEffect(() => {
    if (drafting) onDraft?.(entry.date);
  }, [drafting, entry.date, onDraft]);

  const arrival = useRef(arriving);
  useEffect(() => {
    if (!arrival.current || !editable || !editor?.isEditable) return;
    let frameId: number;
    const arrive = () => {
      // The list hides its rows until it has reached the day, and a hidden
      // editor cannot take the focus.
      if (!editor.view.dom.checkVisibility({ visibilityProperty: true })) {
        frameId = requestAnimationFrame(arrive);
        return;
      }
      if (arrival.current === "picked" && editor.isEmpty)
        editor.commands.focus(undefined, { scrollIntoView: false });
      arrival.current = undefined;
      onArrived?.();
    };
    frameId = requestAnimationFrame(arrive);
    return () => cancelAnimationFrame(frameId);
  }, [editable, editor, onArrived]);

  const view = {
    children,
    className,
    onReady(instance: Editor) {
      entry.editor.current = instance;
      setEditor(instance);
    },
    // A row mounts again when the reader scrolls back. Only go to a linked
    // block on arrival, or it would pull them away from what they read.
    revealLinkedBlock: arriving !== undefined,
    showToolbar: "writing" as const,
  };
  return (
    <JournalEntryContext.Provider
      value={{ ...entry, documentId, flush: live.flush }}
    >
      <div
        data-journal-empty={
          empty ? (entry.date > entry.today ? "upcoming" : "past") : undefined
        }
      >
        {live.doc ? (
          <ConnectedDocumentEditor
            {...view}
            agentEditorId={`journal-entry:${entry.date}`}
            document={live.doc}
            documentId={documentId ?? undefined}
            editable={editable}
            writer={live.writer}
          />
        ) : (
          <ConnectedDocumentPreview {...view} blocks={previewBlocks} />
        )}
        {empty && !documentId && entry.date !== entry.today && (
          <p className="journal-day-hint">Nothing is saved until you write.</p>
        )}
      </div>
      {live.persisted && live.documentId && (
        <div data-journal-backlinks>
          <ReferenceBacklinks documentId={live.documentId} />
        </div>
      )}
    </JournalEntryContext.Provider>
  );
}

/** Undefined until the editor has mounted. */
function useIsEmpty(editor: Editor | undefined) {
  const [empty, setEmpty] = useState<boolean>();
  useEffect(() => {
    if (!editor) return;
    const update = () => setEmpty(editor.isEmpty);
    update();
    editor.on("update", update);
    return () => {
      editor.off("update", update);
    };
  }, [editor]);
  return empty;
}

/**
 * Open the document of a journal date.
 *
 * An empty date already has a document to type in. It only becomes an entry,
 * and shows up in the rest of the app, once something is written.
 */
function useJournalDocument(
  date: string,
  onWritten: ((date: string) => void) | undefined,
) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const source = useMemo<DocumentSource>(
    () => ({
      href: `/journal/${date}`,
      id: `journal-entry:${date}`,
      open: (api) =>
        api.journal.open.mutate({ date, protocol: documentProtocol }),
    }),
    [date],
  );
  return useDocumentSession(source, {
    saved() {
      onWritten?.(date);
      // Refresh on the next visit. The feed must not change while being edited.
      for (const queryKey of [
        trpc.journal.getByDate.queryKey({ date }),
        trpc.journal.getFeed.infiniteQueryKey(),
      ])
        void queryClient.invalidateQueries({ queryKey, refetchType: "none" });
    },
  });
}
