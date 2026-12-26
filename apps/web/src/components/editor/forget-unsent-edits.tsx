"use client";

import { useEffect } from "react";
import { documentClient } from "~/documents/client";
import { pageTitles } from "./page-titles";

/**
 * Deletes the edits and titles an account kept on this device. Render it where the
 * account chooses to sign out. An expired session never reaches it, so its
 * edits wait for the same account to sign in again.
 */
export function ForgetUnsentEdits({ user }: { user: string }) {
  useEffect(() => {
    pageTitles(user).storage.clear();
    void documentClient.for(user).forget();
  }, [user]);
  return null;
}
