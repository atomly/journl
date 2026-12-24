"use client";

import { DrawerProvider } from "@acme/ui/drawer";
import { ThemeProvider } from "next-themes";
import { type ContextType, useState } from "react";
import { JournalProvider } from "~/app/(app)/journal/_components/journal-provider";
import { recheckSession } from "~/auth/recheck-session";
import { ErrorToaster } from "~/components/auth/error-toaster";
import { SessionGuard } from "~/components/auth/session-guard";
import { ChatPresentationProvider } from "~/components/chat/chat-presentation";
import { DocumentSaves } from "~/components/editor/document-saves";
import { EditorOwnerProvider } from "~/components/editor/editor-writes";
import { AppEventProvider } from "~/components/events/app-event-context";
import { AppPreferencesProvider } from "~/components/preferences/app-preferences-provider";
import { JournlAgentProvider } from "~/hooks/use-journl-agent";
import { JournlChatProvider } from "~/hooks/use-journl-chat";
import type { AppPreferences } from "~/preferences/app-preferences";
import { TRPCReactProvider } from "~/trpc/react";
import { useWorkspaceId } from "~/workspaces/navigation";
import { LoadedWorkspaces } from "~/workspaces/use-workspaces";

type AppProvidersProps = {
  children: React.ReactNode;
  owner: string;
  initialPreferences: AppPreferences;
  workspaces: ContextType<typeof LoadedWorkspaces>;
};

export function AppProviders({
  children,
  owner,
  initialPreferences,
  workspaces,
}: AppProvidersProps) {
  const routeId = useWorkspaceId();
  // Account routes have no workspace segment. Keep this tab's sidebar and
  // query client mounted so the closing mobile sheet can restore focus.
  const [previous, setPrevious] = useState({ id: routeId, owner });
  if (previous.owner !== owner || (routeId && routeId !== previous.id))
    setPrevious({ id: routeId, owner });
  const workspaceId = routeId || (previous.owner === owner ? previous.id : "");
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
      <EditorOwnerProvider owner={owner}>
        <AppEventProvider>
          <TRPCReactProvider
            key={owner}
            workspaceId={workspaceId}
            onUnauthorized={recheckSession}
            owner={owner}
          >
            <LoadedWorkspaces value={workspaces}>
              <ErrorToaster />
              <DocumentSaves />
              <AppPreferencesProvider initialPreferences={initialPreferences}>
                <JournalProvider>
                  <DrawerProvider>
                    <JournlAgentProvider>
                      <JournlChatProvider
                        owner={owner}
                        transport={{
                          api: "/api/ai/journl-agent",
                        }}
                        messages={[]}
                      >
                        <ChatPresentationProvider>
                          <SessionGuard owner={owner} />
                          {children}
                        </ChatPresentationProvider>
                      </JournlChatProvider>
                    </JournlAgentProvider>
                  </DrawerProvider>
                </JournalProvider>
              </AppPreferencesProvider>
            </LoadedWorkspaces>
          </TRPCReactProvider>
        </AppEventProvider>
      </EditorOwnerProvider>
    </ThemeProvider>
  );
}
