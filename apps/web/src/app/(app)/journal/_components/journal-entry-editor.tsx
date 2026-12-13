"use client";

import type { DocumentBlock } from "@acme/document";
import { cn } from "@acme/ui/utils";
import Link from "next/link";
import {
  type ComponentProps,
  createContext,
  useContext,
  useEffect,
  useMemo,
} from "react";
import { ConnectedDocumentEditor } from "~/components/editor/document-editor";

import { ExploreNoteLink } from "~/components/references/explore-note-link";
import { ReferenceBacklinks } from "~/components/references/reference-backlinks";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import { formatDate } from "~/lib/format-date";
import type { JournalListEntry } from "~/trpc";
import { JournalEntryConvertToPage } from "./journal-entry-convert-to-page";
import { JournalEntrySkeleton } from "./journal-entry-skeleton";
import { useJournalSession } from "./use-journal-session";

type JournalEntryContextValue = {
  documentId: string | null;
  updatedAt: string | null;
  date: string;
  formattedDate: string;
  flush?: () => Promise<string>;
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
  const value = useMemo(() => {
    const date = new Date(`${entry.date}T00:00:00`);
    const now = new Date();
    const isToday =
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate();
    const formattedDate = formatDate(date);
    return {
      date: entry.date,
      documentId: "document_id" in entry ? entry.document_id : null,
      formattedDate,
      isToday,
      updatedAt: "updated_at" in entry ? entry.updated_at : null,
    };
  }, [entry]);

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
  const { isToday } = useJournalEntry();

  return (
    <div
      data-reading-surface
      data-journal-entry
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
  const { date, formattedDate, isToday, documentId, updatedAt, flush } =
    useJournalEntry();
  const label = isToday && !forceDate ? "Today" : formattedDate;

  return (
    <div
      className={cn(
        "flex min-h-10 pointer-coarse:min-h-11 items-start gap-3",
        className,
      )}
      {...rest}
    >
      <h2 className="min-w-0 flex-1 font-bold text-3xl text-foreground md:text-4xl lg:text-5xl">
        {linkDate ? <Link href={`/journal/${date}`}>{label}</Link> : label}
      </h2>
      <div className="flex shrink-0 items-center gap-0">
        {documentId && <ExploreNoteLink documentId={documentId} />}
        {documentId && updatedAt && (
          <JournalEntryConvertToPage
            flush={flush}
            date={date}
            title={formattedDate}
            documentId={documentId}
            updatedAt={updatedAt}
          />
        )}
      </div>
    </div>
  );
}

type JournalEntryEditorProps = Omit<
  React.ComponentProps<typeof ConnectedDocumentEditor>,
  "initialBlocks" | "onCommit"
> & {
  previewBlocks?: readonly DocumentBlock[];
  onCreateAction?: (newEntry: JournalListEntry) => void;
};

export function JournalEntryEditor(props: JournalEntryEditorProps) {
  const entry = useJournalEntry();
  const live = useJournalSession(
    entry.date,
    entry.documentId ? undefined : props.onCreateAction,
  );
  const extensions = useMemo(
    () => (live.doc ? [live.doc.extension] : []),
    [live.doc],
  );
  // The feed has already fetched the blocks. Keep them read-only while
  // opening the session. Only its Yjs document can accept writes.
  const preview = !live.doc && props.previewBlocks !== undefined;
  if (!live.doc && !preview && live.status === "connecting")
    return <JournalEntrySkeleton />;

  return (
    <JournalEntryContext.Provider
      value={{
        ...entry,
        documentId: live.documentId ?? entry.documentId,
        flush: live.flush,
        updatedAt: live.updatedAt ?? entry.updatedAt,
      }}
    >
      {live.doc || preview ? (
        <ConnectedDocumentEditor
          key={preview ? "preview" : "session"}
          agentEditorId={preview ? undefined : `journal-entry:${entry.date}`}
          initialBlocks={preview ? props.previewBlocks : undefined}
          extensions={extensions}
          collaborativeWriter={live.writer}
          showToolbar
          editable={!preview && live.status === "ready"}
          className={props.className}
        >
          {props.children}
        </ConnectedDocumentEditor>
      ) : (
        props.children
      )}
      {live.status === "offline" && (
        <p role="status">
          {live.issue ?? "Offline. Your edits are kept in this tab."}
        </p>
      )}
      {live.status === "conflict" && <p role="alert">{live.issue}</p>}
      {live.status === "conflict" && (
        <button type="button" onClick={live.recover}>
          Download draft and reopen saved entry
        </button>
      )}
      {live.documentId && <ReferenceBacklinks documentId={live.documentId} />}
    </JournalEntryContext.Provider>
  );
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
