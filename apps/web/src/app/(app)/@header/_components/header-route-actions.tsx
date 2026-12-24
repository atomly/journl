"use client";

import { Button, buttonVariants } from "@acme/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@acme/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@acme/ui/popover";
import { Surface } from "@acme/ui/surface";
import { cn } from "@acme/ui/utils";
import { useQuery } from "@tanstack/react-query";
import {
  Check,
  ChevronDown,
  Ellipsis,
  FileText,
  Folder,
  XIcon,
} from "lucide-react";
import { Fragment, useState, useSyncExternalStore } from "react";
import {
  JournalCrumbs,
  JournalHeaderActions,
} from "~/app/(app)/journal/_components/journal-header";
import { useIsMobile, useShellReady } from "~/components/ui/use-shell-viewport";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import { useTRPC } from "~/trpc/react";
import Link from "~/workspaces/link";
import { useWorkspacePathname } from "~/workspaces/navigation";

function CrumbSeparator({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("journl-crumb-separator", className)}>
      /
    </span>
  );
}

function RouteDisclosure({
  open,
  onOpenChange,
  label,
  title,
  trigger,
  children,
}: {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  label: string;
  title: string;
  trigger: React.ReactElement;
  children: React.ReactNode;
}) {
  const mobile = useIsMobile();
  const ready = useShellReady();
  if (mobile)
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogTrigger render={trigger} aria-label={label} disabled={!ready} />
        <DialogContent
          data-shell-menu
          data-pages-route-menu
          className="flex max-h-[65dvh] translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden p-0"
        >
          <Surface
            material="glass"
            data-route-menu-heading
            className="flex min-h-[70px] shrink-0 items-center rounded-none border-x-0 border-t-0 p-4 pr-16"
          >
            <DialogHeader className="text-left">
              <DialogTitle>{title}</DialogTitle>
            </DialogHeader>
          </Surface>
          <div className="journl-route-menu flex min-h-0 flex-col gap-1 overflow-auto p-4">
            {children}
          </div>
        </DialogContent>
      </Dialog>
    );
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger render={trigger} aria-label={label} disabled={!ready} />
      <PopoverContent
        align="start"
        data-shell-route-popover
        data-pages-route-menu
        className="max-h-[min(65dvh,var(--available-height,65dvh))] gap-0 overflow-hidden rounded-[20px] p-0"
      >
        <Surface
          material="glass"
          data-route-menu-heading
          className="flex min-h-[70px] shrink-0 items-center justify-between gap-3 rounded-none border-x-0 border-t-0 px-4 py-3"
        >
          <PopoverTitle className="font-semibold text-base">
            {title}
          </PopoverTitle>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close route menu"
            className="size-11 shrink-0 [&>svg]:size-5"
            data-route-menu-close
            onClick={() => onOpenChange(false)}
          >
            <XIcon />
          </Button>
        </Surface>
        <div className="journl-route-menu flex min-h-0 flex-col gap-1 overflow-auto p-4 [&>button]:min-h-11">
          {children}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** One line that says where you are, plus the actions that belong there. */
