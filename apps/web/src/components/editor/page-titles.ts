import { mergeText } from "@acme/better-editor/collaboration/merge-text";
import { createEditorId } from "@acme/better-editor/engine/id";
import { recheckSession } from "~/auth/recheck-session";
import { titleProtocol } from "~/documents/title-protocol";
import type { Rename } from "~/model/page";
import type { RouterOutputs } from "~/trpc";
import { createApiClient } from "~/trpc/react";
import { errorCode } from "./error-code";
import {
  type KeptTitle,
  keptTitles,
  type SentRename,
  type TitleStorage,
} from "./kept-titles";

/** A saved title. `updated_at` is later each time the title changes. */
export type Title = { title: string; updated_at: string };
type Answer = RouterOutputs["pages"]["updateTitle"];
type PageOf = { document_id: string; id: string; workspace_id: string };

/**
 * - `saved`: nothing is waiting. Renames from elsewhere are shown.
 * - `saving`: a title is waiting or being sent.
 * - `failed`: it did not go through. `retry` sends it again.
 * - `outdated`: this tab is too old to save it. After a reload it is sent.
 */
type State = "saved" | "saving" | "failed" | "outdated";

type Owner = {
  changed(title: PageTitle, saved: boolean): void;
  send(rename: Rename): Promise<Answer>;
  storage: TitleStorage;
};

/**
 * The title of one page, saved as the person types.
 *
 * Each change says which title it replaces. If somebody else renamed the page
 * meanwhile, the server changes nothing, and both titles are merged letter by
 * letter, like the writing below. The merged title is a change of its own.
 *
 * What was sent stays apart from what is typed after it. If the answer gets
 * lost, exactly the same change is sent again, and the server knows its ID.
 */
export class PageTitle {
  private listeners = new Set<() => void>();
  private timer?: ReturnType<typeof setTimeout>;
  private running = false;
  private rename?: SentRename;
  private refused = false;
  private snapshot: { title: string; state: State };
  private keptAs = createEditorId();
  /** Titles that closed tabs left. They are sent after the one here. */
  private left: KeptTitle[] = [];
  /** The latest title from elsewhere that could not be shown yet. */
  private heard?: Title;
  /** The server can recognize a repeated rename of this page. */
  private keepsIds = false;
  /** Only this tab has the title that waits. */
  onlyHere = false;

  constructor(
    readonly documentId: string,
    /** Where the page is. */
    public address: string,
    private saved: Title,
    private account: string,
    private owner: Owner,
  ) {
    this.snapshot = { state: "saved", title: saved.title };
  }

  /** The last title that the server is known to have. */
  get acknowledged() {
    return this.saved;
  }
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  private publish(state: State, title = this.snapshot.title) {
    this.snapshot = { state, title };
    this.owner.changed(this, false);
    for (const listener of [...this.listeners]) listener();
  }

  /** The page's note was opened, so the server keeps the IDs of its changes. */
  opened() {
    this.keepsIds = true;
  }

  /** Show a typed title now, and save it after `delay` ms without typing. */
  update(title: string, delay: number) {
    clearTimeout(this.timer);
    this.refused = false;
    if (!this.rename?.sent)
      this.rename = this.renameTo(title, this.rename?.replaces);
    this.keep(title);
    this.publish("saving", title);
    this.timer = setTimeout(() => void this.flush(), delay);
  }

  /**
   * Change a title that the person saw a while ago, and save it now. Words that
   * others added since stay.
   */
  change(from: string, title: string) {
    this.update(rebase(title, { from, to: this.snapshot.title }), 0);
    return this.flush();
  }

  /** @returns Undefined if the title is already the saved one. */
  private renameTo(title: string, replaces = this.saved.title) {
    if (title === replaces) return;
    return {
      id: createEditorId(),
      keepsIds: false,
      replaces,
      sent: false,
      title,
    } satisfies SentRename;
  }

  /** Put what waits on the device, or remove it if nothing does. */
  private keep(typed = this.snapshot.title) {
    const { account, address, documentId, refused, rename } = this;
    if (!rename) {
      this.owner.storage.remove(this.keptAs);
      this.onlyHere = false;
      return;
    }
    this.onlyHere = !this.owner.storage.put({
      account,
      address,
      documentId,
      id: this.keptAs,
      refused,
      rename,
      typed,
    });
  }

