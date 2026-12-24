"use client";
import { buttonVariants } from "@acme/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@acme/ui/tooltip";
import { cn } from "cn";
import { Compass } from "lucide-react";
import Link from "next/link";
import { useWorkspaceId } from "~/workspaces/workspace-scope";

export function ExploreNoteLink({ documentId }: { documentId: string }) {
  const workspaceId = useWorkspaceId();
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            href={`/w/${workspaceId}/explore/notes/${documentId}`}
            aria-label="Explore this note"
            className={cn(
              buttonVariants({ size: "icon", variant: "ghost" }),
              "pointer-coarse:size-11 size-10 text-muted-foreground",
            )}
          >
            <Compass aria-hidden="true" />
          </Link>
        }
      />
      <TooltipContent>Explore this note</TooltipContent>
    </Tooltip>
  );
}
