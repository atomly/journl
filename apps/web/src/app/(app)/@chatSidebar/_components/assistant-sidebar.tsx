"use client";

import { Button } from "@acme/ui/button";
import { Sidebar, useSidebar } from "@acme/ui/sidebar";
import { SidebarResizeHandle } from "@acme/ui/sidebar-resize-handle";
import { Tooltip, TooltipContent, TooltipTrigger } from "@acme/ui/tooltip";
import { cn } from "@acme/ui/utils";
import { Maximize2, Minimize2, PanelRight, Sparkle } from "lucide-react";
import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
} from "react";
import {
  ChatUnreadA11yHint,
  ChatUnreadBadge,
} from "~/components/chat/chat-unread-badge";
import { useSidebarWidth } from "~/components/ui/resizable-sidebar-provider";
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
  const { open } = useSidebar();
  const width = useSidebarWidth();
  return (
    <Sidebar
      side="right"
      collapsible="offcanvas"
      variant="floating"
      // It waits beside the window when it is closed.
      inert={!open}
      aria-hidden={open ? undefined : true}
      className="journl-sidebar-panel transition-[translate,width] data-[side=right]:right-4 group-data-[collapsible=offcanvas]:translate-x-[calc(100%+--spacing(6))] data-[side=right]:group-data-[collapsible=offcanvas]:right-4"
    >
      {children}
      <SidebarResizeHandle
        aria-label="Resize assistant"
        side="right"
        min={CHAT_SIDEBAR_WIDTH_REM_MIN}
        max={
          isExpanded(widthRem)
            ? CHAT_SIDEBAR_EXPANDED_WIDTH_REM
            : CHAT_SIDEBAR_WIDTH_REM_MAX
        }
        {...width}
      />
    </Sidebar>
  );
}

function isWriting(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest("input, textarea, select, [role='textbox']") !== null)
  );
}

/**
 * Alt+S and Ctrl+Shift+B open and close the assistant, and not the navigation.
 * Neither does anything while someone writes, nor on a phone, where the
 * assistant is a drawer.
 */
export function AssistantShortcuts() {
  const { isMobile, toggleSidebar } = useSidebar();
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (isMobile || event.defaultPrevented || isWriting(event.target)) return;
    const { altKey, code, ctrlKey, metaKey, shiftKey } = event;
    const altS = code === "KeyS" && altKey && !(ctrlKey || metaKey || shiftKey);
    const ctrlShiftB =
      code === "KeyB" && ctrlKey && shiftKey && !(altKey || metaKey);
    if (!altS && !ctrlShiftB) return;
    event.preventDefault();
    toggleSidebar();
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
  return null;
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
