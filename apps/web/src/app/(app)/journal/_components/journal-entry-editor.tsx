"use client";

import { focusEmptyEditor } from "@acme/better-editor/ui/focus-empty-editor";
import type { DocumentBlock } from "@acme/document";
import { cn } from "@acme/ui/utils";
import { useQueryClient } from "@tanstack/react-query";
import type { Editor } from "@tiptap/core";
import Link from "next/link";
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
import { DocumentNotice } from "~/components/editor/document-notices";
import type { DocumentSource } from "~/components/editor/document-session";
import { useDocumentSession } from "~/components/editor/use-document-session";

import { ExploreNoteLink } from "~/components/references/explore-note-link";
import { ReferenceBacklinks } from "~/components/references/reference-backlinks";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import { useToday } from "~/hooks/use-today";
import { formatDate } from "~/lib/format-date";
import type { JournalListEntry } from "~/trpc";
import { useTRPC } from "~/trpc/react";
import { JournalEntryConvertToPage } from "./journal-entry-convert-to-page";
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
      documentId: "document_id" in entry ? entry.document_id : null,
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
  previewBlocks?: readonly DocumentBlock[];
  onCreateAction?: (newEntry: JournalListEntry) => void;
};

/**
 * Edit the entry of one date.
 *
 * The feed already has the saved blocks, so they are shown read-only until the
 * live document has loaded.
 */
export function JournalEntryEditor({
  previewBlocks,
  onCreateAction,
  className,
  children,
}: JournalEntryEditorProps) {
  const entry = useJournalEntry();
  const live = useJournalDocument(entry.date);
  useCreatedEntry(
    entry.date,
    live.persisted,
    entry.documentId ? undefined : onCreateAction,
  );
  const extensions = useMemo(
    () => (live.doc ? [live.doc.extension] : []),
    [live.doc],
  );
  const preview = !live.doc && previewBlocks !== undefined;
  if (!live.doc && !preview && live.status === "connecting")
    return <JournalEntrySkeleton />;

  const documentId = (live.persisted && live.documentId) || entry.documentId;
  return (
    <JournalEntryContext.Provider
      value={{ ...entry, documentId, flush: live.flush }}
    >
      {live.doc || preview ? (
        <ConnectedDocumentEditor
          key={preview ? "preview" : "live"}
          agentEditorId={preview ? undefined : `journal-entry:${entry.date}`}
          initialBlocks={preview ? previewBlocks : undefined}
          extensions={extensions}
          writer={live.writer}
          showToolbar
          editable={!preview && live.status === "ready"}
          className={className}
          onReady={(instance) => {
            entry.editor.current = instance;
          }}
        >
          {children}
        </ConnectedDocumentEditor>
      ) : (
        children
      )}
      <DocumentNotice
        status={live.status}
        issue={live.issue}
        canDiscard={live.canDiscard}
        onDiscard={live.discard}
        onReload={() => window.location.reload()}
      />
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
 * An empty date already has a document to type in. It only becomes an entry,
 * and shows up in the rest of the app, once something is written.
 */
function useJournalDocument(date: string) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const source = useMemo<DocumentSource>(
    () => ({
      href: `/journal/${date}`,
      id: `journal-entry:${date}`,
      open: (api) => api.journal.open.mutate({ date }),
    }),
    [date],
  );
  return useDocumentSession(source, {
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

/** Report the new entry once the first writing on an empty date is saved. */
function useCreatedEntry(
  date: string,
  persisted: boolean,
  onCreate: ((entry: JournalListEntry) => void) | undefined,
) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const created = useRef(onCreate);
  created.current = onCreate;
  useEffect(() => {
    if (!persisted || !created.current) return;
    let active = true;
    void queryClient
      .fetchQuery({
        ...trpc.journal.getByDate.queryOptions({ date }),
        staleTime: 0,
      })
      .then((entry) => {
        if (active) created.current?.(entry);
      })
      .catch(() => {
        // The list still picks up the entry on its next refresh.
      });
    return () => {
      active = false;
    };
  }, [date, persisted, queryClient, trpc]);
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
