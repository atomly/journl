import { openTab, type Tab } from "@acme/better-editor/collaboration/open-tabs";
import { z } from "zod/v4";

const PREFIX = "better-editor-title:";
const LOCK = "better-editor-titles";

const zRename = z.object({
  id: z.uuid(),
  /** The page kept IDs when this was sent. So a repeated one does no harm. */
  keepsIds: z.boolean(),
  replaces: z.string(),
  /** It may have arrived. It must not change any more. */
  sent: z.boolean(),
  title: z.string(),
});

const zKeptTitle = z.object({
  account: z.string(),
  /** Where its page was. */
  address: z.string(),
  documentId: z.uuid(),
  /** Belongs to one page in one tab, so two tabs never overwrite each other. */
  id: z.uuid(),
  /** The server refused it. Only the person can decide to send it again. */
  refused: z.boolean(),
  rename: zRename,
  /** The title on the screen. It can have more than `rename`. */
  typed: z.string(),
});

/** One change of a page's title, on its way to the server. */
export type SentRename = z.infer<typeof zRename>;
/** A title that is not saved yet. */
export type KeptTitle = z.infer<typeof zKeptTitle>;

const zRow = zKeptTitle.extend({
  /** The tab that sends it. */
  tab: z.string(),
});

/** Keeps the unsaved titles of one account on this device. */
export type TitleStorage = {
  /** @returns False if the device can't keep it. */
  put(title: KeptTitle): boolean;
  remove(id: string): void;
  /** Take over what closed tabs left. Each one goes to one tab only. */
  take(): Promise<KeptTitle[]>;
  /**
   * Hear when another tab is gone, so that `take` can be asked again.
   *
   * @returns A function that stops listening.
   */
  onTabClosed(listener: () => void): () => void;
  /** How many are on this device, from any tab. */
  count(): number;
  /** Delete everything, and tell every tab. */
  clear(): void;
  /** @returns A function that stops listening. */
  onClear(listener: () => void): () => void;
};

let thisTab: Tab | undefined;

/**
 * Keep titles in `localStorage`. It answers at once, so a tab that closes knows
 * if its title is safe. Reading or writing it throws if the browser blocks it.
 *
 * @param options.tab - Another tab, for tests.
 */
export function keptTitles(
  account: string,
  { tab }: { tab?: Tab } = {},
): TitleStorage {
  function current() {
    if (tab) return tab;
    thisTab ??= openTab();
    return thisTab;
  }
  const keyOf = (id: string) => `${PREFIX}${id}`;
  function rows() {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(PREFIX))
      .flatMap((key) => {
        const row = zRow.safeParse(parse(localStorage.getItem(key)));
        return row.data?.account === account ? [row.data] : [];
      });
  }
  const listeners = new Set<() => void>();
  let follows = false;
  return {
    clear() {
      for (const listener of [...listeners]) listener();
      attempt(() => {
        for (const { id } of rows()) localStorage.removeItem(keyOf(id));
      });
      current().announceCleared(account);
    },
    count: () => attempt(() => rows().length) ?? 0,
    onClear(listener) {
      if (!follows)
        current().onCleared((cleared) => {
          if (cleared === account)
            for (const listener of [...listeners]) listener();
        });
      follows = true;
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    onTabClosed: (listener) => current().onClosed(listener),
    put(title) {
      const row = { ...title, tab: current().id } satisfies z.infer<
        typeof zRow
      >;
      return (
        attempt(() => {
          localStorage.setItem(keyOf(title.id), JSON.stringify(row));
          return true;
        }) ?? false
      );
    },
    remove(id) {
      attempt(() => localStorage.removeItem(keyOf(id)));
    },
    async take() {
      const { id: tabId, opened, others } = current();
      // Others must see this tab before it takes anything over.
      await opened;
      const found = attempt(rows)?.filter(({ tab }) => tab !== tabId);
      if (!found?.length) return [];
      return exclusive(async () => {
        // Look for open tabs after reading. A tab that took a row over before
        // that was already open.
        const left = attempt(rows) ?? [];
        const open = await others();
        return left
          .filter(({ id, tab }) => {
            if (tab === tabId || open.has(tab)) return false;
            // Another tab can have signed out while this one waited.
            return attempt(() => localStorage.getItem(keyOf(id))) != null;
          })
          .map((row) => {
            attempt(() =>
              localStorage.setItem(
                keyOf(row.id),
                JSON.stringify({ ...row, tab: tabId }),
              ),
            );
            const { tab: _, ...title } = row;
            return title;
          });
      });
    },
  };
}

/** Plain HTTP has no Web Locks. */
function exclusive<Result>(run: () => Promise<Result>): Promise<Result> {
  const { locks } = navigator;
  return locks ? locks.request(LOCK, run) : run();
}

function attempt<Result>(run: () => Result) {
  try {
    return run();
  } catch {
    return undefined;
  }
}

const parse = (text: string | null): unknown =>
  attempt(() => JSON.parse(text ?? "null"));
