"use client";

import type { SessionStatus } from "@acme/better-editor/collaboration/session";
import { Alert, AlertDescription, AlertTitle } from "@acme/ui/alert";
import { Button } from "@acme/ui/button";
import {
  CloudOffIcon,
  type LucideIcon,
  RefreshCwIcon,
  TriangleAlertIcon,
} from "lucide-react";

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
      return (
        <Notice
          variant="destructive"
          icon={TriangleAlertIcon}
          title="Editing paused."
          description={issue}
          action={
            canDiscard
              ? {
                  label: "Discard unsaved edits and reopen",
                  onClick: onDiscard,
                }
              : undefined
          }
        />
      );
    default:
      return issue ? <Notice icon={TriangleAlertIcon} title={issue} /> : null;
  }
}

type TitleNoticeProps = {
  state: "failed" | "conflict";
  onRetry(): void;
  onUseSaved(): void;
};

/** Explains why a page title was not saved, with the one action that helps. */
export function TitleNotice({ state, onRetry, onUseSaved }: TitleNoticeProps) {
  return state === "conflict" ? (
    <Notice
      variant="destructive"
      icon={TriangleAlertIcon}
      title="This page was renamed somewhere else."
      description="Your title is only in this tab."
      action={{ label: "Use saved title", onClick: onUseSaved }}
    />
  ) : (
    <Notice
      variant="destructive"
      icon={TriangleAlertIcon}
      title="The title was not saved."
      description="Check your connection and try again."
      action={{ label: "Retry title save", onClick: onRetry }}
    />
  );
}
