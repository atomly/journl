"use client";

import { useRef, useState } from "react";
import { EntryMenu } from "~/components/note-menus";
import { useWorkspaces } from "~/workspaces/use-workspaces";
import { useWorkspaceId } from "~/workspaces/workspace-scope";
import { JournalEntryConvertToPage } from "./journal-entry-convert-to-page";
import { JournalEntryMove } from "./journal-entry-move";

export type JournalEntryActionsProps = {
  date: string;
  documentId: string;
  /** Saves pending edits first, so all of the writing goes along. */
  saveNow?: () => Promise<void>;
  title: string;
};

/** The menu beside the date of an entry. */
export function JournalEntryActions(props: JournalEntryActionsProps) {
  const workspaceId = useWorkspaceId();
  const { list } = useWorkspaces();
  const button = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState<"convert" | "move">();
  const [moving, setMoving] = useState(false);
  const close = () => setAsking(undefined);

  return (
    <>
      <EntryMenu
        ref={button}
        exploreHref={`/w/${workspaceId}/explore/notes/${props.documentId}`}
        moving={moving}
        onConvert={() => setAsking("convert")}
        onMove={list.length > 1 ? () => setAsking("move") : undefined}
      />
      <JournalEntryMove
        {...props}
        button={button}
        onMovingChange={setMoving}
        onOpenChange={close}
        open={asking === "move"}
      />
      <JournalEntryConvertToPage
        {...props}
        button={button}
        onOpenChange={close}
        open={asking === "convert"}
      />
    </>
  );
}
