"use client";

import type { ComponentProps } from "react";
import { useChatUnread } from "~/components/chat/use-chat-unread";
import { useSidebar } from "~/components/ui/sidebar";
import { AssistantTrigger } from "./assistant-sidebar";

export default function ChatSidebarTrigger(
  props: Omit<ComponentProps<typeof AssistantTrigger>, "hasUnreadMessages">,
) {
  const { open } = useSidebar();
  return <AssistantTrigger {...props} {...useChatUnread(open)} />;
}
