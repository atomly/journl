"use client";

import { Button } from "@acme/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@acme/ui/tooltip";
import { useMutation, useQuery } from "@tanstack/react-query";
import { FolderInput } from "lucide-react";
import { useState } from "react";
import { useTRPC } from "~/trpc/react";
import { MoveToWorkspaceDialog } from "~/workspaces/move-to-workspace";
import { useWorkspaces } from "~/workspaces/use-workspaces";

/** Moves an entry to the same day elsewhere. Hidden with one workspace. */
export function JournalEntryMove({
  date,
  title,
  documentId,
  flush,
}: {
  date: string;
  title: string;
  documentId: string;
  /** Saves pending edits first, so all of the writing moves together. */
  flush?: () => Promise<void>;
}) {
  const trpc = useTRPC();
  const { active, list } = useWorkspaces();
  const [open, setOpen] = useState(false);
  const move = useMutation(trpc.journal.move.mutationOptions());
  const taken = useQuery({
    ...trpc.journal.getWorkspacesByDate.queryOptions({ date }),
    enabled: open,
    staleTime: 0,
  });
  if (!active || list.length < 2) return null;
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              className="pointer-coarse:size-11 size-10 text-muted-foreground"
              aria-label="Move entry to workspace"
              onClick={() => setOpen(true)}
            >
              <FolderInput />
            </Button>
          }
        />
        <TooltipContent>Move to workspace</TooltipContent>
      </Tooltip>
      <MoveToWorkspaceDialog
        open={open}
        onOpenChange={setOpen}
        description={
          <>
            Move <strong>{title}</strong> from {active.name} to the same day in
            another workspace. Each workspace has one entry per day, so that day
            has to be empty there.
          </>
        }
        unavailable={{
          ids: taken.data ?? [],
          reason: "Already has an entry",
        }}
        onMove={async (workspaceId) => {
          await flush?.();
          await move.mutateAsync({ date, documentId, workspaceId });
          return [`/journal/${date}`];
        }}
      />
    </>
  );
}
