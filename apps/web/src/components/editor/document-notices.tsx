"use client";

import type { SessionStatus } from "@acme/better-editor/collaboration/session";
import { Alert, AlertDescription, AlertTitle } from "@acme/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@acme/ui/alert-dialog";
import { Button } from "@acme/ui/button";
import {
  CloudOffIcon,
  type LucideIcon,
  RefreshCwIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useState } from "react";

type NoticeProps = Pick<
  React.ComponentProps<typeof Alert>,
  "role" | "variant"
> & {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: { label: string; onClick(): void };
};

function Notice({
  icon: Icon,
  title,
  description,
  action,
  ...alert
}: NoticeProps) {
  return (
    <Alert {...alert}>
      <Icon aria-hidden="true" />
      <AlertTitle>{title}</AlertTitle>
      {description && <AlertDescription>{description}</AlertDescription>}
      {action && (
        // Same column as the text, with one even gap above it.
        <div className="col-start-2 mt-2">
          <Button
            variant="outline"
            className="text-foreground"
            onClick={action.onClick}
          >
            {action.label}
          </Button>
        </div>
      )}
    </Alert>
  );
}

type DocumentNoticeProps = {
  status: SessionStatus;
  /** Why editing stopped, or a warning about unsaved edits. */
  issue?: string;
  /** Unsaved edits are stuck. Offers to discard them. */
  canDiscard?: boolean;
  onDiscard(): void;
  onReload(): void;
};

/**
 * Explains why a document cannot be edited right now, and what to do about it.
 * Renders nothing while editing works.
 */
export function DocumentNotice({
  status,
  issue,
  canDiscard = false,
  onDiscard,
  onReload,
}: DocumentNoticeProps) {
  switch (status) {
    case "offline":
      return (
        <Notice
          // Reconnecting is automatic, so this should not interrupt anyone.
          role="status"
          icon={CloudOffIcon}
          title="Offline. Edits are paused."
          description="You can continue once the connection is back."
        />
      );
    case "reload":
      return (
        <Notice
          icon={RefreshCwIcon}
          title="Reload to update the editor."
          description="This tab is running an older version of Journl."
          action={{ label: "Reload", onClick: onReload }}
        />
      );
    case "conflict":
      // Keyed so that a new problem opens the dialog again.
      return (
        <EditingPaused
          key={issue}
          issue={issue}
          canDiscard={canDiscard}
          onDiscard={onDiscard}
        />
      );
    default:
      return issue ? <Notice icon={TriangleAlertIcon} title={issue} /> : null;
  }
}

/**
 * Edits from several people merge on their own. This is for the exceptions,
 * such as edits too old to merge, so it asks for attention. Closing it leaves
 * a short reminder, so the draft can be read and copied first.
 */
function EditingPaused({
  issue,
  canDiscard,
  onDiscard,
}: Pick<DocumentNoticeProps, "issue" | "canDiscard" | "onDiscard">) {
  const [open, setOpen] = useState(true);
  const discard = canDiscard && (
    <Button variant="destructive" onClick={onDiscard}>
      Discard unsaved edits and reopen
    </Button>
  );
  return (
    <>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive/10 text-destructive dark:bg-destructive/20">
              <TriangleAlertIcon />
            </AlertDialogMedia>
            <AlertDialogTitle>Editing paused</AlertDialogTitle>
            {issue && <AlertDialogDescription>{issue}</AlertDialogDescription>}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              {canDiscard ? "Review my edits first" : "Close"}
            </AlertDialogCancel>
            {discard}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {!open && (
        <Notice
          role="status"
          icon={TriangleAlertIcon}
          title="Editing paused."
          description={issue}
          action={{ label: "Show options", onClick: () => setOpen(true) }}
        />
      )}
    </>
  );
}

type TitleNoticeProps = { onRetry(): void };

/** Explains that a page title was not saved, with a way to try again. */
export function TitleNotice({ onRetry }: TitleNoticeProps) {
  return (
    <Notice
      variant="destructive"
      icon={TriangleAlertIcon}
      title="The title was not saved."
      description="Check your connection and try again."
      action={{ label: "Retry title save", onClick: onRetry }}
    />
  );
}
