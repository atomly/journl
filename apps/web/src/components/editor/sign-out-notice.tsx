"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@acme/ui/alert-dialog";
import { TriangleAlertIcon } from "lucide-react";

type SignOutNoticeProps = {
  open: boolean;
  onStay(): void;
  onSignOut(): void;
};

/** Asks before signing out deletes edits that only this device has. */
export function SignOutNotice({ open, onStay, onSignOut }: SignOutNoticeProps) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onStay()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-destructive/10 text-destructive dark:bg-destructive/20">
            <TriangleAlertIcon />
          </AlertDialogMedia>
          <AlertDialogTitle>Sign out and lose unsent edits?</AlertDialogTitle>
          <AlertDialogDescription>
            Some edits have not been saved yet and are only on this device.
            Signing out deletes them. To keep them, stay signed in until they
            are saved.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Stay signed in</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onSignOut}>
            Sign out anyway
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
