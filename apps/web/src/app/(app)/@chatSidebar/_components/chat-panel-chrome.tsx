"use client";

import { Sparkle } from "lucide-react";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { useAppPreferences } from "~/components/preferences/app-preferences-provider";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import { useWorkspaceId } from "~/workspaces/workspace-scope";
import { AssistantButtons } from "./assistant-sidebar";

export function AssistantIdentity() {
  const agent = useJournlAgent();
  const pathname = usePathname();
  const workspaceId = useWorkspaceId();
  const context = useSyncExternalStore(
    agent.subscribe,
    () => {
      const view = agent.getView();
      if (view.name === "page") return view.title || "Page";
      if (view.name === "journal-entry")
        return new Date(`${view.date}T12:00:00`).toLocaleDateString("en-US", {
          day: "numeric",
          month: "long",
          year: "numeric",
        });
      if (view.name === "journal") return "Journal";
      return pathname.startsWith(`/w/${workspaceId}/explore`)
        ? "Explore"
        : "Your notebook";
    },
    () => "Your notebook",
  );
  return (
    <div className="min-w-0 flex-1">
      <h2 className="flex items-center gap-2 font-[720] text-[15px] leading-[1.55]">
        <Sparkle
          aria-hidden="true"
          className="size-4 text-sidebar-accent-foreground"
        />
        Ask Journl
      </h2>
      <p className="sr-only">{context} · AI assistant</p>
    </div>
  );
}

export function ChatPanelChrome() {
  const { preferences, updatePreferences } = useAppPreferences();
  return (
    <div className="flex h-[62px] shrink-0 items-center gap-2 border-[color:var(--glass-edge)] border-b px-4">
      <AssistantIdentity />
      <AssistantButtons
        onWidthChange={(chatSidebarWidthRem) =>
          updatePreferences({ chatSidebarWidthRem })
        }
        widthRem={preferences.chatSidebarWidthRem}
      />
    </div>
  );
}
