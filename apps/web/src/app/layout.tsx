import { Toaster } from "@acme/ui/toast";
import { cn } from "@acme/ui/utils";
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { EditorWritesProvider } from "~/components/editor/editor-writes";
import { env } from "~/env";
import { getPublicWebUrl } from "~/lib/public-web-url";

import "~/app/styles.css";

import { BetterAuthProvider } from "../components/auth/better-auth-provider";

const publicWebUrl = getPublicWebUrl();

export const metadata: Metadata = {
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Journl",
  },
  applicationName: "Journl",
  description:
    "Keep a journal, organize pages in folders, and ask questions about your notes.",
  metadataBase: new URL(publicWebUrl),
  openGraph: {
    description:
      "Keep a journal, organize pages in folders, and ask questions about your notes.",
    siteName: "Journl",
    title: "Journl · Notes and journal",
    url: publicWebUrl,
  },
  title: "Journl · Notes and journal",
  twitter: {
    card: "summary_large_image",
    creator: "@journl",
    site: "@journl",
  },
};

export const viewport: Viewport = {
  interactiveWidget: "resizes-content",
  themeColor: [
    { color: "white", media: "(prefers-color-scheme: light)" },
    { color: "black", media: "(prefers-color-scheme: dark)" },
  ],
};

const inter = localFont({
  display: "swap",
  src: "./fonts/inter-variable.ttf",
  variable: "--font-inter",
  weight: "100 900",
});

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={cn(
          "min-h-svh bg-background font-sans text-foreground antialiased",
          inter.variable,
        )}
      >
        {/* Before the page, so that messages sent while it loads are not lost. */}
        <Toaster />
        <BetterAuthProvider
          passwordSignIn={
            env.VERCEL_ENV === "preview" || env.NODE_ENV === "development"
          }
        >
          <EditorWritesProvider>{children}</EditorWritesProvider>
        </BetterAuthProvider>
      </body>
    </html>
  );
}
