"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { linkPrefetch, useWorkspaceId, workspacePath } from "./navigation";

export default function WorkspaceLink({
  href,
  ...props
}: ComponentProps<typeof Link>) {
  const id = useWorkspaceId();
  return (
    <Link
      prefetch={typeof href === "string" ? linkPrefetch(href) : undefined}
      {...props}
      href={typeof href === "string" ? workspacePath(href, id) : href}
    />
  );
}
