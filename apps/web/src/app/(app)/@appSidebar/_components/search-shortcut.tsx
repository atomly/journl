"use client";

import { Kbd } from "@acme/ui/kbd";
import { useIsMac } from "~/workspaces/use-shortcuts";

export function SearchShortcut() {
  return (
    <Kbd aria-hidden className="ml-auto group-data-[collapsible=icon]:hidden">
      {useIsMac() ? "⌘ K" : "Ctrl K"}
    </Kbd>
  );
}
