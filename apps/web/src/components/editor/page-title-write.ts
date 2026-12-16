export type Title = { title: string; updated_at: string };
type State = "saved" | "saving" | "failed" | "conflict";

/**
 * Saves one page title as the user types.
 *
 * A title is a short text with one value, so it is not merged like the writing
 * below it. Each save names the version it replaces. If someone else renamed the
 * page in the meantime, the save stops and the user chooses.
 *
 * - `saved`: nothing is waiting. Renames from elsewhere are shown.
 * - `saving`: an edit is waiting or being sent.
 * - `failed`: the save did not go through. `retry` sends it again.
 * - `conflict`: someone else renamed the page. `loadSavedTitle` takes theirs.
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
    if (this.snapshot.state === "conflict") {
      this.publish("conflict", title);
      return;
    }
    this.publish("saving", title);
    this.saveTimeoutId = setTimeout(() => void this.flush(), delay);
  }

  /**
   * Show a title that was saved elsewhere, such as in another tab.
   *
   * It is ignored while a local edit is waiting. That edit is then refused by
   * the server, which lets the user choose between both titles.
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
    } catch {
      this.publish("failed");
    } finally {
      this.running = false;
    }
  }

  /** @returns The saved title, or undefined if the save stopped. */
  private async commit(title: string) {
    let expected = this.saved;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.send(title, expected);
      } catch (error) {
        if ((error as { data?: { code?: string } })?.data?.code !== "CONFLICT")
          throw error;
        // The page version advances for body edits too. A matching title
        // acknowledges a lost response. Never overwrite a competing rename.
        const current = await this.read();
        if (current.title === title) return current;
        if (current.title !== expected.title) {
          this.publish("conflict");
          return;
        }
        expected = current;
      }
    }
    this.publish("failed");
  }

  /** Send a title again after `failed`. */
  retry() {
    if (this.snapshot.state !== "failed") return;
    this.publish("saving");
    return this.flush();
  }

  /** Resolve a `conflict` by dropping the local title. */
  async loadSavedTitle() {
    const before = this.snapshot;
    if (before.state !== "conflict" || this.running) return;
    this.running = true;
    try {
      const current = await this.read();
      if (this.snapshot !== before) return;
      this.saved = current;
      this.sent = undefined;
      this.publish("saved", current.title);
    } catch {
      this.publish("conflict");
    } finally {
      this.running = false;
    }
  }
}
