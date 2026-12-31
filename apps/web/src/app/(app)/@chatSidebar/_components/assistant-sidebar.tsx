"use client";

import { Button } from "@acme/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@acme/ui/tooltip";
import { cn } from "@acme/ui/utils";
import { Maximize2, Minimize2, PanelRight, Sparkle } from "lucide-react";
import { type ComponentProps, type ReactNode, useEffect, useRef } from "react";
import {
  ChatUnreadA11yHint,
  ChatUnreadBadge,
} from "~/components/chat/chat-unread-badge";
import { Sidebar, useSidebar } from "~/components/ui/sidebar";
import {
  CHAT_SIDEBAR_EXPANDED_WIDTH_REM,
  CHAT_SIDEBAR_WIDTH_REM_DEFAULT,
  CHAT_SIDEBAR_WIDTH_REM_MAX,
  CHAT_SIDEBAR_WIDTH_REM_MIN,
} from "~/preferences/app-preferences";

/** Only the button makes the assistant wider than its edge can. */
const isExpanded = (widthRem: number) => widthRem > CHAT_SIDEBAR_WIDTH_REM_MAX;

/** The panel of the assistant on a computer. */
export function AssistantSidebar({
  children,
  widthRem,
}: {
  children: ReactNode;
  widthRem: number;
}) {
  return (
    <Sidebar
      side="right"
      collapsible="offcanvas"
      variant="floating"
      defaultWidth={`${CHAT_SIDEBAR_WIDTH_REM_DEFAULT}rem`}
      minWidth={`${CHAT_SIDEBAR_WIDTH_REM_MIN}rem`}
      maxWidth={`${isExpanded(widthRem) ? CHAT_SIDEBAR_EXPANDED_WIDTH_REM : CHAT_SIDEBAR_WIDTH_REM_MAX}rem`}
    >
      {children}
    </Sidebar>
  );
}

/** Make the assistant wide or normal, or close it. */
export function AssistantButtons({
  onWidthChange,
  widthRem,
}: {
  onWidthChange: (widthRem: number) => void;
  widthRem: number;
}) {
  const { setOpen } = useSidebar();
  const expanded = isExpanded(widthRem);
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label={expanded ? "Default assistant width" : "Expand assistant"}
        onClick={() =>
          onWidthChange(
            expanded
              ? CHAT_SIDEBAR_WIDTH_REM_DEFAULT
              : CHAT_SIDEBAR_EXPANDED_WIDTH_REM,
          )
        }
      >
        {expanded ? (
          <Minimize2 className="size-4" />
        ) : (
          <Maximize2 className="size-4" />
        )}
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Close assistant"
        onClick={() => setOpen(false)}
      >
        <PanelRight className="size-4" />
      </Button>
    </>
  );
}

/** Opens the assistant. It gets the focus back when the assistant closes. */
export function AssistantTrigger({
  className,
  hasUnreadMessages = false,
  ...props
}: Omit<ComponentProps<typeof Button>, "children" | "onClick" | "size"> & {
  hasUnreadMessages?: boolean;
}) {
  const { toggleSidebar, open } = useSidebar();
  const trigger = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open)
      trigger.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);
  if (open) return null;

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            ref={trigger}
            aria-label="Toggle Chat Sidebar"
            variant="assistant"
            data-sidebar="trigger"
            data-slot="sidebar-trigger"
            onClick={toggleSidebar}
            size="default"
            className={cn(
              "journl-agent-launcher relative h-11 cursor-pointer rounded-[22px] border-0 px-[15px] font-medium text-sm shadow-sm",
              hasUnreadMessages ? "animate-chat-trigger-wiggle" : undefined,
              className,
            )}
            {...props}
          >
            <Sparkle
              className="size-4"
              strokeWidth={1.7}
              data-icon="inline-start"
            />
            <span>Ask Journl</span>

            <ChatUnreadBadge
              hasUnreadMessages={hasUnreadMessages}
              className="bg-destructive"
            />
            <span className="sr-only">Toggle Chat Sidebar</span>
            <ChatUnreadA11yHint hasUnreadMessages={hasUnreadMessages} />
          </Button>
        }
      />
      <TooltipContent className="font-bold" side="top" align="center">
        Open the assistant conversation
      </TooltipContent>
    </Tooltip>
  );
}
