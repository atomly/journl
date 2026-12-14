"use client";

import type { SessionStatus } from "@acme/better-editor/collaboration/session";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import type { PageTitleWrite, Title } from "./page-title-write";

type WriteStatus = {
  id: string;
  href: string;
  busy: boolean;
  status: SessionStatus | "failed";
};

export function failedWrite(writes: WriteStatus[]) {
  return (
    writes.find((entry) => entry.status === "failed") ??
    writes.find(
      (entry) =>
        entry.busy && ["offline", "conflict", "reload"].includes(entry.status),
    )
  );
}

/** Only in-flight writes need to outlive the editor that started them. */
export class EditorWrites {
  readonly titles = new Map<string, PageTitleWrite>();
  private acknowledged = new Map<string, Title>();
  titleFor(id: string, loaded: Title) {
    // Browser Back can reuse route data from before the last rename.
    const latest = this.acknowledged.get(id);
    return latest && latest.updated_at > loaded.updated_at ? latest : loaded;
  }
  private entries = new Map<string, WriteStatus>();
  private listeners = new Set<() => void>();
  private snapshot: WriteStatus[] = [];
  constructor(readonly owner: string) {}
  getSnapshot = () => this.snapshot;
  hasFailedWrite = () => Boolean(failedWrite(this.snapshot));
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private publish() {
    this.snapshot = [...this.entries.values()];
    for (const listener of this.listeners) listener();
  }
  track(entry: WriteStatus) {
    const previous = this.entries.get(entry.id);
    if (previous?.busy === entry.busy && previous.status === entry.status)
      return;
    this.entries.set(entry.id, entry);
    this.publish();
  }
  release(id: string) {
    if (!this.entries.get(id)?.busy && this.entries.delete(id)) this.publish();
  }
  trackTitle(pageId: string, write: PageTitleWrite) {
    const id = `title:${pageId}`;
    const { state } = write.getSnapshot();
    if (state === "saved") {
      this.acknowledged.set(pageId, write.acknowledged);
      this.titles.delete(pageId);
      if (this.entries.delete(id)) this.publish();
      return;
    }
    this.titles.set(pageId, write);
    this.track({
      busy: true,
      href: `/pages/${pageId}`,
      id,
      status: state === "saving" ? "ready" : "failed",
    });
  }
}

const Root = createContext<Map<string, EditorWrites> | null>(null);
const Owner = createContext<EditorWrites | null>(null);

export function EditorWritesProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [owners] = useState(() => new Map<string, EditorWrites>());
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      for (const writes of owners.values()) {
        if (writes.getSnapshot().some((entry) => entry.busy)) {
          event.preventDefault();
          event.returnValue = "";
          return;
        }
      }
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

export const useEditorWrites = () => useContext(Owner);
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

const noFailure = () => false;
export function useHasFailedWrite() {
  const writes = useEditorWrites();
  return useSyncExternalStore(
    writes?.subscribe ?? subscribeEmpty,
    writes?.hasFailedWrite ?? noFailure,
    noFailure,
  );
}
