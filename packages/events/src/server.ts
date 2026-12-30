import type { Envelope } from "./envelope";
import { type EventDefinition, type StreamMessage, validate } from "./event";
import { createHub } from "./hub";

export type { StreamMessage };

/** Carries messages between the processes of a server. */
export type Broker<Tx = unknown> = {
  /** Deliver the message only if the transaction commits. */
  publish(message: string, tx: Tx): Promise<void>;
  /**
   * Receive every message from now on.
   *
   * @param lost - Call it once when the connection ends.
   * @returns Resolves once messages arrive.
   */
  subscribe(
    receive: (message: string) => void,
    lost: () => void,
  ): Promise<void>;
};

/** Hosts such as Vercel end a request after 60 seconds. */
const LIFETIME_MS = 50_000;
/** Time for the browser to open the next stream before this one ends. */
const OVERLAP_MS = 5_000;
/** A browser that falls further behind reads its data again. */
const MAX_WAITING = 1_000;
const RECONNECT_MS = 1_000;

/**
 * Tell other processes and browsers what happened.
 *
 * Delivery is live: whoever is away misses it, and reads the current data when
 * it is back.
 *
 * @example
 * export const events = createEvents({ broker });
 * await events.publish(pageRenamed, { documentId }, { to: workspaceId, tx });
 */
export function createEvents<Tx>({ broker }: { broker: Broker<Tx> }) {
  const listen = createHub(broker);

  return {
    /**
     * Hear an event in this process, whichever process published it.
     *
     * @returns A function that stops listening.
     */
    on<Data>(
      event: EventDefinition<Data>,
      handler: (data: Data) => void | Promise<void>,
    ) {
      let stop = () => {};
      let timer: ReturnType<typeof setTimeout> | undefined;
      const report = (error: unknown) =>
        console.error(`A listener of "${event.name}" failed`, error);
      const start = () => {
        const listening = listen({
          heard({ data, name }) {
            if (name !== event.name) return;
            const result = validate(event, data);
            if (result.issues) return;
            void (async () => handler(result.value))().catch(report);
          },
          lost() {
            stop();
            timer = setTimeout(start, RECONNECT_MS);
          },
        });
        stop = listening.stop;
        // The hub calls `lost` too, which tries again.
        listening.ready.catch(() => {});
      };
      start();
      return () => {
        clearTimeout(timer);
        stop();
      };
    },

    /**
     * Say that something happened.
     *
     * @param options.to - Who may hear it, such as the ID of a workspace.
     * @param options.tx - The transaction of the change. Nobody hears of a
     *   change that is rolled back.
     * @throws If the data doesn't fit the event.
     */
    async publish<Data>(
      event: EventDefinition<Data>,
      data: NoInfer<Data>,
      { to, tx }: { to: string | readonly string[]; tx: Tx },
    ) {
      const { issues } = validate(event, data);
      if (issues)
        throw new TypeError(
          `Invalid data for "${event.name}": ${issues[0]?.message}`,
        );
      const envelope: Envelope = {
        data,
        id: crypto.randomUUID(),
        name: event.name,
        to: [to].flat(),
      };
      await broker.publish(JSON.stringify(envelope), tx);
    },

    /**
     * What one browser may hear, for `EventsProvider`.
     *
     * @param options.topics - What this person belongs to, such as workspaces.
     *   It is asked when the stream starts and again before anything is sent,
     *   so do not answer from a cache. The stream ends if there are none.
     * @param options.signal - Aborts when the browser is gone.
     */
    async *stream({
      signal,
      topics,
    }: {
      signal: AbortSignal;
      topics(): Promise<readonly string[]>;
    }): AsyncGenerator<StreamMessage, void> {
      let waiting: Envelope[] = [];
      let wake = () => {};
      let ended = false;
      const end = () => {
        ended = true;
        wake();
      };
      let known: ReadonlySet<string> | undefined;
      const isFor = (topics: ReadonlySet<string>, { to }: Envelope) =>
        to.some((topic) => topics.has(topic));
      const { ready, stop } = listen({
        heard(envelope) {
          if (known && !isFor(known, envelope)) return;
          waiting.push(envelope);
          if (waiting.length > MAX_WAITING) end();
          wake();
        },
        lost: end,
      });
      let isOld = false;
      const rotation = setTimeout(() => {
        isOld = true;
        wake();
      }, LIFETIME_MS);
      const last = setTimeout(end, LIFETIME_MS + OVERLAP_MS);
      signal.addEventListener("abort", end);
      if (signal.aborted) end();
      try {
        await ready;
        known = new Set(await topics());
        if (ended || !known.size) return;
        yield { type: "ready" };
        while (!ended) {
          if (isOld) {
            isOld = false;
            yield { type: "rotate" };
          }
          const envelopes = waiting;
          waiting = [];
          if (envelopes.length) {
            known = new Set(await topics());
            if (!known.size) return;
            for (const envelope of envelopes) {
              if (ended) return;
              if (!isFor(known, envelope)) continue;
              const { data, id, name } = envelope;
              yield { data, id, name, type: "event" };
            }
          }
          if (!ended && !isOld && !waiting.length)
            await new Promise<void>((resolve) => {
              wake = resolve;
            });
        }
      } finally {
        clearTimeout(rotation);
        clearTimeout(last);
        signal.removeEventListener("abort", end);
        stop();
      }
    },
  };
}
