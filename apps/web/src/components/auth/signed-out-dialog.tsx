"use client";

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@acme/ui/alert-dialog";
import { buttonVariants } from "@acme/ui/button";
import { cn } from "@acme/ui/utils";
import { useRef } from "react";
import { openSignInWindow, SIGN_IN_WINDOW } from "./sign-in-window";

export type SignedOutDialogProps = {
  open: boolean;
  /** Someone else is signed in, instead of nobody. */
  isOtherUser: boolean;
  /** The account that owns the unsaved text. */
  email: string;
  /** What would be lost with the page. */
  unsaved: "edits" | "message";
  signInURL: string;
};

/**
 * Asks the user to sign in again while the page keeps their unsaved text.
 *
 * It has no way to close it, because nothing on the page can be saved until
 * they do. Signing in happens in a separate window: leaving the page would
 * lose the text.
 */
export function SignedOutDialog({
  email,
  isOtherUser,
  open,
  signInURL,
  unsaved,
}: SignedOutDialogProps) {
  const dialog = useRef<HTMLDivElement>(null);
  return (
    <AlertDialog open={open}>
      {/* It can open in the middle of a sentence. Focus the dialog instead of
          the button, or the next Enter would press that button. */}
      <AlertDialogContent ref={dialog} initialFocus={dialog}>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {isOtherUser
              ? "You’re signed in with another account"
              : "You’ve been signed out"}
          </AlertDialogTitle>
          <AlertDialogDescription className="wrap-anywhere">
            {isOtherUser ? `Sign in as ${email} ` : "Sign in again "}
            {unsaved === "edits"
              ? "to save your latest edits. Keep this tab open until they’re saved."
              : "to send your message. Keep this tab open, or the message will be lost."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          {/* A link, so it still opens a tab if the window is blocked. */}
          <a
            className={cn(buttonVariants(), "pointer-coarse:min-h-11")}
            href={signInURL}
            onClick={(event) => {
              if (openSignInWindow(signInURL)) event.preventDefault();
            }}
            rel="opener"
            target={SIGN_IN_WINDOW}
          >
            Sign in
          </a>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
