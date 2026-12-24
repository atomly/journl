import { Files } from "lucide-react";
import { SidebarMenuButton } from "~/components/ui/sidebar";
import { AppSidebarPageItemSkeleton } from "./app-sidebar-page-item-skeleton";

export const AppSidebarPagesSkeleton = () => {
  return (
    <div aria-hidden>
      <SidebarMenuButton disabled className="journl-navigation-row">
        <Files />
        <span className="group-data-[collapsible=icon]:sr-only">Pages</span>
      </SidebarMenuButton>
      <ul className="group-data-[collapsible=icon]:hidden">
        <AppSidebarPageItemSkeleton />
        <AppSidebarPageItemSkeleton />
      </ul>
    </div>
  );
};
