"use client";

import { getReauthenticationSignInURL } from "@better-auth-ui/core";
import { useEffect, useRef, useState } from "react";
import { authClient } from "~/auth/client";
import { recheckSession } from "~/auth/recheck-session";
import { useComposerDraft } from "~/components/chat/chat-presentation";
import { useHasUnsavedTitle } from "~/components/editor/editor-writes";

const SIGN_IN_PATH = "/auth/sign-in";

/**
 * Whether leaving the page now would lose something the user wrote. Edits of
 * documents stay on this device and are sent after signing in again.
 */
function useHasUnsavedText() {
  const hasUnsavedTitle = useHasUnsavedTitle();
  const { draft } = useComposerDraft();
  return hasUnsavedTitle || draft.trim() !== "";
}

/**
 * Leave a signed-in page once its session has ended.
 *
 * Better Auth checks the session when the tab becomes visible, when the
 * connection returns, and when another tab signs out. This adds window focus
 * and pages restored from the back/forward cache. Failed API calls use
 * `recheckSession`.
 *
 * - Signed out: go to sign-in, which returns to this page afterwards.
 * - Another user signed in: reload the page as that user.
 * - The check failed, for example offline: stay, because the session may be
 *   fine.
 * - Text that is only in this tab: stay until it is saved or sent.
 *
 * @param owner - The user this page was rendered for.
 */
export function SessionGuard({ owner }: { owner: string }) {
  const session = authClient.useSession();
  const [sessionAtMount] = useState(session);
  const hasUnsavedText = useHasUnsavedText();
  const isLeaving = useRef(false);

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) recheckSession();
    };
    window.addEventListener("focus", recheckSession);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("focus", recheckSession);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  const { data, error, isPending, isRefetching } = session;
  // The client remembers its last answer across navigations. Wait for a new
  // one, because someone may have signed in since.
  const isConfirmed =
    session !== sessionAtMount && !isPending && !isRefetching && !error;
  const isSignedOut = isConfirmed && data === null;
  const isOtherUser = isConfirmed && data !== null && data.user.id !== owner;

  useEffect(() => {
    if (hasUnsavedText || isLeaving.current) return;
    if (isSignedOut) {
      isLeaving.current = true;
      // Replace the page, so Back does not return to it signed out.
      window.location.replace(
        getReauthenticationSignInURL(
          new URL(window.location.href),
          SIGN_IN_PATH,
        ),
      );
    } else if (isOtherUser) {
      isLeaving.current = true;
      window.location.reload();
    }
  }, [hasUnsavedText, isOtherUser, isSignedOut]);

  return null;
}
