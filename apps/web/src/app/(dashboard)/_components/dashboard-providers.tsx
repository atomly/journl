"use client";

import { ThemeProvider } from "next-themes";
import { SignOutProvider } from "~/components/editor/sign-out";
import { WritingProvider } from "~/components/editor/writing-provider";
import { TRPCReactProvider } from "~/trpc/react";
import { BetterAuthProvider } from "../../../components/auth/better-auth-provider";

export function DashboardProviders({
  children,
  owner,
}: {
  children: React.ReactNode;
  owner?: string;
}) {
  const content = <BetterAuthProvider>{children}</BetterAuthProvider>;
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <TRPCReactProvider owner={owner}>
        {owner ? (
          <WritingProvider account={owner}>
            {/* Outside, because the account settings sign out too. */}
            <SignOutProvider>{content}</SignOutProvider>
          </WritingProvider>
        ) : (
          content
        )}
      </TRPCReactProvider>
    </ThemeProvider>
  );
}
