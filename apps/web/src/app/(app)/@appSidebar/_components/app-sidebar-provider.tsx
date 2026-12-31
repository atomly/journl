"use client";

import { Button } from "@acme/ui/button";
import { useSidebar } from "@acme/ui/sidebar";
import { TooltipProvider } from "@acme/ui/tooltip";
import { PanelLeft } from "lucide-react";
import { usePathname } from "next/navigation";
import * as React from "react";
import { useAppPreferences } from "~/components/preferences/app-preferences-provider";
import {
  ResizableSidebarProvider,
  useSidebarWidth,
} from "~/components/ui/resizable-sidebar-provider";
import {
  useIsMobile,
  useShellReady,
  useShellViewport,
} from "~/components/ui/use-shell-viewport";
import { WorkspaceDragProvider } from "~/workspaces/workspace-drag";
import { WorkspaceProvider } from "~/workspaces/workspace-provider";

const NavigationSidebar = React.createContext<
  (ReturnType<typeof useSidebar> & { width: number }) | null
>(null);
function NavigationScope({
  children,
  owner,
}: {
  children: React.ReactNode;
  owner: string;
}) {
  const sidebar = useSidebar();
  const { width } = useSidebarWidth();
  const pathname = usePathname();
  const { setOpenMobile } = sidebar;
  // Account links used to unmount the workspace and its navigation sheet.
  React.useEffect(() => {
    if (pathname === "/subscription" || pathname.startsWith("/account/")) {
      setOpenMobile(false);
    }
  }, [pathname, setOpenMobile]);
  return (
    <NavigationSidebar value={{ ...sidebar, width }}>
      <WorkspaceProvider owner={owner}>
        <WorkspaceDragProvider>{children}</WorkspaceDragProvider>
      </WorkspaceProvider>
    </NavigationSidebar>
  );
}
export function useNavigationSidebar() {
  const sidebar = React.useContext(NavigationSidebar);
  if (!sidebar)
    throw new Error(
      "Navigation sidebar is unavailable outside AppSidebarProvider",
    );
  return sidebar;
}

type AppSidebarProviderProps = Omit<
  React.ComponentProps<typeof ResizableSidebarProvider>,
  "onOpenChange" | "onWidthCommit" | "open" | "savedWidth"
> & { owner: string };

export function AppSidebarProvider({
  children,
  owner,
  ...props
}: AppSidebarProviderProps) {
  const { preferences, updatePreferences } = useAppPreferences();
  const isMobile = useIsMobile();
  const viewport = useShellViewport();
  const [tabletOpen, setTabletOpen] = React.useState(false);
  const [open, setOpen] = React.useState(() => preferences.appSidebarOpen);
  const openRef = React.useRef(open);
  openRef.current = open;

  const handleOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      if (viewport === "tablet") {
        setTabletOpen(nextOpen);
        return;
      }
      if (openRef.current === nextOpen) {
        return;
      }

      openRef.current = nextOpen;
      if (!isMobile) {
        updatePreferences({ appSidebarOpen: nextOpen });
      }

      setOpen(nextOpen);
    },
    [isMobile, updatePreferences, viewport],
  );

  const handleWidthCommit = React.useCallback(
    (widthRem: number) => {
      if (isMobile) {
        return;
      }

      updatePreferences({ appSidebarWidthRem: widthRem });
    },
    [isMobile, updatePreferences],
  );

  return (
    <ResizableSidebarProvider
      {...props}
      open={viewport === "tablet" ? tabletOpen : open}
      onOpenChange={handleOpenChange}
      savedWidth={preferences.appSidebarWidthRem}
      onWidthCommit={handleWidthCommit}
    >
      <TooltipProvider>
        <NavigationScope owner={owner}>{children}</NavigationScope>
      </TooltipProvider>
    </ResizableSidebarProvider>
  );
}

export function NavigationSidebarClose() {
  const { state, toggleSidebar } = useSidebar();
  const ready = useShellReady();
  return (
    <Button
      data-sidebar="trigger"
      disabled={!ready}
      variant="ghost"
      size="icon"
      onClick={toggleSidebar}
      aria-label="Toggle Sidebar"
      aria-expanded={state === "expanded"}
      title={state === "collapsed" ? "Expand navigation" : "Close navigation"}
      className="journl-navigation-toggle hidden size-11 touch-manipulation rounded-full min-[701px]:inline-flex"
    >
      <PanelLeft className="size-4" />
    </Button>
  );
}
