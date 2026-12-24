"use client";

import type { SessionStatus } from "@acme/better-editor/collaboration/session";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { useOnline } from "~/hooks/use-online";
import type { PageTitleWrite, Title } from "./page-title-write";

/** Status of one document, title or mounted editor. */
export type WriteStatus = {
  id: string;
  /** The page or journal date that shows it. */
  href: string;
  /** Unsaved changes exist. */
  busy: boolean;
  /** Unsaved changes are kept on this device, so a reload does not lose them. */
  kept?: boolean;
  /** `failed` is only for titles. */
  status: SessionStatus | "failed" | "unavailable";
  /** What happened or how to recover. */
  issue?: string;
  /** The user closed the dialog about this problem without resolving it. */
  minimized?: boolean;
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
  /** Documents keep their unsaved changes on this device. */
  kept?: boolean;
};

/** Most urgent first. */
const PROBLEMS = [
  "reload",
  "conflict",
  "failed",
  "offline",
  "unavailable",
] as const;

/** The one problem to show, if any. Nothing else can be fixed while offline. */
export function saveProblem(
  writes: WriteStatus[],
  online: boolean,
): SaveProblem | undefined {
  const unsaved = writes.some((entry) => entry.busy);
  if (!online)
    return {
      kept:
        writes.some((entry) => entry.kept) &&
        writes.every((entry) => !entry.busy || entry.kept),
      kind: "offline",
      unsaved,
      write: writes.find((entry) => entry.busy),
    };
  for (const kind of PROBLEMS) {
    const affected = writes.filter((entry) => entry.status === kind);
    // Unsaved edits come first, then those the user has not seen a dialog for.
    const write =
      affected.find((entry) => entry.busy && !entry.minimized) ??
      affected.find((entry) => entry.busy) ??
      affected[0];
    if (write) return { kind, unsaved, write };
  }
}

/**
 * Everything one signed-in user is saving in this tab.
 *
 * Writes register here so the header can show a single save indicator, and so
 * leaving a page does not lose edits that are still being sent.
 */
export class EditorWrites {
  /** @param owner - The signed-in account. */
  constructor(readonly owner?: string) {}
  /** Unsaved titles by workspace and page URL. A move changes the destination. */
  readonly titles = new Map<string, PageTitleWrite>();
  private acknowledged = new Map<string, Title>();
  /** Pick the newer of a loaded title and one this tab saved. */
  titleFor(id: string, loaded: Title) {
    // Browser Back can reuse route data from before the last rename.
    const latest = this.acknowledged.get(id);
    return latest && latest.updated_at > loaded.updated_at ? latest : loaded;
  }
  private entries = new Map<string, WriteStatus>();
  private listeners = new Set<() => void>();
  private snapshot: WriteStatus[] = [];
  getSnapshot = () => this.snapshot;
  hasProblem = () => Boolean(saveProblem(this.snapshot, true));
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private publish() {
    this.snapshot = [...this.entries.values()];
    for (const listener of this.listeners) listener();
  }
  /** Add a write or update its status. */
  track(entry: WriteStatus) {
    const previous = this.entries.get(entry.id);
    if (
      previous?.busy === entry.busy &&
      previous.kept === entry.kept &&
      previous.status === entry.status &&
      previous.issue === entry.issue
    )
      return;
    this.entries.set(entry.id, entry);
    this.publish();
  }
  /** Close or reopen the dialog about a write. A new problem opens it again. */
  minimize(id: string, minimized: boolean) {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.entries.set(id, { ...entry, minimized });
    this.publish();
  }
  /** Forget a write whose editor closed. Unsaved changes stay listed. */
  release(id: string) {
    if (!this.entries.get(id)?.busy && this.entries.delete(id)) this.publish();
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

const Root = createContext<Map<string, EditorWrites> | null>(null);
const Owner = createContext<EditorWrites | null>(null);

function hasUnsavedWrites(
  owners: Map<string, EditorWrites>,
  { includeKept = true } = {},
) {
  return [...owners.values()].some((writes) =>
    writes
      .getSnapshot()
      .some((entry) => entry.busy && (includeKept || !entry.kept)),
  );
}

/** The next page unload drops kept edits too, such as when signing out. */
let leavingDropsKeptEdits = false;

/**
 * Make the browser ask before the next page load, even about edits kept on
 * this device. Use it before a navigation that removes them.
 */
export function askBeforeDroppingKeptEdits() {
  leavingDropsKeptEdits = true;
}

/** Holds the writes above all routes, so navigation does not interrupt them. */
export function EditorWritesProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [owners] = useState(() => new Map<string, EditorWrites>());
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      const includeKept = leavingDropsKeptEdits;
      // If the user stays, later reloads keep the edits again.
      leavingDropsKeptEdits = false;
      // Edits kept on this device come back after a reload.
      if (!hasUnsavedWrites(owners, { includeKept })) return;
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
  return <Root.Provider value={owners}>{children}</Root.Provider>;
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

/** Check whether this tab still has edits to save, on any page. */
export function useUnsavedWrites() {
  const owners = useContext(Root);
  return () => Boolean(owners && hasUnsavedWrites(owners));
}

export const useEditorWrites = () => useContext(Owner);

/** A view can fail independently of the document session that owns its edits. */
export function useDocumentReadError(issue: string | undefined) {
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
      status: "unavailable",
    });
    return () => writes.release(key);
  }, [id, issue, writes]);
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

/** The problem to show in the header, if any. */
export function useSaveProblem() {
  return saveProblem(useWriteStatuses(), useOnline());
}

const noProblem = () => false;
/** Like `useSaveProblem`, but does not render again for every save. */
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
