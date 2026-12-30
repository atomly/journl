"use client";

import {
  BlockMenuItem,
  BlockMenuSeparator,
} from "@acme/better-editor/ui/block-menu";
import {
  ColorSubmenu,
  DeleteBlockItem,
  DuplicateBlockItem,
  IndentBlockItem,
  MoveBlockDownItem,
  MoveBlockUpItem,
  OutdentBlockItem,
  RedoItem,
  TurnIntoSubmenu,
  UndoItem,
} from "@acme/better-editor/ui/block-menu-items";
import { toast } from "@acme/ui/toast";
import { Link } from "lucide-react";
import { copyTextToClipboard } from "~/lib/clipboard";
import type { DocumentEditorServices } from "./document-editor-services";

/** What someone can do with a block. */
export function BlockActions({
  services = {},
  includeFormatting = true,
}: {
  services?: DocumentEditorServices;
  includeFormatting?: boolean;
}) {
  return (
    <>
      <MoveBlockUpItem />
      <MoveBlockDownItem />
      {includeFormatting && (
        <>
          <OutdentBlockItem />
          <IndentBlockItem />
        </>
      )}
      <BlockMenuSeparator />
      {includeFormatting && (
        <>
          <TurnIntoSubmenu />
          <ColorSubmenu />
        </>
      )}
      <DuplicateBlockItem />
      <BlockMenuItem
        closes
        disabled={!services.getBlockUrl}
        hint="Copy block link"
        icon={<Link />}
        short="Copy link"
        onSelect={async ([block]) => {
          const url = block && services.getBlockUrl?.(block.id);
          if (!url) return;
          try {
            await copyTextToClipboard(url);
            // Short, because it covers the bar of a phone when that opens again.
            toast.add({ timeout: 2000, title: "Link copied" });
          } catch (error) {
            services.onActionError?.(error);
          }
        }}
      >
        Copy block link
      </BlockMenuItem>
      <DeleteBlockItem />
      <BlockMenuSeparator />
      <UndoItem />
      <RedoItem />
    </>
  );
}
