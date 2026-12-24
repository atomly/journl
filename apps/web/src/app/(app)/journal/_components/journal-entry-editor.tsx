"use client";

import { focusEmptyEditor } from "@acme/better-editor/ui/focus-empty-editor";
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
} from "react";
import { ConnectedDocumentEditor } from "~/components/editor/document-editor";
import type {
  DocumentSource,
  SavedDocument,
} from "~/components/editor/document-session";
import { useDocumentSession } from "~/components/editor/use-document-session";
import { ExploreNoteLink } from "~/components/references/explore-note-link";
import { ReferenceBacklinks } from "~/components/references/reference-backlinks";
import { documentProtocol } from "~/documents/protocol";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import { useToday } from "~/hooks/use-today";
import { formatDate } from "~/lib/format-date";
import type { JournalListEntry } from "~/trpc";
import { useTRPC } from "~/trpc/react";
import Link from "~/workspaces/link";
import { JournalEntryConvertToPage } from "./journal-entry-convert-to-page";
import { JournalEntryMove } from "./journal-entry-move";
import { JournalEntrySkeleton } from "./journal-entry-skeleton";

type JournalEntryContextValue = {
  documentId: string | null;
  date: string;
  /** The mounted editor, for the blank space around it. */
  editor: RefObject<Editor | undefined>;
  formattedDate: string;
  flush?: () => Promise<void>;
  isToday: boolean;
};

const JournalEntryContext = createContext<JournalEntryContextValue | undefined>(
  undefined,
);

type JournalEntryProviderProps = ComponentProps<"div"> & {
  entry: JournalListEntry;
};

export function JournalEntryProvider({
  className,
  children,
  entry,
  ...rest
}: JournalEntryProviderProps) {
  const editor = useRef<Editor>(undefined);
  const today = useToday();
  const value = useMemo(
    () => ({
      date: entry.date,
      documentId: entry.document_id ?? null,
      editor,
      formattedDate: formatDate(new Date(`${entry.date}T00:00:00`)),
      isToday: entry.date === today,
    }),
    [entry, today],
  );

  return (
    <JournalEntryContext.Provider value={value}>
      <div
        className={cn(value.isToday && "min-h-96 md:min-h-124", className)}
        {...rest}
      >
        {children}
      </div>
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

type JournalEntryWrapperProps = ComponentProps<"div">;

export function JournalEntryWrapper({
  className,
  children,
  ...rest
}: JournalEntryWrapperProps) {
  const { editor, isToday } = useJournalEntry();

  return (
    <div
      data-reading-surface
      data-journal-entry
      onPointerDown={(event) =>
        focusEmptyEditor(event, editor.current, "[data-journal-backlinks]")
      }
      className={cn(isToday && "min-h-96 md:min-h-124", className)}
      {...rest}
    >
      {children}
    </div>
  );
}

type JournalEntryHeaderProps = Omit<ComponentProps<"div">, "children"> & {
  forceDate?: boolean;
  linkDate?: boolean;
};

export function JournalEntryHeader({
  className,
  forceDate = false,
  linkDate = false,
  ...rest
}: JournalEntryHeaderProps) {
  const { date, formattedDate, isToday, documentId, flush } = useJournalEntry();
  const label = isToday && !forceDate ? "Today" : formattedDate;

  return (
    <div
      className={cn(
        "flex min-h-10 pointer-coarse:min-h-11 items-start gap-3",
        className,
      )}
      {...rest}
    >
      <h2 className="journl-editor-title min-w-0 flex-1">
        {linkDate ? <Link href={`/journal/${date}`}>{label}</Link> : label}
      </h2>
      <div className="flex shrink-0 items-center gap-0">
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
  initial?: SavedDocument;
  onCreateAction?: (newEntry: JournalListEntry) => void;
};

/**
 * Edit the entry of one date.
 *
 * The feed or a recent copy can supply the saved document, and an empty date
 * gets a new one. Either way the editor is writable as soon as it shows.
 */
export function JournalEntryEditor({
  initial,
  onCreateAction,
  className,
  children,
}: JournalEntryEditorProps) {
  const entry = useJournalEntry();
  const live = useJournalDocument(entry.date, {
    empty: !entry.documentId && !initial,
    initial,
  });
  useEffect(() => {
    if (!entry.documentId && live.persisted && live.documentId)
      onCreateAction?.({ date: entry.date, document_id: live.documentId });
  }, [
    entry.date,
    entry.documentId,
    live.persisted,
    live.documentId,
    onCreateAction,
  ]);
  if (!live.doc && live.status === "connecting") {
    // The feed knows this date is empty. Keep the writing space in place
    // while the server reserves the same document for all tabs.
    if (onCreateAction && !entry.documentId)
      return (
        <div className="journl-document-editor flex flex-col" aria-busy="true">
          {children}
          <div className="better-editor-tiptap-host min-h-32" />
          <div className="journl-editor-toolbar-row" />
        </div>
      );
    return <JournalEntrySkeleton />;
  }
  const documentId = (live.persisted && live.documentId) || entry.documentId;
  return (
    <JournalEntryContext.Provider
      value={{ ...entry, documentId, flush: live.flush }}
    >
      {live.doc ? (
        <ConnectedDocumentEditor
          className={className}
          showToolbar
          onReady={(instance) => {
            entry.editor.current = instance;
          }}
          agentEditorId={`journal-entry:${entry.date}`}
          document={live.doc}
          editable={live.editable}
          writer={live.writer}
        >
          {children}
        </ConnectedDocumentEditor>
      ) : (
        children
      )}
      {live.persisted && live.documentId && (
        <div data-journal-backlinks>
          <ReferenceBacklinks documentId={live.documentId} />
        </div>
      )}
    </JournalEntryContext.Provider>
  );
}

/**
 * Open the document of a journal date.
 *
 * An empty date shows a new document at once. The first open asks the server
 * to reserve it. If the date already has another document, what was typed is
 * carried over to that one. The date only becomes an entry, and shows up in
 * the rest of the app, once something is written.
 */
function useJournalDocument(
  date: string,
  { empty, initial }: { empty: boolean; initial?: SavedDocument },
) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  // Read when a session starts. Changing it must not start another session,
  // as it would right after the first save makes the date an entry.
  const isEmpty = useRef(empty);
  isEmpty.current = empty;
  const source = useMemo<DocumentSource>(
    () => ({
      get empty() {
        return isEmpty.current;
      },
      href: `/journal/${date}`,
      id: `journal-entry:${date}`,
      open: (api, known) =>
        api.journal.open.mutate({
          date,
          protocol: documentProtocol,
          // A document the server has not confirmed can only be proposed.
          ...(known?.persisted === false
            ? { propose: known.documentId }
            : known && {
                known: {
                  documentId: known.documentId,
                  revision: known.revision,
                },
              }),
        }),
    }),
    [date],
  );
  return useDocumentSession(source, {
    initial,
    saved() {
      // Refresh on the next visit. The feed must not change while being edited.
      for (const queryKey of [
        trpc.journal.getByDate.queryKey({ date }),
        trpc.journal.getEntries.infiniteQueryKey(),
        trpc.journal.getTimeline.infiniteQueryKey(),
      ])
        void queryClient.invalidateQueries({ queryKey, refetchType: "none" });
    },
  });
}

export function JournalEntryAgentView() {
  const { date } = useJournalEntry();
  const { setView } = useJournlAgent();

  useEffect(() => {
    setView({
      date,
      name: "journal-entry",
    });
    return () => {
      setView({
        name: "other",
      });
    };
  }, [date, setView]);

  return null;
}
