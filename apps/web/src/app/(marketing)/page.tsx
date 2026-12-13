import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ViewTransition } from "react";
import { withoutAuth } from "~/app/_guards/page-guards";
import { Brand } from "~/components/brand";
import { getPublicWebUrl } from "~/lib/public-web-url";
import { MarketingHeroInk } from "./marketing-hero-ink";
import { MarketingThemeToggle } from "./marketing-theme-toggle";

const publicWebUrl = getPublicWebUrl();

const title = "Journl · A notebook for everyday life";
const description =
  "Keep a journal, save recipes, and track projects in Journl. Search your notes or ask a question and open the page behind the answer.";

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
  },
  description,
  keywords: [
    "notes app",
    "personal knowledge base",
    "organize notes",
    "project notes",
    "recipes and references",
  ],
  metadataBase: new URL(publicWebUrl),
  openGraph: {
    description,
    images: [
      {
        alt: "Journl",
        height: 630,
        url: "/acme-icon.svg",
        width: 1200,
      },
    ],
    siteName: "Journl",
    title,
    type: "website",
    url: publicWebUrl,
  },
  robots: {
    follow: true,
    index: true,
  },
  title,
  twitter: {
    card: "summary_large_image",
    description,
    images: ["/acme-icon.svg"],
    title,
  },
};

/** Approved outlined 1.7px-stroke family used by the marketing plates. */
function LandingIcon({ d }: { d: string }) {
  return (
    <svg
      aria-hidden="true"
      className="icon"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.7"
      viewBox="0 0 24 24"
    >
      <path d={d} />
    </svg>
  );
}

const arrowPath = "M5 12h14M13 6l6 6-6 6";
const chatPath = "M4 4h16v13H9l-5 4z";
const folderPath = "M3 6h7l2 3h9v11H3z";
const pagePath = "M6 3h12v18H6zM9 8h6M9 12h6";
const explorePath = "M5 5l14 5-9 9z";

/**
 * All pages in the current workspace, captured with demo data.
 * Match the theme and viewport without cropping the application.
 */
function LibraryHero() {
  return (
    <>
      <Image
        alt="Journl All pages workspace with sample notes"
        className="canonical-hero canonical-hero-desktop canonical-hero-light"
        height={1000}
        src="/marketing/library-light.webp"
        unoptimized
        width={1440}
      />
      <Image
        alt="Journl All pages workspace with sample notes"
        className="canonical-hero canonical-hero-desktop canonical-hero-dark"
        height={1000}
        loading="lazy"
        src="/marketing/library-dark.webp"
        unoptimized
        width={1440}
      />
      <Image
        alt="Journl All pages workspace with sample notes"
        className="canonical-hero canonical-hero-mobile canonical-hero-light"
        height={844}
        loading="lazy"
        src="/marketing/library-light-mobile.webp"
        unoptimized
        width={390}
      />
      <Image
        alt="Journl All pages workspace with sample notes"
        className="canonical-hero canonical-hero-mobile canonical-hero-dark"
        height={844}
        loading="lazy"
        src="/marketing/library-dark-mobile.webp"
        unoptimized
        width={390}
      />
    </>
  );
}

const useCases = [
  {
    copy: "Which herbs did well in the shade? Jot down what grew where so you’ll know what to plant next spring.",
    example: "Projects / Small balcony garden",
    icon: folderPath,
    no: "01",
    title: "Plan a balcony garden",
  },
  {
    copy: "Save the recipe, then add a note about what you changed. Half a lemon was plenty.",
    example: "Recipes / Lemon & herb lentils",
    icon: pagePath,
    no: "02",
    title: "Remember how you made dinner",
  },
  {
    copy: "Before you throw away the seed packet, copy the sowing dates into a page and link it to your garden plan.",
    example: "References / Seed packet notes",
    icon: explorePath,
    no: "03",
    title: "Keep the planting instructions",
  },
];

