import type { Broker } from "./server";

/** Carries messages inside one process, and can lose its connection. */
export function memoryBroker() {
  const connections = new Set<{
    receive: (message: string) => void;
    lost: () => void;
  }>();
  const broker: Broker<{ commit?: (deliver: () => void) => void }> = {
    async publish(message, tx) {
      const deliver = () => {
        for (const { receive } of [...connections]) receive(message);
      };
      if (tx.commit) tx.commit(deliver);
      else deliver();
    },
    async subscribe(receive, lost) {
      connections.add({ lost, receive });
    },
  };
  return {
    broker,
    connections,
    lose() {
      const lost = [...connections];
      connections.clear();
      for (const connection of lost) connection.lost();
    },
  };
}
