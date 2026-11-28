import Link from "next/link";
import type { ReactNode } from "react";
import { Brand } from "~/components/brand";

export default function PolicyLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-10 sm:py-16">
      <header className="flex flex-wrap items-center justify-between gap-4 border-border border-b pb-6">
        <Link aria-label="Journl home" href="/">
          <Brand className="h-8" />
        </Link>
        <nav
          aria-label="Policies"
          className="flex flex-wrap gap-x-5 gap-y-2 text-sm"
        >
          <Link className="underline underline-offset-4" href="/privacy">
            Privacy Policy
          </Link>
          <Link className="underline underline-offset-4" href="/terms">
            Terms of Service
          </Link>
        </nav>
      </header>
      <article className="mt-8 flex flex-col gap-6 text-sm leading-relaxed [&_h1]:font-semibold [&_h1]:text-3xl [&_h2]:mb-2 [&_h2]:font-semibold [&_h2]:text-lg">
        {children}
        <section>
          <h2>Contact Journl</h2>
          <p>
            Email{" "}
            <a
              className="underline underline-offset-4"
              href="mailto:atomlysoftware@gmail.com"
            >
              atomlysoftware@gmail.com
            </a>
            .
          </p>
        </section>
      </article>
    </main>
  );
}
