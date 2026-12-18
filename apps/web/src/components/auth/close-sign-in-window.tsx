"use client";

import { useEffect } from "react";
import { announceSignedIn } from "./sign-in-window";

/**
 * Report that signing in has finished and close this window.
 *
 * Browsers only close windows that a page opened, so the page around this must
 * also make sense when it stays open.
 */
export function CloseSignInWindow() {
  useEffect(() => {
    announceSignedIn();
    window.close();
  }, []);
  return null;
}
