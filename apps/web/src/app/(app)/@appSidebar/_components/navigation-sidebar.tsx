"use client";

import { Sidebar, useSidebar } from "@acme/ui/sidebar";
import { SidebarResizeHandle } from "@acme/ui/sidebar-resize-handle";
import type { ReactNode } from "react";
import { useSidebarWidth } from "~/components/ui/resizable-sidebar-provider";
import {
  APP_SIDEBAR_WIDTH_REM_MAX,
  APP_SIDEBAR_WIDTH_REM_MIN,
} from "~/preferences/app-preferences";
import { NavigationSheet } from "./navigation-sheet";

/** The navigation: a panel on a computer, and a sheet on a phone. */
export function NavigationSidebar({
  children,
  footer,
}: {
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { isMobile } = useSidebar();
  const width = useSidebarWidth();
  return (
    <>
      <NavigationSheet footer={footer}>{children}</NavigationSheet>
      {!isMobile && (
        <Sidebar
          collapsible="icon"
          variant="floating"
          className="journl-sidebar-panel data-[side=left]:left-4"
        >
          {children}
          {footer}
          <SidebarResizeHandle
            aria-label="Resize navigation"
            min={APP_SIDEBAR_WIDTH_REM_MIN}
            max={APP_SIDEBAR_WIDTH_REM_MAX}
            {...width}
          />
        </Sidebar>
      )}
    </>
  );
}
