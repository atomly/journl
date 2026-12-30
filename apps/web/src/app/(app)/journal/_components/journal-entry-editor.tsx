"use client";

import type { DocumentSnapshot } from "@acme/better-editor/collaboration/document-transport";
import { goTo, read, startWriting } from "@acme/better-editor/engine/open-note";
import { useEditorSelector } from "@acme/better-editor/ui/editor-root";
import { focusEmptyEditor } from "@acme/better-editor/ui/focus-empty-editor";
import { useEvent } from "@acme/events/react";
import type { KnownReferences } from "@acme/references";
import { cn } from "@acme/ui/utils";
import { useQueryClient } from "@tanstack/react-query";
import type { Editor } from "@tiptap/core";
import Link from "next/link";
import {
  type ComponentProps,
  createContext,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { CollaborativeDocumentEditor } from "~/components/editor/collaborative-document-editor";
import { useDocumentReadError } from "~/components/editor/editor-writes";
import { useDocument } from "~/components/editor/use-document";
import { useSavedTitle } from "~/components/editor/use-saved-title";
import { ReferenceBacklinks } from "~/components/references/reference-backlinks";
import { documentMoved } from "~/events/definitions";
import { useOnline } from "~/hooks/use-online";
import { formatDate } from "~/lib/format-date";
import { journalTitle } from "~/lib/journal-date";
import type { JournalListEntry } from "~/trpc";
import { useTRPC } from "~/trpc/react";
import { useWorkspaceId } from "~/workspaces/workspace-scope";
import { weekday } from "./journal-dates";
import { JournalEntryActions } from "./journal-entry-actions";
import { useJournal } from "./journal-provider";
import { UnreadableEntry } from "./unreadable-entry";
import { WaitingForConnection } from "./waiting-for-connection";

type JournalEntryContextValue = {
  documentId: string | null;
  date: string;
  /** The mounted editor, for the blank space around it. */
  editor: RefObject<Editor | undefined>;
  formattedDate: string;
  saveNow?: () => Promise<void>;
  today: string;
  /** The saved copy. Absent until it is loaded. */
  document?: DocumentSnapshot;
  references?: KnownReferences;
  isUnreadable: boolean;
  /** Ask the server for the day again, because its document is another one. */
  lookUp: () => void;
  /** The day has writing now. */
  markWritten: () => void;
};

const JournalEntryContext = createContext<JournalEntryContextValue | undefined>(
  undefined,
);

const DaysReadAt = createContext<number | undefined>(undefined);

/**
 * Says how old the loaded days are. Days that load later count as old as the
 * first ones, so at worst one asks for something that it has.
 */
export function DaysReadAtProvider({
  children,
  readAt,
}: {
  children: React.ReactNode;
  readAt: number;
}) {
  // Typing in a day or loading more days gives the whole list a new time.
  const [first] = useState(readAt);
  return <DaysReadAt.Provider value={first}>{children}</DaysReadAt.Provider>;
}

type JournalEntryProviderProps = {
  children?: React.ReactNode;
  entry: JournalListEntry;
  /** The day got its first writing, or another document. */
  onEntryChange: (entry: JournalListEntry) => void;
};

export function JournalEntryProvider({
  children,
  entry,
  onEntryChange,
}: JournalEntryProviderProps) {
  const editor = useRef<Editor>(undefined);
  const { today } = useJournal();
  const lookUp = useLookUp(entry.date, onEntryChange);
  const value = useMemo(
    () => ({
      date: entry.date,
      document: entry.document,
      documentId: entry.document_id ?? null,
      editor,
      formattedDate: formatDate(new Date(`${entry.date}T00:00:00`)),
      isUnreadable: entry.contentReadError ?? false,
      lookUp,
      markWritten: () =>
        onEntryChange({ ...entry, document_id: entry.document?.documentId }),
      references: entry.references,
      today,
    }),
    [entry, lookUp, onEntryChange, today],
  );
  return (
    <JournalEntryContext.Provider value={value}>
      {children}
    </JournalEntryContext.Provider>
  );
}

/** Ask the server which document a day has. It tries until that works. */
function useLookUp(date: string, onFound: (entry: JournalListEntry) => void) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return useCallback(() => {
    queryClient
      .fetchQuery({
        ...trpc.journal.getByDate.queryOptions({ date }),
        gcTime: 0,
        retry: true,
        staleTime: 0,
      })
      .then(onFound)
      // The account changed, which clears its queries.
      .catch(() => {});
  }, [date, onFound, queryClient, trpc]);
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
  const workspaceId = useWorkspaceId();
  const { openDay } = useJournal();
  const { date, formattedDate, today, documentId, saveNow } = useJournalEntry();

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
            href={`/w/${workspaceId}/journal${date === today ? "" : `/${date}`}`}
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
      {/* It has its room before there is an entry, so the date stays in place. */}
      <div
        className="-my-1 pointer-coarse:size-11 size-10 shrink-0"
        data-journal-day-actions
      >
        {documentId && (
          <JournalEntryActions
            date={date}
            documentId={documentId}
            saveNow={saveNow}
            title={formattedDate}
          />
        )}
      </div>
    </div>
  );
}

