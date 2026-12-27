"use client";

import { Button, buttonVariants } from "@acme/ui/button";
import Link from "next/link";
import { useEffect } from "react";
import { useWorkspaceId } from "~/workspaces/workspace-scope";
import { DocumentProblem } from "./document-problem";

type LoadErrorProps = {
  error: unknown;
  /** Loads the route again. */
  retry(): void;
  title: string;
};

/** What the `error.tsx` of a route with notes shows. */
export function LoadError({ error, retry, title }: LoadErrorProps) {
  const workspaceId = useWorkspaceId();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex h-full">
      <DocumentProblem
        title={title}
        description="Your writing is safe. Check your connection and try again."
      >
        <Button onClick={retry}>Try again</Button>
        <Link
          href={`/w/${workspaceId}/journal`}
          className={buttonVariants({ variant: "outline" })}
        >
          Go to the journal
        </Link>
      </DocumentProblem>
    </div>
  );
}
