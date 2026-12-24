"use client";

import type { DocumentSnapshot } from "@acme/better-editor/collaboration/document-transport";
import { focusEmptyEditor } from "@acme/better-editor/ui/focus-empty-editor";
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
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ConnectedDocumentEditor } from "~/components/editor/document-editor";
import { useDocument } from "~/components/editor/use-document";
import { ExploreNoteLink } from "~/components/references/explore-note-link";
import { ReferenceBacklinks } from "~/components/references/reference-backlinks";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import { useToday } from "~/hooks/use-today";
import { formatDate } from "~/lib/format-date";
import type { JournalRow } from "~/trpc";
import { useTRPC } from "~/trpc/react";
import Link from "~/workspaces/link";
import { JournalEntryConvertToPage } from "./journal-entry-convert-to-page";
import { JournalEntryMove } from "./journal-entry-move";

type JournalEntryContextValue = {
  documentId: string | null;
  date: string;
  /** The mounted editor, for the blank space around it. */
  editor: RefObject<Editor | undefined>;
  formattedDate: string;
  flush?: () => Promise<void>;
  isToday: boolean;
  /** The saved copy. Absent until it is loaded. */
  document?: DocumentSnapshot;
  isUnreadable: boolean;
  /** Ask the server for the date again, because its document is another one. */
  lookUp: () => void;
  /** The date has writing now. */
  markWritten: () => void;
};

const JournalEntryContext = createContext<JournalEntryContextValue | undefined>(
  undefined,
);

type JournalEntryProviderProps = ComponentProps<"div"> & {
  entry: JournalRow;
  /** The date got its first writing, or another document. */
  onEntryChange?: (entry: JournalRow) => void;
};

export function JournalEntryProvider({
  className,
  children,
  entry: given,
  onEntryChange,
  ...rest
}: JournalEntryProviderProps) {
  const [changed, setChanged] = useState<{
    from: JournalRow;
    to: JournalRow;
  }>();
  // A newer row from the feed replaces what changed here.
  const entry = changed?.from === given ? changed.to : given;
  const editor = useRef<Editor>(undefined);
  const today = useToday();
  const change = useRef<(next: JournalRow) => void>(undefined);
  useLayoutEffect(() => {
    change.current = (to) => {
      setChanged({ from: given, to });
      onEntryChange?.(to);
    };
  });
  const lookUp = useLookUp(entry.date, change);
  const value = useMemo(
    () => ({
      date: entry.date,
      document: entry.document,
      documentId: entry.document_id ?? null,
      editor,
      formattedDate: formatDate(new Date(`${entry.date}T00:00:00`)),
      isToday: entry.date === today,
      isUnreadable: entry.contentReadError ?? false,
      lookUp,
      markWritten: () =>
        change.current?.({ ...entry, document_id: entry.document?.documentId }),
    }),
    [entry, lookUp, today],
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

/** Ask the server which document a date has. It tries until that works. */
function useLookUp(
  date: string,
  found: RefObject<((entry: JournalRow) => void) | undefined>,
) {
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
      .then((entry) => found.current?.(entry))
      // The account changed, which clears its queries.
      .catch(() => {});
  }, [date, found, queryClient, trpc]);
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
>;

/**
 * Edit the entry of one date.
 *
 * A date without writing has a document too, so it can be typed in as soon as
 * it shows. It becomes an entry, and shows up in the rest of the app, once
 * something is written.
 */
export function JournalEntryEditor(props: JournalEntryEditorProps) {
  const { document, isUnreadable, lookUp } = useJournalEntry();
  const isUnknown = !document && !isUnreadable;
  useEffect(() => {
    if (isUnknown) lookUp();
  }, [isUnknown, lookUp]);

  if (document) return <OpenJournalEntry {...props} snapshot={document} />;
  if (isUnreadable)
    return (
      <div className="space-y-4" data-journal-content-unavailable>
        {props.children}
        <p role="status" className="text-muted-foreground text-sm">
          This entry could not be opened safely. Its saved content is unchanged.
          Other entries are still available.
        </p>
      </div>
    );
  // Keep the writing space in place while the date is looked up.
  return (
    <div className="journl-document-editor flex flex-col" aria-busy="true">
      {props.children}
      <div className="better-editor-tiptap-host min-h-32" />
      <div className="journl-editor-toolbar-row" />
    </div>
  );
}

function OpenJournalEntry({
  children,
  className,
  snapshot,
}: JournalEntryEditorProps & { snapshot: DocumentSnapshot }) {
  const entry = useJournalEntry();
  const { date, documentId, lookUp, markWritten } = entry;
  const { document, editable, flush, missing, writer } = useDocument(snapshot, {
    href: `/journal/${date}`,
    onEvent(event) {
      // Only pages have titles. The entry became one, so the date has another
      // document now. What was typed here stays with the page.
      if (event.type !== "revision") lookUp();
      else if (event.revision > 0 && !documentId) markWritten();
    },
  });

  // Once the edits of a deleted document are gone, show what the date has now.
  const wasMissing = useRef(false);
  useEffect(() => {
    if (wasMissing.current && !missing) lookUp();
    wasMissing.current = missing;
  }, [lookUp, missing]);

  return (
    <JournalEntryContext.Provider value={{ ...entry, flush }}>
      <ConnectedDocumentEditor
        className={className}
        showToolbar
        onReady={(instance) => {
          entry.editor.current = instance;
        }}
        agentEditorId={`journal-entry:${date}`}
        document={document}
        editable={editable}
        writer={writer}
      >
        {children}
      </ConnectedDocumentEditor>
      {documentId && (
        <div data-journal-backlinks>
          <ReferenceBacklinks documentId={documentId} />
        </div>
      )}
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
