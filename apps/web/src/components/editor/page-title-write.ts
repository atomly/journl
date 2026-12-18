import { mergeText } from "@acme/better-editor/collaboration/merge-text";
import { errorCode } from "~/trpc/error-code";

export type Title = { title: string; updated_at: string };
type State = "saved" | "saving" | "failed" | "paused";

/**
 * Saves one page title as the user types.
 *
 * Each save names the version it replaces. If someone else renamed the page in
 * the meantime, both renames are merged letter by letter, like the writing
 * below the title, and the merged title is saved without asking.
 *
 * - `saved`: nothing is waiting. Renames from elsewhere are shown.
 * - `saving`: an edit is waiting or being sent.
 * - `failed`: the save did not go through. `retry` sends it again.
 * - `paused`: the user has to sign in again first. Then `retry` sends it.
 */
export class PageTitleWrite {
  private listeners = new Set<() => void>();
  private saveTimeoutId?: ReturnType<typeof setTimeout>;
  private running = false;
  private snapshot: { title: string; state: State };
  /** Title that the server may have received without us knowing. */
  private sent?: string;

  /**
   * @param saved - Title the page loaded with.
   * @param send - Save a title that replaces `expected`. Fails with CONFLICT if
   *   the page changed since.
   * @param read - Read the saved title.
   * @param changed - Called after every change, for save status and caches.
   */
  constructor(
    private saved: Title,
    private send: (title: string, expected: Title) => Promise<Title>,
    private read: () => Promise<Title>,
    private changed: (write: PageTitleWrite) => void,
  ) {
    this.snapshot = { state: "saved", title: saved.title };
  }

  /** The last title known to be saved. */
  get acknowledged() {
    return this.saved;
  }
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private publish(state: State, title = this.snapshot.title) {
    this.snapshot = { state, title };
    this.changed(this);
    for (const listener of this.listeners) listener();
  }

  /** Show a typed title now and save it after `delay` milliseconds without typing. */
  update(title: string, delay: number) {
    clearTimeout(this.saveTimeoutId);
    this.publish("saving", title);
    this.saveTimeoutId = setTimeout(() => void this.flush(), delay);
  }

  /**
   * Show a title that was saved elsewhere, such as in another tab.
   *
   * It is ignored while a local edit is waiting. The server refuses that edit,
   * and the two titles are then merged.
   */
  receive(title: Title) {
    if (this.snapshot.state !== "saved" || this.running) return;
    // Opening a page or reconnecting repeats the current title.
    if (title.updated_at <= this.saved.updated_at) return;
    this.saved = title;
    if (title.title !== this.snapshot.title) this.publish("saved", title.title);
  }

  /** Save a waiting title without further delay. */
  async flush() {
    if (this.running || this.snapshot.state !== "saving") return;
    clearTimeout(this.saveTimeoutId);
    this.running = true;
    try {
      // A retry must finish the same guarded write before a later edit, even a revert.
      while (
        this.sent !== undefined ||
        this.snapshot.title !== this.saved.title
      ) {
        this.sent ??= this.snapshot.title;
        const result = await this.commit(this.sent);
        if (!result) return;
        this.saved = result;
        this.sent = undefined;
      }
      this.publish("saved");
    } catch (error) {
      this.publish(errorCode(error) === "UNAUTHORIZED" ? "paused" : "failed");
    } finally {
      this.running = false;
    }
  }

  /** @returns The saved title, or undefined if the save failed. */
  private async commit(typed: string) {
    let title = typed;
    let expected = this.saved;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.send(title, expected);
      } catch (error) {
        if (errorCode(error) !== "CONFLICT") throw error;
        // The page version advances for body edits too. A matching title
        // acknowledges a lost response.
        const current = await this.read();
        if (current.title === title) return current;
        if (current.title !== expected.title) {
          // Someone else renamed the page. Keep both renames, including
          // anything typed since this save started.
          title = mergeText(expected.title, current.title, this.snapshot.title);
          this.sent = title;
          if (title !== this.snapshot.title) this.publish("saving", title);
          if (title === current.title) return current;
        }
        expected = current;
      }
    }
    this.publish("failed");
  }

  /** Send a title again after `failed` or `paused`. */
  retry() {
    const { state } = this.snapshot;
    if (state !== "failed" && state !== "paused") return;
    this.publish("saving");
    return this.flush();
  }
}
