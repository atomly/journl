"use client";

import { getReauthenticationSignInURL } from "@better-auth-ui/core";
import { useEffect, useRef, useState } from "react";
import { authClient } from "~/auth/client";
import { useComposerDraft } from "~/components/chat/chat-presentation";
import {
  useEditorWrites,
  useWriteStatuses,
} from "~/components/editor/editor-writes";
import { onSignedIn, SIGNED_IN_PATH } from "./sign-in-window";
import { SignedOutDialog } from "./signed-out-dialog";

const SIGN_IN_PATH = "/auth/sign-in";
/** Wait before repeating a check that failed while edits are paused. */
const RECHECK_MS = 5000;

/** Address of the sign-in page that returns to `path` on this site. */
const signInURL = (path: string) =>
  getReauthenticationSignInURL(
    new URL(path, window.location.href),
    SIGN_IN_PATH,
  );

/** Who is signed in, compared with the user the page belongs to. */
type SessionOwner = "owner" | "other" | "nobody";

/** Ask the server again whether this browser is still signed in. */
export function recheckSession() {
  authClient.$store.notify("$sessionSignal");
}

/**
 * Check the session whenever someone returns to the page.
 *
 * Better Auth checks it when the tab becomes visible, when the connection
 * returns, and when another tab signs out. This adds window focus and pages
 * restored from the back/forward cache. Failed API calls use `recheckSession`.
 *
 * @returns `answer` is the result of a check that just finished. It is absent
 *   during a check, and after one that failed, for example offline: the session
 *   may be fine then.
 */
function useSessionOwner(owner: string) {
  const session = authClient.useSession();
  const [sessionAtMount] = useState(session);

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
  let answer: SessionOwner | undefined;
  if (isConfirmed)
    answer =
      data === null ? "nobody" : data.user.id === owner ? "owner" : "other";
  return { answer, hasFailed: !isRefetching && Boolean(error) };
}

/**
 * React when the session of a signed-in page has ended.
 *
 * - Nothing unsaved: go to sign-in, which returns to this page afterwards. If
 *   another user signed in, reload the page as that user.
 * - Unsaved text: keep the page and ask the user to sign in from a separate
 *   window. Once the same user is back, the paused edits are saved.
 *
 * @param owner - The user this page was rendered for.
 * @param email - Tells that user which account to use.
 */
export function SessionGuard({
  email,
  owner,
}: {
  email: string;
  owner: string;
}) {
  const { answer, hasFailed } = useSessionOwner(owner);
  // The last answer holds during a check, so the dialog does not flicker.
  const [signedIn, setSignedIn] = useState<SessionOwner>("owner");
  const writes = useEditorWrites();
  const statuses = useWriteStatuses();
  const { draft } = useComposerDraft();
  const hasUnsavedEdits = statuses.some((write) => write.busy);
  const hasUnsavedText = hasUnsavedEdits || draft.trim() !== "";
  const isPaused = statuses.some((write) => write.status === "paused");
  const isLeaving = useRef(false);

  useEffect(() => {
    if (!answer) return;
    setSignedIn(answer);
    if (answer === "owner") writes?.resume();
  }, [answer, writes]);

  useEffect(() => {
    if (!isPaused || !hasFailed) return;
    const timeoutId = setTimeout(recheckSession, RECHECK_MS);
    return () => clearTimeout(timeoutId);
  }, [hasFailed, isPaused]);

  useEffect(() => {
    if (signedIn === "owner" || hasUnsavedText || isLeaving.current) return;
    isLeaving.current = true;
    if (signedIn === "other") window.location.reload();
    // Replace the page, so Back does not return to it signed out.
    else window.location.replace(signInURL(window.location.href));
  }, [hasUnsavedText, signedIn]);

  const mustSignIn = signedIn !== "owner" && hasUnsavedText;
  useEffect(() => {
    if (mustSignIn) return onSignedIn(recheckSession);
  }, [mustSignIn]);

  if (!mustSignIn) return null;
  return (
    <SignedOutDialog
      email={email}
      isOtherUser={signedIn === "other"}
      open
      signInURL={signInURL(SIGNED_IN_PATH)}
      unsaved={hasUnsavedEdits ? "edits" : "message"}
    />
  );
}
