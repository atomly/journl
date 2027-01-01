import type { Broker } from "./server";

/** Carries messages inside one process, and can lose its connection. */
export function memoryBroker() {
  const listeners = new Set<Parameters<Broker["subscribe"]>[0]>();
  let isConnected = true;
  const broker: Broker<{ commit?: (deliver: () => void) => void }> = {
    async publish(message, tx) {
      const deliver = () => {
        if (!isConnected) return;
        for (const { onMessage } of listeners) onMessage(message);
      };
      if (tx.commit) tx.commit(deliver);
      else deliver();
    },
    async subscribe(listener) {
      listeners.add(listener);
      if (isConnected) listener.onConnect();
    },
  };
  return {
    broker,
    /** The connection is back. */
    connect() {
      isConnected = true;
      for (const { onConnect } of listeners) onConnect();
    },
    /** What is published from now on is lost. */
    disconnect() {
      isConnected = false;
    },
    listeners,
  };
}
