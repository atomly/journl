"use client";

import { PanelLeft } from "lucide-react";
import * as React from "react";
import { useAppPreferences } from "~/components/preferences/app-preferences-provider";
import {
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "~/components/ui/sidebar";
import {
  useIsMobile,
  useShellViewport,
} from "~/components/ui/use-shell-viewport";
import { useWorkspacePathname } from "~/workspaces/navigation";
import { WorkspaceDragProvider } from "~/workspaces/workspace-drag";
import { WorkspaceProvider } from "~/workspaces/workspace-provider";

const NavigationSidebar = React.createContext<ReturnType<
  typeof useSidebar
> | null>(null);
function NavigationScope({
  children,
  owner,
}: {
  children: React.ReactNode;
  owner: string;
}) {
  const sidebar = useSidebar();
  const pathname = useWorkspacePathname();
  const { setOpenMobile } = sidebar;
  // Account links used to unmount the workspace and its navigation sheet.
  React.useEffect(() => {
    if (pathname === "/subscription" || pathname.startsWith("/account/")) {
      setOpenMobile(false);
    }
  }, [pathname, setOpenMobile]);
  return (
    <NavigationSidebar value={sidebar}>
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
  React.ComponentProps<typeof SidebarProvider>,
  "open" | "onOpenChange" | "initialWidthRem" | "onResizeEnd"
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

  const handleResizeEnd = React.useCallback(
    (widthRem: number) => {
      if (isMobile) {
        return;
      }

      updatePreferences({ appSidebarWidthRem: widthRem });
    },
    [isMobile, updatePreferences],
  );

  return (
    <SidebarProvider
      {...props}
      open={viewport === "tablet" ? tabletOpen : open}
      onOpenChange={handleOpenChange}
      initialWidthRem={preferences.appSidebarWidthRem}
      onResizeEnd={handleResizeEnd}
    >
      <NavigationScope owner={owner}>{children}</NavigationScope>
    </SidebarProvider>
  );
}

export function NavigationSidebarClose() {
  const { state } = useSidebar();
  return (
    <SidebarTrigger
      aria-label="Toggle Sidebar"
      aria-expanded={state === "expanded"}
      title={state === "collapsed" ? "Expand navigation" : "Close navigation"}
      className="journl-navigation-toggle hidden min-[701px]:inline-flex"
    >
      <PanelLeft className="size-4" />
    </SidebarTrigger>
  );
}
