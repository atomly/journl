"use client";

import type { DocumentSnapshot } from "@acme/better-editor/collaboration/document-transport";
import { focusEmptyEditor } from "@acme/better-editor/ui/focus-empty-editor";
import type { KnownReferences } from "@acme/references";
import { cn } from "@acme/ui/utils";
import { useQueryClient } from "@tanstack/react-query";
import type { Editor } from "@tiptap/core";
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
import { ExploreNoteLink } from "~/components/references/explore-note-link";
import { ReferenceBacklinks } from "~/components/references/reference-backlinks";
import { useOnline } from "~/hooks/use-online";
import { formatDate } from "~/lib/format-date";
import { journalTitle } from "~/lib/journal-date";
import type { JournalListEntry } from "~/trpc";
import { useTRPC } from "~/trpc/react";
import Link from "~/workspaces/link";
import { weekday } from "./journal-dates";
import { JournalEntryConvertToPage } from "./journal-entry-convert-to-page";
import { JournalEntryMove } from "./journal-entry-move";
import { useJournal } from "./journal-provider";
import { UnreadableEntry } from "./unreadable-entry";
import { WaitingForConnection } from "./waiting-for-connection";

type JournalEntryContextValue = {
  documentId: string | null;
  date: string;
  /** The mounted editor, for the blank space around it. */
  editor: RefObject<Editor | undefined>;
  formattedDate: string;
  flush?: () => Promise<void>;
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
  ComponentProps<typeof CollaborativeDocumentEditor>,
  "children" | "className"
> & {
  /** The reader came for this day: `picked` starts typing on an empty one. */
  arriving?: "picked" | "opened";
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
  const entry = useJournalEntry();
  const { date, documentId, lookUp, markWritten, references, today } = entry;
  const { document, editable, flush, missing, writer } = useDocument(snapshot, {
    href: `/journal/${date}`,
    onEvent(event) {
      // Only pages have titles. The entry became one, so the day has another
      // document now. What was typed here stays with the page.
      if (event.type === "title" || event.type === "moved") lookUp();
      else if (event.type === "revision" && event.revision > 0 && !documentId)
        markWritten();
    },
  });

  // Once the edits of a deleted document are gone, show what the day has now.
  const wasMissing = useRef(false);
  useEffect(() => {
    if (wasMissing.current && !missing) lookUp();
    wasMissing.current = missing;
  }, [lookUp, missing]);

  const [editor, setEditor] = useState<Editor>();
  const empty = useIsEmpty(editor) ?? !documentId;
  const drafting = !empty && !documentId;
  useEffect(() => {
    if (drafting) onDraft?.(date);
  }, [date, drafting, onDraft]);
  useStartWriting(editor, { arriving, onArrived });

  return (
    <JournalEntryContext.Provider value={{ ...entry, flush }}>
      <div
        data-journal-empty={
          empty ? (date > today ? "upcoming" : "past") : undefined
        }
      >
        <CollaborativeDocumentEditor
          className={className}
          onReady={(instance) => {
            entry.editor.current = instance;
            setEditor(instance);
          }}
          // A row mounts again when the reader scrolls back. Only go to a linked
          // block on arrival, or it would pull them away from what they read.
          revealLinkedBlock={arriving !== undefined}
          showToolbar="writing"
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

/** Put the caret in an empty day that someone picked, once they see it. */
function useStartWriting(
  editor: Editor | undefined,
  {
    arriving,
    onArrived,
  }: Pick<JournalEntryEditorProps, "arriving" | "onArrived">,
) {
  const arrival = useRef(arriving);
  useEffect(() => {
    if (!arrival.current || !editor) return;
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
  }, [editor, onArrived]);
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
