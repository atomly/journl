"use client";

import {
  onSaveState,
  type SaveState,
  saveStateOf,
} from "@acme/better-editor/collaboration/collaborative-document";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { useOnline } from "~/hooks/use-online";
import { type DocumentSync, documentSync } from "./document-sync";
import type { PageTitleWrite, Title } from "./page-title-write";
import { SignOutNotice } from "./sign-out-notice";

/** Status of one title, open document or mounted editor. */
export type WriteStatus = {
  id: string;
  /** The page or journal date that shows it. Absent if this tab never did. */
  href?: string;
  /** Unsaved changes exist. */
  busy: boolean;
  /**
   * `failed` is only for titles, and `unavailable` only for editors.
   * `unreadable` is for one of several entries in a view.
   */
  status: "ready" | (typeof PROBLEMS)[number];
  /** What happened or how to recover. */
  issue?: string;
  /** Drop the unsaved changes and show what is saved. */
  discard?(): void;
  /** Try a failed save again. */
  retry?(): void;
};

/** What stops the user from writing or saving, for the header to show. */
export type SaveProblem = {
  kind: (typeof PROBLEMS)[number];
  /** The document or title with the problem. Absent if it is the connection. */
  write?: WriteStatus;
  /** Some changes are not saved yet. */
  unsaved: boolean;
};

/**
 * Most urgent first. Saving is not a problem, so it hides none of these. The
 * header would switch back and forth with every save.
 */
const PROBLEMS = [
  "reload",
  "conflict",
  "failed",
  "offline",
  "unavailable",
  "unreadable",
] as const;

/** The one problem to show, if any. Nothing else can be fixed while offline. */
export function saveProblem(
  writes: WriteStatus[],
  online: boolean,
): SaveProblem | undefined {
  const unsaved = writes.some((entry) => entry.busy);
  if (!online)
    return {
      kind: "offline",
      unsaved,
      write: writes.find((entry) => entry.busy),
    };
  for (const kind of PROBLEMS) {
    const affected = writes.filter((entry) => entry.status === kind);
    // Unsaved edits come first.
    const write = affected.find((entry) => entry.busy) ?? affected[0];
    if (write) return { kind, unsaved, write };
  }
}

const DOCUMENT_PROBLEMS = {
  missing: {
    issue: "This document is no longer available.",
    status: "conflict",
  },
  outdated: { issue: undefined, status: "reload" },
  refused: {
    issue:
      "These edits could not be saved. You can copy them from the editor before you discard them.",
    status: "conflict",
  },
  unreachable: { issue: undefined, status: "offline" },
} as const;

/** All documents together. BetterEditor reports their most urgent problem. */
function documentStatus(
  { error, unsaved }: SaveState,
  hrefs: ReadonlyMap<string, string>,
): WriteStatus | undefined {
  if (!error)
    return unsaved
      ? { busy: true, id: "documents", status: "ready" }
      : undefined;
  return {
    busy: unsaved,
    discard: () => void error.discard(),
    href: hrefs.get(error.documentId),
    id: error.documentId,
    ...DOCUMENT_PROBLEMS[error.kind],
  };
}

/**
 * Everything one signed-in user is saving in this tab.
 *
 * Documents save themselves, see `documentSync`. Titles and views register
 * here, so the header can show a single save indicator.
 */
