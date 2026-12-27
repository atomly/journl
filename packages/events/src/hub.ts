import { type Envelope, readEnvelope } from "./envelope";
import type { Broker } from "./server";

type Listener = {
  heard(envelope: Envelope): void;
  /** The connection ended. Events may have been missed after that. */
  lost(): void;
};

/** Share one subscription of the broker among all listeners of this process. */
export function createHub({ subscribe }: Pick<Broker<never>, "subscribe">) {
  const listeners = new Set<Listener>();
  let connection: Promise<void> | undefined;

  function connect() {
    if (connection) return connection;
    const end = () => {
      if (connection !== current) return;
      connection = undefined;
      for (const listener of [...listeners]) listener.lost();
    };
    const current = subscribe((message) => {
      const envelope = readEnvelope(message);
      if (envelope)
        for (const listener of [...listeners]) listener.heard(envelope);
    }, end);
    // A failed attempt must not be used by the next listener.
    current.catch(end);
    connection = current;
    return current;
  }

  /** `ready` resolves once events arrive. */
  return function listen(listener: Listener) {
    listeners.add(listener);
    return {
      ready: connect(),
      stop: () => void listeners.delete(listener),
    };
  };
}
