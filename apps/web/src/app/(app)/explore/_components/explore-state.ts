"use client";
import type { Dispatch, SetStateAction } from "react";
import { createContext, useContext, useEffect, useRef, useState } from "react";

export const ExploreOwnerContext = createContext<
  { owner?: string; views: Map<string, string> } | undefined
>(undefined);

function isUpdater<T>(update: SetStateAction<T>): update is (state: T) => T {
  return typeof update === "function";
}

/** Which page of a list is open, and the cursors of the pages before it. */
export type ListPage = {
  cursor: string | undefined;
  history: (string | undefined)[];
};

/** Owner- and route-scoped state. Never expose a previous owner's state during hydration. */
export function useExploreState<T>(
  key: string,
  initial: T,
): [T, Dispatch<SetStateAction<T>>] {
  const { owner, views } = useContext(ExploreOwnerContext) ?? {};
  const storageKey = owner ? `journl:explore:${owner}:${key}` : undefined;
  const initialRef = useRef(initial);
  const [record, setRecord] = useState({ key: storageKey, value: initial });
  const [loadedKey, setLoadedKey] = useState<string>();
  useEffect(() => {
    const saved = storageKey && views?.get(storageKey);
    const value = saved
      ? JSON.parse(saved, (_key, item) => (item === null ? undefined : item))
      : initialRef.current;
    setRecord({ key: storageKey, value });
    setLoadedKey(storageKey);
  }, [storageKey, views]);
  useEffect(() => {
    if (storageKey && loadedKey === storageKey && record.key === storageKey)
      views?.set(storageKey, JSON.stringify(record.value));
  }, [storageKey, loadedKey, record, views]);
  const value = record.key === storageKey ? record.value : initialRef.current;
  const setValue: Dispatch<SetStateAction<T>> = (update) =>
    setRecord((previous) => ({
      key: storageKey,
      value: isUpdater(update)
        ? update(
            previous.key === storageKey ? previous.value : initialRef.current,
          )
        : update,
    }));
  // The setter must remain stable for consumers' effects.
  const setterRef = useRef(setValue);
  setterRef.current = setValue;
  const [setter] = useState(
    () => (update: SetStateAction<T>) => setterRef.current(update),
  );
  return [value, setter];
}
