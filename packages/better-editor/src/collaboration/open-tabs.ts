import { createEditorId } from "../engine/id";

const LOCK = "better-editor-tab:";
const CHANNEL = "better-editor-tabs";
/** How long other tabs have to answer when the browser has no Web Locks. */
const ANSWER_MS = 200;

type Message =
  | { type: "who-is-open" }
  | { type: "open"; tab: string }
  | { type: "cleared"; account: string };

function isMessage(value: unknown): value is Message {
  return typeof value === "object" && value !== null && "type" in value;
}

/** This tab, and what it knows about the others on the device. */
export type Tab = ReturnType<typeof openTab>;

/**
 * Let other tabs see that this one is open, until it closes or crashes.
 *
 * It holds a Web Lock, which the browser releases by itself. Pages on plain
 * HTTP have no Web Locks. There, tabs ask each other.
 */
export function openTab(locks = globalThis.navigator?.locks) {
  const id = createEditorId();
  const channel = new BroadcastChannel(CHANNEL);
  const send = (message: Message) => channel.postMessage(message);
  const answers = new Set<(tab: string) => void>();
  const clearListeners = new Set<(account: string) => void>();
  channel.addEventListener("message", ({ data }) => {
    if (!isMessage(data)) return;
    if (data.type === "who-is-open") send({ tab: id, type: "open" });
    else if (data.type === "open") for (const add of answers) add(data.tab);
    else for (const listener of clearListeners) listener(data.account);
  });

  let release = () => {};
  const isLocked = new Promise<boolean>((resolve) => {
    if (!locks) return resolve(false);
    locks
      .request(`${LOCK}${id}`, () => {
        resolve(true);
        return new Promise<void>((done) => {
          release = done;
        });
      })
      .catch(() => resolve(false));
  });

  return {
    /** Tell every other tab that the edits of an account are deleted. */
    announceCleared: (account: string) => send({ account, type: "cleared" }),
    close() {
      release();
      channel.close();
    },
    id,
    onCleared(listener: (account: string) => void) {
      clearListeners.add(listener);
    },
    /** Resolves once other tabs can see this one. */
    opened: isLocked.then(() => {}),
    /** The IDs of the other open tabs. */
    async others(): Promise<ReadonlySet<string>> {
      const open = new Set<string>();
      if (locks && (await isLocked)) {
        const { held = [] } = await locks.query();
        for (const { name } of held)
          if (name?.startsWith(LOCK)) open.add(name.slice(LOCK.length));
      } else {
        const add = (tab: string) => open.add(tab);
        answers.add(add);
        send({ type: "who-is-open" });
        await new Promise((resolve) => setTimeout(resolve, ANSWER_MS));
        answers.delete(add);
      }
      open.delete(id);
      return open;
    },
  };
}
