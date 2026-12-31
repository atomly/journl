"use client";

import { Drawer } from "@acme/ui/drawer";
import type { ReactNode } from "react";
import { chatDrawer } from "~/components/chat/chat-drawer";

export function ChatDrawerRoot({ children }: { children: ReactNode }) {
  return (
    <Drawer handle={chatDrawer} showSwipeHandle>
      {children}
    </Drawer>
  );
}
