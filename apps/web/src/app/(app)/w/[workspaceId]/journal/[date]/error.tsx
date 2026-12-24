"use client";
import { buttonVariants } from "@acme/ui/button";
import { cn } from "cn";

// Error boundaries must be Client Components

import { useEffect } from "react";
import Link from "~/workspaces/link";

export default function JournalEntryError({
  error,
}: {
  error: Error & { digest?: string };
}) {
  useEffect(() => {
    // Log the error to an error reporting service
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex h-full max-w-4xl flex-col items-center justify-center gap-y-4 px-4 py-8 text-center md:px-8">
      <h2 className="font-bold text-2xl">Sorry, something went wrong.</h2>
      <Link
        href="/journal"
        className={cn(buttonVariants({ size: "default", variant: "default" }))}
      >
        Go back to your Journal
      </Link>
    </div>
  );
}
