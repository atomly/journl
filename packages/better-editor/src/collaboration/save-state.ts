import {
  type EditsState,
  editsStateOf,
  onEditsState,
  type SaveError,
} from "./collaborative-document";
import type { EditStorage } from "./edit-storage";

export type SaveProblem = {
  /**
   * - `offline`: there is no connection. Edits are sent once it is back.
   * - `outdated`: this copy of the application is too old. Reload it.
   * - `missing`: the document was deleted, or belongs to someone else now.
   * - `refused`: the edits can never be saved.
   * - `stopped`: an editor failed, so nobody can type in it.
   */
  kind: Exclude<SaveError["kind"], "unreachable"> | "offline" | "stopped";
  /** Absent if it is the connection. */
  documentId?: string;
  /** Where that document is, or was last shown in this tab. */
  href?: string;
  /** Something that a person wrote is not on the server yet. */
  unsaved: boolean;
  /** Drop what isn't saved, and show what is. Absent if nothing waits. */
  discard?(): Promise<void>;
};

/** One answer for every document of this tab. */
export type SaveState = {
  state: "nothing yet" | "saving" | "saved";
  /**
   * The most urgent one. Saving is not a problem, so it hides none of these. A
   * page would switch back and forth with every save.
   */
  problem?: SaveProblem;
};

export const NOTHING_YET: SaveState = { state: "nothing yet" };

/** Put what the documents and the connection say into one answer. */
export function watchSaves(storage: EditStorage) {
  const listeners = new Set<() => void>();
  /** Where this tab showed each document, also after it closed. */
  const places = new Map<string, string>();
  /** One for each view of a document. */
  const shown = new Set<object>();
  /** What the last answer was made of. */
  let from: readonly unknown[] = [];
  let answer = NOTHING_YET;
  let views = {};

  function changed() {
    views = {};
    for (const listener of [...listeners]) listener();
  }

  function make(edits: EditsState, isOnline: boolean): SaveState {
    const { unsaved } = edits;
    const problem = findProblem(edits, isOnline);
    const href = problem?.documentId && places.get(problem.documentId);
    return {
      state: unsaved ? "saving" : shown.size ? "saved" : "nothing yet",
      ...(problem && {
        problem: { ...problem, ...(href && { href }), unsaved },
      }),
    };
  }

  return {
    read() {
      const edits = editsStateOf(storage);
      const isOnline = navigator.onLine;
      const next = [edits, isOnline, views];
      if (next.some((part, index) => part !== from[index])) {
        from = next;
        answer = make(edits, isOnline);
      }
      return answer;
    },
    /**
     * A document is on the screen.
     *
     * @returns Call it when it closes.
     */
    show(documentId: string, href: string) {
      places.set(documentId, href);
      const view = {};
      shown.add(view);
      changed();
      return () => {
        shown.delete(view);
        changed();
      };
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      const stopEdits = onEditsState(storage, listener);
      window.addEventListener("online", listener);
      window.addEventListener("offline", listener);
      return () => {
        listeners.delete(listener);
        stopEdits();
        window.removeEventListener("online", listener);
        window.removeEventListener("offline", listener);
      };
    },
  };
}

/** Most urgent first. Nothing else can be solved without a connection. */
function findProblem(
  { error, stopped }: EditsState,
  isOnline: boolean,
): Omit<SaveProblem, "unsaved"> | undefined {
  if (!isOnline) return { documentId: error?.documentId, kind: "offline" };
  if (error) {
    const { discard, documentId, kind } = error;
    if (kind === "unreachable") return { documentId, kind: "offline" };
    if (kind === "outdated") return { documentId, kind };
    return { discard, documentId, kind };
  }
  if (stopped) return { documentId: stopped, kind: "stopped" };
}