export class EditorWrites {
  /** @param owner - The signed-in account. */
  constructor(
    owner: string,
    readonly documents: DocumentSync = documentSync(owner),
  ) {}
  /** Unsaved titles by workspace and page URL. A move changes the destination. */
  readonly titles = new Map<string, PageTitleWrite>();
  private acknowledged = new Map<string, Title>();
  /** Pick the newer of a loaded title and one this tab saved. */
  titleFor(id: string, loaded: Title) {
    // Browser Back can reuse route data from before the last rename.
    const latest = this.acknowledged.get(id);
    return latest && latest.updated_at > loaded.updated_at ? latest : loaded;
  }
  /** Where this tab showed each document, also after it closed. */
  private hrefs = new Map<string, string>();
  private entries = new Map<string, WriteStatus>();
  private listeners = new Set<() => void>();
  private snapshot: WriteStatus[] = [];
  /** The save state that `snapshot` includes. Undefined if it is out of date. */
  private included?: SaveState;
  /** The problem whose dialog the user closed without resolving it. */
  private minimized?: string;
  getSnapshot = () => {
    const state = saveStateOf(this.documents.storage);
    if (state !== this.included) {
      const documents = documentStatus(state, this.hrefs);
      this.snapshot = [
        ...(documents ? [documents] : []),
        ...this.entries.values(),
      ];
      this.included = state;
      if (!this.snapshot.some((write) => this.isMinimized(write)))
        this.minimized = undefined;
    }
    return this.snapshot;
  };
  /** Something needs attention now. An unreadable entry can wait. */
  hasProblem = () => {
    const problem = saveProblem(this.getSnapshot(), true);
    return problem !== undefined && problem.kind !== "unreadable";
  };
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    const stop = onSaveState(this.documents.storage, listener);
    return () => {
      stop();
      this.listeners.delete(listener);
    };
  };
  private publish() {
    this.included = undefined;
    for (const listener of this.listeners) listener();
  }
  /** Add a write or update its status. */
  track(entry: WriteStatus) {
    const previous = this.entries.get(entry.id);
    if (
      previous?.busy === entry.busy &&
      previous.status === entry.status &&
      previous.issue === entry.issue
    )
      return;
    this.entries.set(entry.id, entry);
    this.publish();
  }
  /** Close or reopen the dialog about a write. A new problem opens it again. */
  minimize(write: WriteStatus, minimized: boolean) {
    this.minimized = minimized ? problemKey(write) : undefined;
    this.publish();
  }
  isMinimized(write: WriteStatus | undefined) {
    return write !== undefined && this.minimized === problemKey(write);
  }
  /** Forget a write whose editor closed. Unsaved changes stay listed. */
  release(id: string) {
    if (!this.entries.get(id)?.busy && this.entries.delete(id)) this.publish();
  }
  /**
   * An editor shows a document.
   *
   * @param href - Leads back to it when a save needs attention.
   * @returns Call it when the editor closes.
   */
  open(documentId: string, href: string) {
    this.hrefs.set(documentId, href);
    const id = `open:${documentId}`;
    this.track({ busy: false, href, id, status: "ready" });
    return () => this.release(id);
  }
  /** Follow a title until it is saved. */
  trackTitle(href: string, write: PageTitleWrite) {
    const id = `title:${href}`;
    const { state } = write.getSnapshot();
    if (state === "saved") {
      this.acknowledged.set(href, write.acknowledged);
      this.titles.delete(href);
      if (this.entries.delete(id)) this.publish();
      return;
    }
    this.titles.set(href, write);
    this.track({
      busy: true,
      href,
      id,
      retry: () => void write.retry(),
      status: state === "saving" ? "ready" : "failed",
    });
  }
}

const problemKey = ({ id, issue }: WriteStatus) => `${id} ${issue}`;

const Root = createContext<Map<string, EditorWrites> | null>(null);
const Owner = createContext<EditorWrites | null>(null);

/** Asks about unsent edits, then opens the sign-out page. */
const LeaveAccount = createContext<((path: string) => void) | null>(null);

/** Holds the writes above all routes, so navigation does not interrupt them. */
export function EditorWritesProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [owners] = useState(() => new Map<string, EditorWrites>());
  /** The sign-out page, while the user decides about unsent edits. */
  const [leavingFor, setLeavingFor] = useState<string>();
  useEffect(() => {
    // Documents ask for themselves, only while an edit is not on the device.
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasUnsavedTitle(owners)) return;
      event.preventDefault();
      event.returnValue = "";
    };
    const online = () => {
      for (const writes of owners.values())
        for (const title of writes.titles.values()) void title.retry();
    };
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("online", online);
    };
  }, [owners]);
  return (
    <Root.Provider value={owners}>
      <LeaveAccount.Provider value={setLeavingFor}>
        {children}
      </LeaveAccount.Provider>
      <SignOutNotice
        open={leavingFor !== undefined}
        onStay={() => setLeavingFor(undefined)}
        onSignOut={() => {
          // The user gave these up, so the browser must not ask again. The
          // sign-out page deletes what is on the device.
          for (const { documents } of owners.values())
            void documents.storage.clear().catch(() => {});
          owners.clear();
          // A full load, so that no open document keeps sending its edits.
          if (leavingFor) window.location.assign(leavingFor);
        }}
      />
    </Root.Provider>
  );
}

