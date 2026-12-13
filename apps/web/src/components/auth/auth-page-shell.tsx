import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { type ReactNode, ViewTransition } from "react";

export function AuthPageShell({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-svh w-full grid-rows-[auto_1fr] gap-3 p-3 md:grid-cols-2 md:grid-rows-1 md:gap-8 md:p-8">
      <div className="flex flex-col gap-8 px-3 py-4 md:px-8 md:py-8">
        <div
          className="inline-flex h-10 w-fit items-center gap-2.5"
          role="img"
          aria-label="Journl"
        >
          <ViewTransition
            name="public-logo-mark"
            default="none"
            share="public-logo"
          >
            <span className="public-logo-mark size-10" />
          </ViewTransition>
          <ViewTransition
            name="public-logo-wordmark"
            default="none"
            share="public-logo"
          >
            <span className="public-logo-wordmark aspect-[154.668/64] h-full" />
          </ViewTransition>
        </div>
        <div className="my-auto hidden max-w-md md:block">
          <p className="text-balance font-semibold text-5xl tracking-tight lg:text-6xl">
            Your notes and journal
          </p>
          <p className="mt-8 max-w-xs text-lg text-muted-foreground">
            Sign in to open your notebook. If you’re new to Journl, you’ll need
            an invite code to create an account.
          </p>
        </div>
      </div>
      <section className="flex min-w-0 flex-col items-center rounded-3xl border bg-card px-2 py-4 text-card-foreground md:justify-center md:p-8">
        <div className="w-full max-w-[432px] [&>[data-slot=card]]:max-w-none">
          <Link
            href="/"
            prefetch={true}
            className="inline-flex min-h-11 items-center gap-2 rounded-md px-2 text-muted-foreground text-sm hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-4"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to home
          </Link>
          {children}
        </div>
      </section>
    </main>
  );
}
