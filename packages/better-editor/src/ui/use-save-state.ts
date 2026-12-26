"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  onSaveState,
  type SaveState,
  saveStateOf,
} from "../collaboration/collaborative-document";
import type { EditStorage } from "../collaboration/edit-storage";

const saved: SaveState = { unsaved: false };

/** Whether every document that uses `storage` is saved in this tab. */
export function useSaveState(storage: EditStorage): SaveState {
  return useSyncExternalStore(
    useCallback((listener) => onSaveState(storage, listener), [storage]),
    () => saveStateOf(storage),
    () => saved,
  );
}
