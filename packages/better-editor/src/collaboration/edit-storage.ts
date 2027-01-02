import type { DocumentSnapshot } from "./document-transport";

/** Everything one open document still has to send, oldest first. */
export type UnsentEdits = {
  /** Belongs to one open document, so two tabs never overwrite each other. */
  id: string;
  documentId: string;
  edits: readonly {
    write: {
      update: string;
      /** The part of `update` that the edits before it made. */
      resumes?: string;
    };
    /** The saved copy that the edit was typed on. Merging it later needs this. */
    snapshot: DocumentSnapshot;
  }[];
};

/**
 * Keeps unsent edits on the device.
 *
 * Always use the same object for the same place. Documents that share it also
 * share their edits and their save state.
 */
export type EditStorage = {
  /**
   * Take over what closed tabs left, oldest first. Each one goes to one tab
   * only, and stays stored until it is removed. Edits of a tab that is still
   * open stay with that tab.
   */
  take(): Promise<UnsentEdits[]>;
  /**
   * Hear when another tab is gone, so that `take` can be asked again. A tab can
   * take a moment to close, while the next one is open already.
   *
   * @returns A function that stops listening.
   */
  onTabClosed(listener: () => void): () => void;
  /** Replaces the one with the same ID. Stores all of it or nothing. */
  put(edits: UnsentEdits): Promise<void>;
  remove(id: string): Promise<void>;
  /** How many documents have unsent edits, in any tab. */
  count(): Promise<number>;
  /**
   * Delete everything, and tell every tab. The storage can be used again
   * afterwards.
   */
  clear(): Promise<void>;
  /** @returns A function that stops listening. */
  onClear(listener: () => void): () => void;
};
