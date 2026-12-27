"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { MouseEvent, ReactNode } from "react";
import { useJournal } from "~/app/(app)/journal/_components/journal-provider";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "~/components/ui/sidebar";
import { useWorkspaceId } from "~/workspaces/workspace-scope";

type AppSidebarNavigationProps = {
  items: { title: string; view: "journal" | "explore"; icon: ReactNode }[];
};

export function AppSidebarNavigation({ items }: AppSidebarNavigationProps) {
  const workspaceId = useWorkspaceId();
  const pathname = usePathname();
  const { isMobile, openMobile, setOpenMobile } = useSidebar();
  const { openDay, today, visit } = useJournal();

  const handleNavigationClick = (event: MouseEvent, view: string) => {
    // From another day, Journal leads back to today.
    if (
      view === "journal" &&
      visit &&
      !(event.metaKey || event.ctrlKey || event.shiftKey)
    ) {
      event.preventDefault();
      openDay(today);
    }
    if (isMobile || openMobile) {
      setOpenMobile(false);
    }
  };

  return (
    <SidebarMenu className="gap-1">
      {items.map(({ icon, title, view }) => {
        const href = `/w/${workspaceId}/${view}`;
        // A day belongs to the journal. Threads and notes have their own trail.
        const isActive =
          pathname === href ||
          (view === "journal" && pathname.startsWith(`${href}/`));
        return (
          <SidebarMenuItem key={view}>
            <SidebarMenuButton
              tooltip={title}
              isActive={isActive}
              className="journl-navigation-row"
              render={
                <Link
                  href={href}
                  // Explore loads its content in the browser, so preloading
                  // all of it never shows old content.
                  prefetch={view === "explore" ? true : undefined}
                  aria-current={isActive ? "page" : undefined}
                  onClick={(event) => handleNavigationClick(event, view)}
                >
                  {icon}
                  <span className="group-data-[collapsible=icon]:sr-only">
                    {title}
                  </span>
                </Link>
              }
            />
          </SidebarMenuItem>
        );
      })}
    </SidebarMenu>
  );
}
