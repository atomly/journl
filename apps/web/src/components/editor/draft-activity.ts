import type { DocumentDraft } from "./document-draft";

export type TrackedDraft = {
  key: string;
  label: string;
  href: string;
  draft: Pick<
    DocumentDraft<{ document_id: string; updated_at: string }>,
    "getSnapshot" | "subscribe" | "retry" | "loadSaved" | "discardRecoveryCopy"
  >;
};

export type SharedDraftStatus = {
  busy: boolean;
  href: string;
  id: string;
  status: "connecting" | "ready" | "offline" | "conflict" | "reload";
  title: string;
};

/** One subscription per edited document, independent of editor/route mounts. */
export class DraftActivity {
  private entries = new Map<string, TrackedDraft>();
  private shared = new Map<string, SharedDraftStatus>();
  private sharedSnapshot: SharedDraftStatus[] = [];
  private subscriptions = new Map<string, () => void>();
  private listeners = new Set<() => void>();
  private snapshot: TrackedDraft[] = [];

  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private publish = () => {
    this.snapshot = [...this.entries.values()];
    for (const listener of this.listeners) listener();
  };
  getSharedSnapshot = () => this.sharedSnapshot;
  trackShared = (entry: SharedDraftStatus) => {
    this.shared.set(entry.id, entry);
    this.sharedSnapshot = [...this.shared.values()];
    this.publish();
  };
  releaseShared = (id: string) => {
    const entry = this.shared.get(id);
    if (!entry || entry.busy || entry.status === "conflict") return;
    this.shared.delete(id);
    this.sharedSnapshot = [...this.shared.values()];
    this.publish();
  };
  register = (entry: TrackedDraft) => {
    if (this.entries.get(entry.key)?.draft === entry.draft) return;
    this.subscriptions.get(entry.key)?.();
    this.entries.set(entry.key, entry);
    this.subscriptions.set(entry.key, entry.draft.subscribe(this.publish));
    this.publish();
  };
}