export default withoutAuth(function RootPage() {
  return (
    <main className="marketing">
      <nav aria-label="Public navigation" className="marketing-nav">
        <ViewTransition
          name="public-logo-wordmark"
          default="none"
          share="public-logo"
        >
          <span
            aria-label="Journl"
            className="public-logo-wordmark aspect-[154.668/64] h-8 shrink-0"
            role="img"
          />
        </ViewTransition>
        <div className="public-actions">
          <Link className="btn sign-in" href="/auth/sign-in" prefetch={true}>
            Sign in
          </Link>
          <Link className="btn primary" href="/invite" prefetch={true}>
            Get started <LandingIcon d={arrowPath} />
          </Link>
          <MarketingThemeToggle />
        </div>
      </nav>

      <div className="marketing-hero">
        <MarketingHeroInk />
        <section className="hero-new">
          <div>
            <ViewTransition
              name="public-logo-mark"
              default="none"
              share="public-logo"
            >
              <div
                className="public-logo-mark marketing-hero-mark"
                aria-hidden="true"
              />
            </ViewTransition>
            <h1>A notebook for everyday life</h1>
          </div>
          <div className="hero-description">
            <p>
              Keep a journal, save recipes, or plan a project. When you forget a
              detail, search your notes or ask Journl.
            </p>
            <Link className="btn primary" href="/invite" prefetch={true}>
              Enter invite code <LandingIcon d={arrowPath} />
            </Link>
            <small>
              Already have an account?{" "}
              <Link className="sign-in" href="/auth/sign-in" prefetch={true}>
                Sign in
              </Link>
            </small>
          </div>
        </section>

        <section
          aria-label="Example Journl library"
          className="product-frame"
          id="capture"
        >
          <LibraryHero />
        </section>
      </div>

      <section className="organization" id="connect">
        <div>
          <h2>What goes in a notebook?</h2>
          <p className="body-copy">
            Write a dated entry in your journal or start a page you can keep
            updating. Group pages in folders and link them to each other.
          </p>
        </div>
        <div className="use-cases">
          {useCases.map(({ copy, example, icon, no, title }) => (
            <article className="use-case" key={no}>
              <span className="case-no">{no}</span>
              <div>
                <h3>{title}</h3>
                <p>{copy}</p>
                <span className="example">
                  <LandingIcon d={icon} />
                  {example}
                </span>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="context-section" id="rediscover">
        <div className="context-copy">
          <h2>Ask about your notes</h2>
          <p>
            Can’t remember where you wrote something down? Ask Journl in your
            own words. Follow the link in the answer to read the original note.
          </p>
        </div>
        <div className="context-card">
          <header>
            <LandingIcon d={chatPath} />
            Ask Journl
          </header>
          <div className="context-answer">
            <p className="context-question">
              How much lemon did I use in the lentils last time?
            </p>
            <p>You used half a lemon instead of a whole one.</p>
            <span className="source-example">1 · Lemon &amp; herb lentils</span>
          </div>
          <small>Example conversation</small>
        </div>
      </section>

      <section className="marketing-end">
        <h2>Have an invitation?</h2>
        <p>Use your code to create a Journl account.</p>
        <div className="public-actions">
          <Link className="btn primary" href="/invite" prefetch={true}>
            Get started <LandingIcon d={arrowPath} />
          </Link>
          <Link className="btn sign-in" href="/auth/sign-in" prefetch={true}>
            Sign in
          </Link>
        </div>
      </section>

      <footer className="marketing-footer">
        <Link aria-label="Journl home" className="brand" href="/">
          <Brand className="h-8" />
        </Link>
        <nav aria-label="Footer">
          <a href="#capture">All pages</a>
          <a href="#connect">Examples</a>
          <a href="#rediscover">Ask Journl</a>
          <Link href="/privacy">Privacy Policy</Link>
          <Link href="/terms">Terms of Service</Link>
          <Link className="sign-in" href="/auth/sign-in" prefetch={true}>
            Sign in
          </Link>
        </nav>
        <span className="copyright">
          © {new Date().getUTCFullYear()} Journl. All rights reserved.
        </span>
      </footer>
    </main>
  );
});
