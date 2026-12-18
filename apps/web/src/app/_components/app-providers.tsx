"use client";

import { DrawerProvider } from "@acme/ui/drawer";
import { ThemeProvider } from "next-themes";
import { ErrorToaster } from "~/components/auth/error-toaster";
import { recheckSession, SessionGuard } from "~/components/auth/session-guard";
import { ChatPresentationProvider } from "~/components/chat/chat-presentation";
import { EditorOwnerProvider } from "~/components/editor/editor-writes";
import { AppEventProvider } from "~/components/events/app-event-context";
import { AppPreferencesProvider } from "~/components/preferences/app-preferences-provider";
import { JournlAgentProvider } from "~/hooks/use-journl-agent";
import { JournlChatProvider } from "~/hooks/use-journl-chat";
import type { AppPreferences } from "~/preferences/app-preferences";
import { TRPCReactProvider } from "~/trpc/react";

type AppProvidersProps = {
  children: React.ReactNode;
  owner: { id: string; email: string };
  initialPreferences: AppPreferences;
};

export function AppProviders({
  children,
  owner,
  initialPreferences,
}: AppProvidersProps) {
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
      <EditorOwnerProvider owner={owner.id}>
        <AppEventProvider>
          <TRPCReactProvider
            key={owner.id}
            onUnauthorized={recheckSession}
            owner={owner.id}
          >
            <ErrorToaster />
            <AppPreferencesProvider initialPreferences={initialPreferences}>
              <DrawerProvider>
                <JournlAgentProvider>
                  <JournlChatProvider
                    owner={owner.id}
                    transport={{
                      api: "/api/ai/journl-agent",
                    }}
                    messages={[]}
                  >
                    <ChatPresentationProvider>
                      <SessionGuard email={owner.email} owner={owner.id} />
                      {children}
                    </ChatPresentationProvider>
                  </JournlChatProvider>
                </JournlAgentProvider>
              </DrawerProvider>
            </AppPreferencesProvider>
          </TRPCReactProvider>
        </AppEventProvider>
      </EditorOwnerProvider>
    </ThemeProvider>
  );
}
