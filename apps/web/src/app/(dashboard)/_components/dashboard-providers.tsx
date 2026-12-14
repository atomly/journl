"use client";

import { ThemeProvider } from "next-themes";
import { EditorOwnerProvider } from "~/components/editor/editor-writes";
import { TRPCReactProvider } from "~/trpc/react";
import { BetterAuthProvider } from "../../../components/auth/better-auth-provider";

export function DashboardProviders({
  children,
  owner,
}: {
  children: React.ReactNode;
  owner?: string;
}) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <TRPCReactProvider owner={owner}>
        <BetterAuthProvider>
          {owner ? (
            <EditorOwnerProvider owner={owner}>{children}</EditorOwnerProvider>
          ) : (
            children
          )}
        </BetterAuthProvider>
      </TRPCReactProvider>
    </ThemeProvider>
  );
}
