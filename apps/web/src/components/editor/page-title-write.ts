export type Title = { title: string; updated_at: string };
type State = "saved" | "saving" | "failed" | "conflict";

/** A title is a single guarded field, independent of the collaborative body. */
export class PageTitleWrite {
  private listeners = new Set<() => void>();
  private timer?: ReturnType<typeof setTimeout>;
  private running = false;
  private snapshot: { title: string; state: State };
  private sent?: string;

  constructor(
    private saved: Title,
    private send: (title: string, expected: Title) => Promise<Title>,
    private read: () => Promise<Title>,
    private changed: (write: PageTitleWrite) => void,
  ) {
    this.snapshot = { state: "saved", title: saved.title };
  }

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

  update(title: string, delay: number) {
    clearTimeout(this.timer);
    if (this.snapshot.state === "conflict") {
      this.publish("conflict", title);
      return;
    }
    this.publish("saving", title);
    this.timer = setTimeout(() => void this.flush(), delay);
  }

  async flush() {
    if (this.running || this.snapshot.state !== "saving") return;
    clearTimeout(this.timer);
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

  retry() {
    if (this.snapshot.state !== "failed") return;
    this.publish("saving");
    return this.flush();
  }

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
