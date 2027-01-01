"use client";

import { useSidebar } from "@acme/ui/sidebar";
import type { ComponentProps } from "react";
import { useChatUnread } from "~/components/chat/use-chat-unread";
import { AssistantTrigger } from "./assistant-sidebar";

export default function ChatSidebarTrigger(
  props: Omit<ComponentProps<typeof AssistantTrigger>, "hasUnreadMessages">,
) {
  const { open } = useSidebar();
  return <AssistantTrigger {...props} {...useChatUnread(open)} />;
}
