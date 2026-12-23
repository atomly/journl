"use client";

import { useEffect } from "react";
import { forgetLocalEdits } from "./local-edits";

/**
 * Removes the edits an account kept on this device. Render it where the
 * account chooses to sign out. An expired session never reaches it, so its
 * edits wait for the same account to sign in again.
 */
export function ForgetLocalEdits({ user }: { user: string }) {
  useEffect(() => {
    // Nothing is kept when the browser has no IndexedDB.
    forgetLocalEdits(user).catch(() => {});
  }, [user]);
  return null;
}