  /**
   * Show a title that was saved elsewhere, such as in another tab.
   *
   * While a title waits here, that one stays on the screen. The server merges
   * the two, or it answers with a title from before this one. So this one is
   * looked at again when nothing waits any more.
   */
  receive(title: Title) {
    if (this.snapshot.state !== "saved" || this.running) {
      this.heard = title;
      return;
    }
    // Opening a page or reconnecting repeats the current title.
    if (title.updated_at <= this.saved.updated_at) return;
    const isNew = title.title !== this.saved.title;
    this.saved = title;
    if (!isNew) return;
    this.publish("saved", title.title);
    this.owner.changed(this, true);
  }

  /** Take over a later title that the page loaded with, before it is shown. */
  loaded(title: Title) {
    if (this.snapshot.state !== "saved") return;
    if (title.updated_at <= this.saved.updated_at) return;
    this.saved = title;
    this.snapshot = { state: "saved", title: title.title };
  }

  /** Go on with a title that a closed tab left on this device. */
  resume(title: KeptTitle) {
    this.left.push(title);
    if (this.snapshot.state === "saved") this.takeNext();
    void this.flush();
  }

  private takeNext() {
    const next = this.left.shift();
    if (!next) return false;
    this.keptAs = next.id;
    this.refused = next.refused;
    this.rename = next.rename;
    this.publish(next.refused ? "failed" : "saving", next.typed);
    return true;
  }

  /** Save a waiting title without further delay. */
  async flush() {
    if (this.running || this.snapshot.state !== "saving") return;
    clearTimeout(this.timer);
    this.running = true;
    try {
      while (this.snapshot.state === "saving") {
        if (this.rename) await this.sendRename(this.rename);
        else if (!this.takeNext()) this.publish("saved", this.saved.title);
      }
    } catch (error) {
      this.failed(error);
    } finally {
      this.running = false;
      this.receiveHeard();
    }
  }

  private receiveHeard() {
    const { heard } = this;
    this.heard = undefined;
    if (heard) this.receive(heard);
  }

  private async sendRename(rename: SentRename) {
    const isRepeated = rename.sent;
    if (!isRepeated) {
      this.rename = { ...rename, keepsIds: this.keepsIds, sent: true };
      this.keep();
    }
    const { id, replaces, title } = rename;
    const answer = await this.owner.send({
      documentId: this.documentId,
      id,
      replaces,
      title,
    });
    // Signing out meanwhile dropped it.
    if (this.rename?.id !== id) return;
    this.keepsIds = answer.keepsIds;
    const isNew = answer.title !== this.saved.title;
    this.saved = { title: answer.title, updated_at: answer.updated_at };
    // Without IDs nobody knows if the first one arrived. Merging a title that
    // has the change already would add it twice.
    const isUnsure = !answer.saved && isRepeated && !rename.keepsIds;
    const typed = isUnsure
      ? this.snapshot.title
      : rebase(this.snapshot.title, {
          from: answer.saved ? title : replaces,
          to: answer.title,
        });
    this.rename = this.renameTo(typed);
    this.refused = isUnsure && this.rename !== undefined;
    this.keep(typed);
    this.publish(this.refused ? "failed" : "saving", typed);
    if (isNew) this.owner.changed(this, true);
  }

  private failed(error: unknown) {
    const code = errorCode(error);
    if (code === "NOT_FOUND") return this.drop();
    // It was not saved, so the person can still change it, for example because
    // it is too long.
    if (code === "BAD_REQUEST" && this.rename) {
      this.rename = this.renameTo(this.snapshot.title, this.rename.replaces);
      this.keep();
    }
    this.publish(code === "PRECONDITION_FAILED" ? "outdated" : "failed");
  }

  /** Send a title again after `failed`. The person asked for it. */
  retry() {
    if (this.snapshot.state !== "failed") return;
    this.refused = false;
    this.keep();
    this.publish("saving");
    return this.flush();
  }

  /** Try again without being asked, unless the server refused the title. */
  resend() {
    if (!this.refused) return this.retry();
  }

  /** Give up what waits, and show the saved title. */
  drop() {
    clearTimeout(this.timer);
    this.rename = undefined;
    this.refused = false;
    this.keep();
    this.publish("saved", this.saved.title);
    if (this.takeNext()) void this.flush();
    this.receiveHeard();
  }

  /** The person signed out. Also forget what closed tabs left. */
  forget() {
    this.left = [];
    this.drop();
  }
}

