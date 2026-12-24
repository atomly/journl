"use client";

import { Button, buttonVariants } from "@acme/ui/button";
import { Calendar } from "@acme/ui/calendar";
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
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronDown,
  Ellipsis,
  FileText,
  Folder,
  XIcon,
} from "lucide-react";
import {
  Fragment,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useAppPreferences } from "~/components/preferences/app-preferences-provider";
import { useIsMobile, useShellReady } from "~/components/ui/use-shell-viewport";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import { localDate } from "~/lib/local-date";
import { useTRPC } from "~/trpc/react";
import Link from "~/workspaces/link";
import {
  useWorkspacePathname,
  useWorkspaceRouter,
} from "~/workspaces/navigation";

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
  journal = false,
}: {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  label: string;
  title: string;
  trigger: React.ReactElement;
  children: React.ReactNode;
  journal?: boolean;
}) {
  const mobile = useIsMobile();
  const ready = useShellReady();
  if (mobile)
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogTrigger render={trigger} aria-label={label} disabled={!ready} />
        <DialogContent
          data-shell-menu
          data-journal-route-menu={journal || undefined}
          data-pages-route-menu={!journal || undefined}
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
        data-journal-route-menu={journal || undefined}
        data-pages-route-menu={!journal || undefined}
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
  const router = useWorkspaceRouter();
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
  const [browseDates, setBrowseDates] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [wideJournal, setWideJournal] = useState(false);
  const headerContent = useRef<HTMLDivElement>(null);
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
  useLayoutEffect(() => {
    const content = headerContent.current;
    if (!journal || !content) return;
    const updateWidth = () => {
      const wide = !mobile && content.clientWidth >= 580;
      setWideJournal(wide);
      if (wide) setOpen(false);
      else setDateOpen(false);
    };
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(content);
    return () => observer.disconnect();
  }, [journal, mobile]);
  const inlineJournal = journal && !mobile && wideJournal;
  const explore =
    pathname.startsWith("/explore") || pathname.startsWith("/graph");
  const account = pathname.startsWith("/account/");
  const subscription = pathname === "/subscription";
  const { preferences, updatePreferences } = useAppPreferences();
  const date = /^\/journal\/(\d{4}-\d{2}-\d{2})$/.exec(pathname)?.[1];
  const navigate = (url: string) => {
    router.push(url);
    closeMenu();
    setDateOpen(false);
  };
  const ancestors = path?.slice(0, -1) ?? [];
  const nameOf = (item: { id: string; name: string | null }) =>
    (item.id === pageId && currentTitle !== null ? currentTitle : item.name) ||
    "Untitled";
  const journalModes = (
    <fieldset className="journal-route-modes">
      <legend className="sr-only">Journal view</legend>
      {(["entries", "timeline"] as const).map((mode) => (
        <Button
          key={mode}
          size="sm"
          variant="ghost"
          aria-pressed={preferences.journalTimelineView === mode}
          onClick={() => {
            updatePreferences({ journalTimelineView: mode });
            navigate("/journal");
          }}
        >
          {mode === "entries" ? "Entries" : "Timeline"}
        </Button>
      ))}
    </fieldset>
  );
  const selectedDate = date ? new Date(`${date}T12:00:00`) : undefined;
  const shortDate = selectedDate?.toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
  });
  const journalCalendar = (
    <Calendar
      key={date}
      className="bg-transparent"
      classNames={{ month: "gap-2" }}
      mode="single"
      captionLayout="dropdown"
      defaultMonth={selectedDate}
      selected={selectedDate}
      onSelect={(value) => {
        if (value) navigate(`/journal/${localDate(value)}`);
      }}
    />
  );
  const todayAction = (
    <Button
      size="sm"
      variant="ghost"
      onClick={() => navigate(`/journal/${localDate(new Date())}`)}
    >
      Today
    </Button>
  );
  const journalActions = (
    <>
      {journalModes}
      <div className="journal-route-dates">
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={browseDates}
          onClick={() => setBrowseDates((value) => !value)}
        >
          <CalendarDays aria-hidden="true" />
          Browse dates / history
          <ChevronDown aria-hidden="true" />
        </Button>
        {todayAction}
      </div>
      {browseDates && journalCalendar}
    </>
  );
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
  if (journal && !inlineJournal) {
    current = (
      <RouteDisclosure
        open={open}
        onOpenChange={setOpen}
        label="Journal route menu"
        title="Journal"
        journal
        trigger={crumbTrigger(
          !shortDate ? "Journal" : mobile ? shortDate : `Journal, ${shortDate}`,
        )}
      >
        {journalActions}
      </RouteDisclosure>
    );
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
        {journal ? "Journal" : explore ? "Explore" : "Pages"}
      </span>
    );
  }
  return (
    <div
      ref={headerContent}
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
        {date && (
          <Link
            href="/journal"
            className={cn(
              buttonVariants({ size: "icon", variant: "ghost" }),
              "max-[701px]:hidden",
            )}
            data-journal-back
            aria-label="Back to Journal"
            title="Back to Journal"
          >
            <ArrowLeft aria-hidden="true" />
          </Link>
        )}
        {inlineJournal && (
          <div className="journal-header-controls flex items-center gap-2">
            {journalModes}
            <RouteDisclosure
              open={dateOpen}
              onOpenChange={setDateOpen}
              label="Browse journal dates"
              title="Journal dates"
              journal
              trigger={
                <Button
                  size="sm"
                  variant="outline"
                  title={selectedDate?.toLocaleDateString("en-US", {
                    dateStyle: "long",
                  })}
                >
                  <CalendarDays aria-hidden="true" />
                  {shortDate ?? "Browse dates"}
                  <ChevronDown aria-hidden="true" />
                </Button>
              }
            >
              {journalCalendar}
              <div className="journal-route-dates self-end">{todayAction}</div>
            </RouteDisclosure>
          </div>
        )}
        {actions}
      </div>
    </div>
  );
}
