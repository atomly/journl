import { SidebarContent } from "@acme/ui/sidebar";
import { ChatPanel } from "~/components/chat/chat-panel";
import { ChatWelcome } from "~/components/chat/welcome";
import { ChatPanelChrome } from "./_components/chat-panel-chrome";
import { ChatSidebarFrame } from "./_components/chat-sidebar-frame";

export default function ChatSidebar() {
  return (
    <ChatSidebarFrame>
      <ChatPanelChrome />
      <SidebarContent className="overflow-hidden bg-transparent">
        <ChatPanel welcome={<ChatWelcome />} />
      </SidebarContent>
    </ChatSidebarFrame>
  );
}
