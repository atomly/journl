"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useEffectEvent,
  useState,
} from "react";
import { type Connect, keepConnected } from "./connection";
import { type EventDefinition, validate } from "./event";

export type { Connect };

/** Those of each event, by its name. */
type Listeners = Map<string, Set<(data: unknown) => void>>;

const EventsContext = createContext<Listeners | undefined>(undefined);

function useListeners() {
  const listeners = useContext(EventsContext);
  if (!listeners) throw new Error("Events need an EventsProvider.");
  return listeners;
}

/**
 * Receives events while someone looks at the page. Render it once.
 *
 * @param props.connect - Opens a stream. Read once, when the provider mounts.
 * @param props.onConnect - Called when events start to arrive: at first, and
 *   after a pause, such as a hidden tab or a lost connection. What happened
 *   before was missed, so read the current data again. `isFirst` says that the
 *   page was just loaded, so its data is only as old as that.
 */
export function EventsProvider({
  children,
  connect,
  onConnect,
}: {
  children: ReactNode;
  connect: Connect;
  onConnect?(info: { isFirst: boolean }): void;
}) {
  const [listeners] = useState<Listeners>(() => new Map());
  const connected = useEffectEvent((info: { isFirst: boolean }) =>
    onConnect?.(info),
  );
  const start = useEffectEvent(() =>
    keepConnected(connect, {
      connected: (info) => connected(info),
      event({ data, name }) {
        for (const listener of [...(listeners.get(name) ?? [])]) listener(data);
      },
    }),
  );
  useEffect(() => start(), []);
  return <EventsContext value={listeners}>{children}</EventsContext>;
}

/**
 * Hear an event while this component is mounted. The tab that caused it hears
 * it too.
 *
 * It may come from a newer or older version of the application. Data that
 * doesn't fit is ignored.
 */
export function useEvent<Data>(
  event: EventDefinition<Data>,
  handler: (data: Data) => void,
) {
  const listeners = useListeners();
  const heard = useEffectEvent((data: unknown) => {
    const result = validate(event, data);
    if (!result.issues) handler(result.value);
  });
  const { name } = event;
  useEffect(() => {
    const listener = (data: unknown) => heard(data);
    const ofEvent = listeners.get(name) ?? new Set();
    listeners.set(name, ofEvent.add(listener));
    return () => {
      ofEvent.delete(listener);
      if (!ofEvent.size) listeners.delete(name);
    };
  }, [listeners, name]);
}
