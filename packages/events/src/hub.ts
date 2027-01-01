import { type Envelope, readEnvelope } from "./envelope";
import type { Broker } from "./server";

type Listener = {
  heard(envelope: Envelope): void;
  /** The connection was gone and is back. Events can have been missed. */
  missed?(): void;
};

/** Share one subscription of the broker among all listeners of this process. */
export function createHub({ subscribe }: Pick<Broker<never>, "subscribe">) {
  const listeners = new Set<Listener>();
  let connected: Promise<void> | undefined;

  const connect = () =>
    new Promise<void>((resolve, reject) => {
      let isFirst = true;
      subscribe({
        onConnect() {
          if (!isFirst)
            for (const listener of [...listeners]) listener.missed?.();
          isFirst = false;
          resolve();
        },
        onMessage(message) {
          const envelope = readEnvelope(message);
          if (envelope)
            for (const listener of [...listeners]) listener.heard(envelope);
        },
      }).catch(reject);
    });

  /** `ready` resolves once events arrive. */
  return function listen(listener: Listener) {
    listeners.add(listener);
    connected ??= connect();
    return {
      ready: connected,
      stop: () => void listeners.delete(listener),
    };
  };
}
