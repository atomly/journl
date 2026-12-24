import { Separator } from "@acme/ui/separator";
import { Skeleton } from "@acme/ui/skeleton";
import { Calendar, Compass, Search, Wrench } from "lucide-react";
import Image from "next/image";
import { type ComponentProps, Suspense } from "react";
import { getUser } from "~/auth/server";
import { Brand } from "~/components/brand";
import {
  Sidebar,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenuButton,
} from "~/components/ui/sidebar";
import { env } from "~/env";
import {
  APP_SIDEBAR_WIDTH_REM_MAX,
  APP_SIDEBAR_WIDTH_REM_MIN,
} from "~/preferences/app-preferences";
import {
  SidebarWorkspaceHeading,
  SidebarWorkspaceTabs,
} from "~/workspaces/workspace-navigation";
import { HeaderSearchButton } from "../@header/_components/header-search-modal";
import { DynamicAppSidebarDevtools } from "./_components/app-sidebar-devtools.dynamic";
import { AppSidebarNavigation } from "./_components/app-sidebar-main";
import { AppSidebarPages } from "./_components/app-sidebar-pages";
import { AppSidebarPagesSkeleton } from "./_components/app-sidebar-pages-skeleton";
import { NavigationSidebarClose } from "./_components/app-sidebar-provider";
import { AppSidebarSlide } from "./_components/app-sidebar-slide";
import { AppSidebarUser } from "./_components/app-sidebar-user";
import { AppSidebarUserSkeleton } from "./_components/app-sidebar-user-skeleton";

const navigationItems = [
  { icon: <Calendar />, title: "Journal", url: "/journal" },
  { icon: <Compass />, title: "Explore", url: "/explore" },
] satisfies ComponentProps<typeof AppSidebarNavigation>["items"];

export default async function AppSidebar() {
  const owner = await getUser();
  return (
    <Sidebar
      collapsible="icon"
      variant="floating"
      footer={
        <SidebarFooter className="shrink-0 gap-2 px-2 pt-0 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
          <div className="flex min-w-0 items-start group-data-[collapsible=icon]:justify-center">
            <Suspense fallback={<AppSidebarUserSkeleton />}>
              <AppSidebarUser />
            </Suspense>
            <Suspense>
              <SidebarWorkspaceTabs />
            </Suspense>
          </div>
        </SidebarFooter>
      }
      minWidth={`${APP_SIDEBAR_WIDTH_REM_MIN}rem`}
      maxWidth={`${APP_SIDEBAR_WIDTH_REM_MAX}rem`}
    >
      <SidebarHeader className="journl-navigation-header">
        <NavigationSidebarClose />
        <span className="journl-brand mx-auto hidden size-8 group-data-[collapsible=icon]:block">
          <Image
            unoptimized
            width={32}
            height={32}
            className="brand-light"
            src="/brand/mark-light.svg"
            alt="Journl"
          />
          <Image
            unoptimized
            width={32}
            height={32}
            className="brand-dark hidden"
            src="/brand/mark-dark.svg"
            alt="Journl"
          />
          <span
            className="brand-system hidden"
            role="img"
            aria-label="Journl"
          />
        </span>
        <div className="flex min-h-11 items-center group-data-[collapsible=icon]:hidden">
          <Brand className="h-7" />
        </div>
      </SidebarHeader>
      {/* On phones the header has the search, because this sheet is closed. */}
      <div className="journl-navigation-shortcuts hidden min-[701px]:block">
        <HeaderSearchButton
          placement="sidebar"
          trigger={
            <SidebarMenuButton
              aria-label="Search notes"
              aria-keyshortcuts="Control+k Meta+k"
              tooltip="Search"
              className="h-9 text-[13px]"
            >
              <Search />
              <span className="group-data-[collapsible=icon]:sr-only">
                Search
              </span>
              <kbd className="ml-auto hidden font-mono text-[11px] text-muted-foreground group-data-[collapsible=icon]:hidden min-[701px]:inline-flex">
                ⌘ K
              </kbd>
            </SidebarMenuButton>
          }
        />
      </div>
      <AppSidebarSlide>
        <Suspense>
          <SidebarWorkspaceHeading />
        </Suspense>
        <SidebarGroup className="journl-navigation-primary shrink-0">
          <AppSidebarNavigation items={navigationItems} />
        </SidebarGroup>
        <Separator className="journl-navigation-divider" />
        <SidebarGroup
          role="group"
          aria-label="Pages"
          className="journl-navigation-pages min-h-0 flex-1"
        >
          <Suspense fallback={<AppSidebarPagesSkeleton />}>
            <AppSidebarPages key={owner.id} owner={owner.id} />
          </Suspense>
        </SidebarGroup>
      </AppSidebarSlide>
      {env.NODE_ENV === "development" && (
        <>
          <Separator />
          <SidebarFooter data-development-tools>
            <details>
              <summary
                title="Developer Tools"
                className="cursor-pointer list-none px-2 py-1 text-muted-foreground text-xs"
              >
                <span className="group-data-[collapsible=icon]:sr-only">
                  Developer Tools
                </span>
                <Wrench
                  aria-hidden="true"
                  className="hidden size-4 group-data-[collapsible=icon]:inline"
                />
              </summary>
              <Suspense fallback={<Skeleton />}>
                <DynamicAppSidebarDevtools />
              </Suspense>
            </details>
          </SidebarFooter>
        </>
      )}
    </Sidebar>
  );
}
