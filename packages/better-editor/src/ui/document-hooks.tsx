"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useSyncExternalStore,
} from "react";
import type {
  AccountDocuments,
  OpenDocuments,
} from "../collaboration/account-documents";
import type { CollaborativeDocument } from "../collaboration/collaborative-document";
import {
  type DocumentClient,
  openDocuments,
} from "../collaboration/document-client";
import type { DocumentEvent } from "../collaboration/document-event";
import type { DocumentSnapshot } from "../collaboration/document-transport";
import { NOTHING_YET } from "../collaboration/save-state";
import type { DocumentDefinition } from "../spec/types";
import { useCollaborativeDocument } from "./use-collaborative-document";
import { usePausedTyping } from "./use-paused-typing";

/**
 * Create the React hooks of a `DocumentClient`. They know the blocks of its
 * definition.
 *
 * @example
 * ```tsx
 * export const { DocumentProvider, useDocument } =
 *   createDocumentHooks(documentClient);
 *
 * // Once, around everything that a signed-in person sees.
 * <DocumentProvider account={user.id}>{children}</DocumentProvider>;
 *
 * // In a page.
 * const { document, editable } = useDocument(note.snapshot);
 * const { editor } = useCollaborativeEditor({ document, editable });
 * ```
 */
export function createDocumentHooks<const D extends DocumentDefinition>(
  client: DocumentClient<D>,
) {
  const Documents = createContext<OpenDocuments<D> | null>(null);

  /**
   * Gives the components in it the documents of one account, and sends what
   * closed tabs left. Render it once, above the routes, so that navigation
   * does not interrupt a save.
   */
  function DocumentProvider({
    account,
    children,
  }: {
    account: string;
    children: ReactNode;
  }) {
    const documents = useMemo(() => client[openDocuments](account), [account]);
    useEffect(() => documents.sendLeft(), [documents]);
    return <Documents value={documents}>{children}</Documents>;
  }

  function useOpenDocuments() {
    const documents = useContext(Documents);
    if (!documents) throw new Error("Render a DocumentProvider around this");
    return documents;
  }

  /** Everything that the signed-in account edits in this tab. */
  const useDocuments = (): AccountDocuments => useOpenDocuments();

  /** One answer for every document of this tab. */
  function useSaveState() {
    const { onSaveState, saveState } = useOpenDocuments();
    return useSyncExternalStore(onSaveState, saveState, () => NOTHING_YET);
  }

  /**
   * Edit one saved document, and follow it while the component is mounted.
   *
   * The document can be edited at once, and offline. A newer snapshot is taken
   * over, and an older one is ignored. After unmounting, edits that were
   * already made are still sent.
   *
   * @param snapshot - The saved copy that came with the rest of the page.
   * @param options.href - Leads back to the document if it has a problem. It is
   *   the address of the open page, unless that shows several documents.
   */
  function useDocument(
    snapshot: DocumentSnapshot,
    { href }: { href?: string } = {},
  ): {
    document: CollaborativeDocument<D>;
    /** False after a problem that trying again cannot solve. */
    editable: boolean;
    /** The document was deleted, or belongs to someone else now. */
    missing: boolean;
  } {
    const documents = useOpenDocuments();
    const { documentId } = snapshot;
    const document = useCollaborativeDocument(documents, snapshot);
    useEffect(() => {
      const { pathname, search } = window.location;
      return documents.show(documentId, href ?? `${pathname}${search}`);
    }, [documentId, documents, href]);
    const stoppedBy = useSyncExternalStore(
      documents.onSaveState,
      () => documents.stoppedBy(documentId),
      () => undefined,
    );
    return {
      document,
      editable: stoppedBy === undefined,
      missing: stoppedBy === "missing",
    };
  }

  /** Hear what happens to a document while the component is mounted. */
  function useDocumentEvent<Data>(
    event: DocumentEvent<Data>,
    documentId: string,
    listener: (data: Data) => void,
  ) {
    const documents = useOpenDocuments();
    const heard = useEffectEvent(listener);
    useEffect(
      () => documents.on(event, documentId, (data) => heard(data)),
      [documentId, documents, event],
    );
  }

  return {
    DocumentProvider,
    useDocument,
    useDocumentEvent,
    useDocuments,
    usePausedTyping,
    useSaveState,
  };
}
