"use client";

import type { MouseEvent, ReactNode } from "react";
import { useJournal } from "~/app/(app)/journal/_components/journal-provider";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "~/components/ui/sidebar";
import Link from "~/workspaces/link";
import { useWorkspacePathname } from "~/workspaces/navigation";

type AppSidebarNavigationLink = {
  title: string;
  url: string;
  icon?: ReactNode;
  isActive?: boolean;
};

type AppSidebarNavigationItem =
  | {
      title: string;
      url: string;
      icon?: ReactNode;
      isActive?: boolean;
      items?: AppSidebarNavigationLink[];
    }
  | AppSidebarNavigationLink;

type AppSidebarNavigationProps = {
  items: AppSidebarNavigationItem[];
};

export function AppSidebarNavigation({ items }: AppSidebarNavigationProps) {
  const pathname = useWorkspacePathname();
  const { isMobile, openMobile, setOpenMobile } = useSidebar();
  const { openDay, today, visit } = useJournal();

  const isActive = (url: string) =>
    pathname === url ||
    (url === "/journal" && pathname.startsWith("/journal/")) ||
    (url === "/explore" && pathname === "/graph");
  const handleNavigationClick = (event: MouseEvent, url: string) => {
    // From another day, Journal leads back to today.
    if (
      url === "/journal" &&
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
      {items.map((item) => (
        <SidebarMenuItem key={item.title}>
          <SidebarMenuButton
            tooltip={item.title}
            isActive={isActive(item.url)}
            className="journl-navigation-row"
            render={
              <Link
                href={item.url}
                aria-current={isActive(item.url) ? "page" : undefined}
                onClick={(event) => handleNavigationClick(event, item.url)}
              >
                {item.icon && item.icon}
                <span className="group-data-[collapsible=icon]:sr-only">
                  {item.title}
                </span>
              </Link>
            }
          />
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );
}