export function HeaderRouteActions({
  workspace,
  actions,
}: {
  workspace?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const pathname = useWorkspacePathname();
  const trpc = useTRPC();
  const agent = useJournlAgent();
  const currentTitle = useSyncExternalStore(
    agent.subscribe,
    () => {
      const view = agent.getView();
      return view.name === "page" && agent.getEditors().has(`page:${view.id}`)
        ? view.title
        : null;
    },
    () => null,
  );
  const mobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const closeMenu = () => setOpen(false);
  const pageId = /^\/pages\/([^/]+)$/.exec(pathname)?.[1];
  const folderId = /^\/folders\/([^/]+)$/.exec(pathname)?.[1];
  const { data: path } = useQuery({
    ...trpc.tree.getAncestorPath.queryOptions({
      folder_id: folderId,
      page_id: pageId,
    }),
    enabled: Boolean(pageId || folderId),
  });
  const journal = pathname.startsWith("/journal");
  const explore =
    pathname.startsWith("/explore") || pathname.startsWith("/graph");
  const account = pathname.startsWith("/account/");
  const subscription = pathname === "/subscription";
  const ancestors = path?.slice(0, -1) ?? [];
  const nameOf = (item: { id: string; name: string | null }) =>
    (item.id === pageId && currentTitle !== null ? currentTitle : item.name) ||
    "Untitled";
  const pathMenu = path?.map((item) => {
    const active = item.id === (pageId ?? folderId);
    const Icon = item.node_type === "page" ? FileText : Folder;
    return (
      <Link
        key={item.node_id}
        onClick={closeMenu}
        aria-current={active ? "page" : undefined}
        className={cn(
          buttonVariants({ size: "sm", variant: "ghost" }),
          "h-auto min-h-9 pointer-coarse:min-h-11 w-full justify-start gap-2.5 whitespace-normal px-2.5 py-1.5 text-left aria-[current=page]:bg-secondary aria-[current=page]:font-semibold",
        )}
        href={
          item.node_type === "page"
            ? `/pages/${item.id}`
            : `/folders/${item.id}`
        }
      >
        <Icon aria-hidden="true" className="text-muted-foreground" />
        <span className="wrap-anywhere min-w-0 flex-1">{nameOf(item)}</span>
        {active && (
          <Check aria-hidden="true" className="text-muted-foreground" />
        )}
      </Link>
    );
  });
  const crumbTrigger = (text: string) => (
    <Button
      variant="ghost"
      className="journl-crumb-current h-8 min-w-0 shrink gap-1.5 rounded-lg px-1.5 text-[13px] max-[701px]:h-11"
    >
      <span className="truncate">{text}</span>
      <ChevronDown className="size-3.5 text-muted-foreground" />
    </Button>
  );
  let current: React.ReactNode;
  if (journal) {
    current = <JournalCrumbs />;
  } else if (pageId || folderId) {
    const here = path?.at(-1);
    const name = here ? nameOf(here) : currentTitle || "";
    const nested = ancestors.length > 0;
    // Two folders fit in the line. Phones and deeper paths open a menu.
    const inMenu = mobile ? 0 : ancestors.length > 2 ? 1 : 2;
    current =
      mobile && nested ? (
        <RouteDisclosure
          open={open}
          onOpenChange={setOpen}
          label={`${name}, show path`}
          title="Path"
          trigger={crumbTrigger(name)}
        >
          {pathMenu}
        </RouteDisclosure>
      ) : (
        <>
          {ancestors.length > 2 && !mobile && (
            <>
              <RouteDisclosure
                open={open}
                onOpenChange={setOpen}
                label="Show path"
                title="Path"
                trigger={
                  <Button
                    variant="ghost"
                    className="size-8 shrink-0 rounded-lg p-0 text-muted-foreground"
                  >
                    <Ellipsis />
                  </Button>
                }
              >
                {pathMenu}
              </RouteDisclosure>
              <CrumbSeparator />
            </>
          )}
          {ancestors.slice(-inMenu).map((item) => (
            <Fragment key={item.node_id}>
              <Link
                href={`/folders/${item.id}`}
                className="min-w-8 shrink-[3] truncate rounded-sm text-muted-foreground hover:text-foreground"
              >
                {nameOf(item)}
              </Link>
              <CrumbSeparator />
            </Fragment>
          ))}
          <span className="min-w-0 truncate font-medium">{name}</span>
        </>
      );
  } else if (account || subscription) {
    current = (
      <>
        <span className="shrink-0 text-muted-foreground max-[701px]:hidden">
          Account & plan
        </span>
        <CrumbSeparator className="max-[701px]:hidden" />
        <span className="min-w-0 truncate font-medium">
          {subscription
            ? "Subscription"
            : pathname === "/account/security"
              ? "Security"
              : "Settings"}
        </span>
      </>
    );
  } else {
    current = (
      <span className="min-w-0 truncate font-medium">
        {explore ? "Explore" : "Pages"}
      </span>
    );
  }
  return (
    <div
      data-page-header={pageId ? "" : undefined}
      className="flex min-w-0 flex-1 items-center gap-2"
    >
      <div
        data-slot="header-crumbs"
        className="flex min-w-0 flex-1 items-center gap-2 text-[13px] max-[701px]:gap-1 min-[701px]:pl-1.5"
      >
        {workspace}
        {current}
      </div>
      <div
        data-slot="header-actions"
        className="flex shrink-0 items-center gap-0 min-[701px]:gap-2"
      >
        {journal && <JournalHeaderActions />}
        {actions}
      </div>
    </div>
  );
}