type JournalEntryEditorProps = Pick<
  ComponentProps<typeof CollaborativeDocumentEditor>,
  "children" | "className"
> & {
  /**
   * The reader came for this day. They picked it to write in it, or followed a
   * link to a block.
   */
  arriving?: { block?: string; picked: boolean };
  onArrived?: () => void;
  /** Someone started writing on a day without an entry. */
  onDraft?: (date: string) => void;
};

/**
 * Edit the entry of one day.
 *
 * A day without writing has a document too, so it can be typed in as soon as
 * it shows. It becomes an entry, and shows up in the rest of the app, once
 * something is written.
 */
export function JournalEntryEditor(props: JournalEntryEditorProps) {
  const { document, formattedDate, isUnreadable, lookUp } = useJournalEntry();
  const isOnline = useOnline();
  const isUnknown = !document && !isUnreadable;
  useEffect(() => {
    if (isUnknown) lookUp();
  }, [isUnknown, lookUp]);
  // The header says so too, unless something is more urgent.
  useDocumentReadError(
    isUnreadable
      ? `The writing of ${formattedDate} can’t be shown. It has not been changed.`
      : undefined,
    "unreadable",
  );

  if (document) return <OpenJournalEntry {...props} snapshot={document} />;
  if (isUnreadable) return <UnreadableEntry>{props.children}</UnreadableEntry>;
  if (!isOnline)
    return (
      <div>
        {props.children}
        <WaitingForConnection />
      </div>
    );
  // Keep the writing space in place while the day is looked up.
  return (
    <div className="journl-document-editor flex flex-col" aria-busy="true">
      {props.children}
      <div className="better-editor-tiptap-host" />
      <div className="journl-editor-toolbar-row" />
    </div>
  );
}

function OpenJournalEntry({
  arriving,
  children,
  className,
  onArrived,
  onDraft,
  snapshot,
}: JournalEntryEditorProps & { snapshot: DocumentSnapshot }) {
  const workspaceId = useWorkspaceId();
  const entry = useJournalEntry();
  const { date, documentId, lookUp, markWritten, references, today } = entry;
  const address = `/w/${workspaceId}/journal/${date}`;
  const { document, editable, missing, saveNow, writer } = useDocument(
    snapshot,
    {
      href: address,
      onSaved(revision) {
        if (revision > 0 && !documentId) markWritten();
      },
    },
  );
  // Only pages have titles. The entry became one, so the day has another
  // document now. What was typed here stays with the page.
  useSavedTitle(snapshot.documentId, lookUp, useContext(DaysReadAt));
  useEvent(documentMoved, (moved) => {
    if (moved.documentId === snapshot.documentId) lookUp();
  });

  // Once the edits of a deleted document are gone, show what the day has now.
  const wasMissing = useRef(false);
  useEffect(() => {
    if (wasMissing.current && !missing) lookUp();
    wasMissing.current = missing;
  }, [lookUp, missing]);

  const [editor, setEditor] = useState<Editor>();
  const empty =
    useEditorSelector((shown) => read(shown).empty, editor) ?? !documentId;
  const drafting = !empty && !documentId;
  useEffect(() => {
    if (drafting) onDraft?.(date);
  }, [date, drafting, onDraft]);
  // A row mounts again when the reader scrolls back. Only go to a linked block
  // on arrival, or it would pull them away from what they read.
  const arrival = useRef(arriving);
  useEffect(() => {
    if (!arrival.current || !editor) return;
    const { block, picked } = arrival.current;
    if (block) goTo(editor, block);
    else if (picked && read(editor).empty) startWriting(editor);
    arrival.current = undefined;
    onArrived?.();
  }, [editor, onArrived]);

  return (
    <JournalEntryContext.Provider value={{ ...entry, saveNow }}>
      <div>
        <CollaborativeDocumentEditor
          className={className}
          placeholder={
            date > today ? "Write something for this day" : "Start writing"
          }
          onReady={(instance) => {
            entry.editor.current = instance;
            setEditor(instance);
          }}
          showToolbar="writing"
          address={address}
          agentEditorId={`journal-entry:${date}`}
          document={document}
          knownReferences={references}
          editable={editable}
          writer={writer}
        >
          {children}
        </CollaborativeDocumentEditor>
        {empty && !documentId && date !== today && (
          <p className="journal-day-hint">Nothing is saved until you write.</p>
        )}
      </div>
      {documentId && (
        <div data-journal-backlinks>
          <ReferenceBacklinks documentId={documentId} />
        </div>
      )}
    </JournalEntryContext.Provider>
  );
}
