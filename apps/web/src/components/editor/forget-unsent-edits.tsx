"use client";

import { indexedDbStorage } from "@acme/better-editor/collaboration/indexed-db-storage";
import { useEffect } from "react";
import { keptTitles } from "./kept-titles";

/**
 * Deletes the edits and titles an account kept on this device. Render it where the
 * account chooses to sign out. An expired session never reaches it, so its
 * edits wait for the same account to sign in again.
 */
export function ForgetUnsentEdits({ user }: { user: string }) {
  useEffect(() => {
    // Nothing is kept when the browser has no IndexedDB.
    indexedDbStorage(user)
      .clear()
      .catch(() => {});
    keptTitles(user).clear();
  }, [user]);
  return null;
}
