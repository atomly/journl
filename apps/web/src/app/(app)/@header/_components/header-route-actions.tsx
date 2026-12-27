"use client";

import { useParams, usePathname } from "next/navigation";
import type { ReactNode } from "react";
import {
  JournalCrumbs,
  JournalHeaderActions,
} from "~/app/(app)/journal/_components/journal-header";
import { CrumbSeparator } from "~/components/ui/crumb-separator";
import { CurrentCrumb } from "./header-crumbs";
import { TreeCrumbs } from "./tree-crumbs";

function AccountCrumbs({ name }: { name: string }) {
  return (
    <>
      <span className="shrink-0 text-muted-foreground max-[701px]:hidden">
        Account & plan
      </span>
      <CrumbSeparator className="max-[701px]:hidden" />
      <CurrentCrumb>{name}</CurrentCrumb>
    </>
  );
}

/** One line that says where you are, plus the actions that belong there. */
export function HeaderRouteActions({
  workspace,
  actions,
}: {
  workspace?: ReactNode;
  actions?: ReactNode;
}) {
  const { workspaceId, folderId, pageId } = useParams<{
    workspaceId?: string;
    folderId?: string;
    pageId?: string;
  }>();
  const pathname = usePathname();
  const section = workspaceId ? pathname.split("/")[3] : undefined;
  const journal = section === "journal";

  const crumbs = () => {
    if (pageId || folderId)
      return (
        <TreeCrumbs
          key={pageId ?? folderId}
          pageId={pageId}
          folderId={folderId}
        />
      );
    if (journal) return <JournalCrumbs />;
    if (section)
      return (
        <CurrentCrumb>
          {section === "explore" ? "Explore" : "Pages"}
        </CurrentCrumb>
      );
    if (pathname === "/subscription")
      return <AccountCrumbs name="Subscription" />;
    return (
      <AccountCrumbs
        name={pathname === "/account/security" ? "Security" : "Settings"}
      />
    );
  };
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
        {crumbs()}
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