/** Make a title that was typed on `from` a change of `to`. */
function rebase(typed: string, { from, to }: { from: string; to: string }) {
  if (typed === from) return to;
  return to === from ? typed : mergeText(from, to, typed);
}

/** The titles of all pages that one account sees in this tab. */
export class PageTitles {
  private titles = new Map<string, PageTitle>();
  private listeners = new Set<() => void>();
  private savedListeners = new Set<() => void>();
  private unsaved: PageTitle[] = [];
  private owner: Owner;

  constructor(
    private account: string,
    send: Owner["send"],
    readonly storage: TitleStorage,
  ) {
    this.owner = {
      changed: (_, saved) => {
        if (saved) for (const tell of [...this.savedListeners]) tell();
        else {
          this.unsaved = [...this.titles.values()].filter(
            (title) => title.getSnapshot().state !== "saved",
          );
          for (const tell of [...this.listeners]) tell();
        }
      },
      send,
      storage,
    };
  }

  /** The title of a page, from what the page loaded with or from later news. */
  of(page: PageOf & Title) {
    const { document_id, id, title, updated_at, workspace_id } = page;
    const address = `/w/${workspace_id}/pages/${id}`;
    const existing = this.titles.get(document_id);
    if (existing) {
      // The page can have moved.
      existing.address = address;
      existing.loaded({ title, updated_at });
      return existing;
    }
    return this.add(document_id, address, { title, updated_at });
  }

  private add(documentId: string, address: string, saved: Title) {
    const title = new PageTitle(
      documentId,
      address,
      saved,
      this.account,
      this.owner,
    );
    this.titles.set(documentId, title);
    return title;
  }

  /** The saved title of a page: the loaded one, or a later one. */
  savedTitle(page: { document_id: string } & Title): Title {
    const known = this.titles.get(page.document_id)?.acknowledged;
    return known && known.updated_at > page.updated_at ? known : page;
  }

  /** The title of a page that did not go through, if any. */
  failedTitle(documentId: string) {
    const title = this.titles.get(documentId)?.getSnapshot();
    return title?.state === "failed" ? title.title : undefined;
  }

  /** The titles that are not saved yet. */
  getUnsaved = () => this.unsaved;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  /**
   * Hear when a page has another name, from here or from elsewhere.
   *
   * @returns A function that stops listening.
   */
  onSaved(listener: () => void) {
    this.savedListeners.add(listener);
    return () => void this.savedListeners.delete(listener);
  }

  /** Whether closing this tab now would lose a title. */
  hasOnlyHere = () => this.unsaved.some(({ onlyHere }) => onlyHere);

  /**
   * Send what closed tabs left, and send again when the connection is back.
   *
   * @returns A function that stops it.
   */
  start() {
    const online = () => {
      for (const title of this.unsaved) void title.resend();
    };
    const stopListening = this.storage.onClear(() => {
      for (const title of this.unsaved) title.forget();
    });
    // The text of a note asks for itself, see `createDocumentClient`.
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (this.hasOnlyHere()) event.preventDefault();
    };
    window.addEventListener("online", online);
    window.addEventListener("beforeunload", beforeUnload);
    void this.storage.take().then((left) => {
      for (const kept of left) {
        const { address, documentId, rename } = kept;
        const title =
          this.titles.get(documentId) ??
          this.add(documentId, address, {
            title: rename.replaces,
            updated_at: "",
          });
        title.resume(kept);
      }
    });
    return () => {
      stopListening();
      window.removeEventListener("online", online);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }
}

const byAccount = new Map<string, PageTitles>();

/**
 * Titles are still sent after their page closed, and while another layout is
 * open. So this belongs to the tab, not to a component.
 */
export function pageTitles(account: string): PageTitles {
  // A server renders for many people. It must not remember any of them.
  if (typeof window === "undefined") return createPageTitles(account);
  let titles = byAccount.get(account);
  if (!titles) {
    titles = createPageTitles(account);
    byAccount.set(account, titles);
  }
  return titles;
}

function createPageTitles(account: string) {
  const api = createApiClient({ onUnauthorized: recheckSession });
  return new PageTitles(
    account,
    (rename) =>
      api.pages.updateTitle.mutate({
        ...rename,
        account,
        protocol: titleProtocol,
      }),
    keptTitles(account),
  );
}