function hasUnsavedTitle(owners: Map<string, EditorWrites>) {
  return [...owners.values()].some((writes) => writes.titles.size > 0);
}

/** Selects the writes of the signed-in user and drops those of anyone before. */
export function EditorOwnerProvider({
  owner,
  children,
}: {
  owner: string;
  children: React.ReactNode;
}) {
  const owners = useContext(Root);
  const writes = useMemo(
    () => owners?.get(owner) ?? new EditorWrites(owner),
    [owners, owner],
  );
  useEffect(() => {
    owners?.clear();
    owners?.set(owner, writes);
  }, [owner, owners, writes]);
  return <Owner.Provider value={writes}>{children}</Owner.Provider>;
}

/** The device may never answer. Signing out must still be possible. */
const MAX_COUNT_MS = 1000;

/**
 * Signing out deletes the edits on this device, also those of other tabs.
 *
 * @returns Opens the sign-out page with `open`. If edits would be lost, it asks
 *   first and then loads the page in full.
 */
export function useSignOut() {
  const owners = useContext(Root);
  const ask = useContext(LeaveAccount);
  return useCallback(
    async (path: string, { open }: { open(): void }) => {
      if (owners && ask && (await hasUnsavedWrites(owners))) ask(path);
      else open();
    },
    [ask, owners],
  );
}

async function hasUnsavedWrites(owners: Map<string, EditorWrites>) {
  if (hasUnsavedTitle(owners)) return true;
  for (const { documents } of owners.values()) {
    if (saveStateOf(documents.storage).unsaved) return true;
    const kept = await Promise.race([
      documents.storage.count().catch(() => 0),
      new Promise<number>((resolve) => setTimeout(resolve, MAX_COUNT_MS, 0)),
    ]);
    if (kept) return true;
  }
  return false;
}

export const useEditorWrites = () => useContext(Owner);

/** A view can fail independently of the document that owns its edits. */
export function useDocumentReadError(
  issue: string | undefined,
  status: "unavailable" | "unreadable" = "unavailable",
) {
  const writes = useEditorWrites();
  const id = useId();
  useEffect(() => {
    if (!writes || !issue) return;
    const key = `view:${id}`;
    writes.track({
      busy: false,
      href: window.location.pathname,
      id: key,
      issue,
      status,
    });
    return () => writes.release(key);
  }, [id, issue, status, writes]);
}

const empty: WriteStatus[] = [];
const getEmpty = () => empty;
const subscribeEmpty = () => () => {};
export function useWriteStatuses() {
  const writes = useEditorWrites();
  return useSyncExternalStore(
    writes?.subscribe ?? subscribeEmpty,
    writes?.getSnapshot ?? getEmpty,
    getEmpty,
  );
}

const noProblem = () => false;
/**
 * Whether the header shows a problem. Does not render again for every save.
 */
export function useHasSaveProblem() {
  const writes = useEditorWrites();
  const online = useOnline();
  const blocked = useSyncExternalStore(
    writes?.subscribe ?? subscribeEmpty,
    writes?.hasProblem ?? noProblem,
    noProblem,
  );
  return blocked || !online;
}

/** Whether a title is waiting to be saved. It is only kept in this tab. */
export function useHasUnsavedTitle() {
  const writes = useEditorWrites();
  return useSyncExternalStore(
    writes?.subscribe ?? subscribeEmpty,
    () => (writes?.titles.size ?? 0) > 0,
    noProblem,
  );
}
