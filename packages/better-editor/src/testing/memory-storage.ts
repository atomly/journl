import type { EditStorage, UnsentEdits } from "../collaboration/edit-storage";

type Kept = { edits: UnsentEdits; tab: object };

/** One device. Several tabs can open its storage. */
export function createDevice() {
  const kept = new Map<string, Kept>();
  const openTabs = new Set<object>();
  const tabs = new WeakMap<EditStorage, object>();
  const listeners = new Set<() => void>();
  const closeListeners = new Set<() => void>();
  return {
    closeTab(storage: EditStorage) {
      const tab = tabs.get(storage);
      if (!tab) return;
      openTabs.delete(tab);
      for (const listener of [...closeListeners]) listener();
    },
    /** Every tab closes. What they kept stays. */
    closeTabs: () => openTabs.clear(),
    kept,
    /**
     * @param options.locks - False for a browser that cannot tell which tabs
     *   are open, so that every one looks closed.
     */
    openTab({ locks = true } = {}): EditStorage {
      const tab = {};
      openTabs.add(tab);
      const storage: EditStorage = {
        async clear() {
          kept.clear();
          for (const listener of [...listeners]) listener();
        },
        async count() {
          return new Set([...kept.values()].map((it) => it.edits.documentId))
            .size;
        },
        onClear(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        onTabClosed(listener) {
          closeListeners.add(listener);
          return () => closeListeners.delete(listener);
        },
        async put(edits) {
          // The test goes on running the code of a closed tab.
          if (!openTabs.has(tab)) return;
          kept.set(edits.id, { edits: structuredClone(edits), tab });
        },
        async remove(id) {
          kept.delete(id);
        },
        async take() {
          const left = [...kept.values()].filter(
            (it) => it.tab !== tab && !(locks && openTabs.has(it.tab)),
          );
          for (const it of left) it.tab = tab;
          return left.map(({ edits }) => structuredClone(edits));
        },
      };
      tabs.set(storage, tab);
      return storage;
    },
  };
}
