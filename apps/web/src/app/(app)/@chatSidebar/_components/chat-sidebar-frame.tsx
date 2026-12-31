"use client";

import type { ReactNode } from "react";
import { useAppPreferences } from "~/components/preferences/app-preferences-provider";
import { AssistantSidebar } from "./assistant-sidebar";

export function ChatSidebarFrame({ children }: { children: ReactNode }) {
  const { preferences } = useAppPreferences();
  return (
    <AssistantSidebar widthRem={preferences.chatSidebarWidthRem}>
      {children}
    </AssistantSidebar>
  );
}
