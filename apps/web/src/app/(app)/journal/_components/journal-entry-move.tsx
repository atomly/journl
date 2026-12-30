"use client";

import { toast } from "@acme/ui/toast";
import { useQuery } from "@tanstack/react-query";
import type { RefObject } from "react";
import { type MoveChoice, MovePicker } from "~/components/move-picker";
import { useTRPC, useWorkspaceClient } from "~/trpc/react";
import { useWorkspaceMoved } from "~/workspaces/use-move-to-workspace";
import { useWorkspaces } from "~/workspaces/use-workspaces";
import type { JournalEntryActionsProps } from "./journal-entry-actions";

/** Moves an entry to the same day in another workspace. */
export function JournalEntryMove({
  button,
  date,
  documentId,
  onMovingChange,
  onOpenChange,
  open,
  saveNow,
  title,
}: JournalEntryActionsProps & {
  /** The list of workspaces opens at it. */
  button: RefObject<HTMLButtonElement | null>;
  onMovingChange: (moving: boolean) => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  const trpc = useTRPC();
  const clientFor = useWorkspaceClient();
  const announce = useWorkspaceMoved();
  const { active, list } = useWorkspaces();
  const taken = useQuery({
    ...trpc.journal.getWorkspacesByDate.queryOptions({ date }),
    enabled: open,
    staleTime: 0,
  });
  if (!active) return null;
  const from = active.id;

  async function move({ workspace: to }: MoveChoice) {
    onOpenChange(false);
    onMovingChange(true);
    const entry = { date, documentId };
    try {
      await saveNow?.();
      await clientFor(from).journal.move.mutate({
        ...entry,
        workspaceId: to.id,
      });
      announce({
        from,
        paths: [`/journal/${date}`],
        to,
        undo: () =>
          clientFor(to.id).journal.move.mutate({ ...entry, workspaceId: from }),
      });
    } catch (error) {
      toast.add({
        description:
          error instanceof Error
            ? error.message
            : "Couldn’t move this. Please try again.",
        priority: "high",
        type: "error",
      });
    } finally {
      onMovingChange(false);
    }
  }

  return (
    <MovePicker
      anchor={button.current}
      finalFocus={button}
      groups={[active, ...list.filter(({ id }) => id !== from)].map(
        (workspace) =>
          workspace.id === from
            ? { here: null, workspace }
            : {
                // Each workspace has one entry per day.
                unavailable: taken.data?.includes(workspace.id)
                  ? "Already has an entry"
                  : undefined,
                workspace,
              },
      )}
      label={title}
      onChoose={move}
      onOpenChange={onOpenChange}
      open={open}
      side="bottom"
    />
  );
}
