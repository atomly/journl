"use client";

import { DrawerProvider } from "@acme/ui/drawer";
import { useParams } from "next/navigation";
import { ThemeProvider } from "next-themes";
import { type ContextType, useState } from "react";
import { JournalProvider } from "~/app/(app)/journal/_components/journal-provider";
import { recheckSession } from "~/auth/recheck-session";
import { ErrorToaster } from "~/components/auth/error-toaster";
import { SessionGuard } from "~/components/auth/session-guard";
import { ChatPresentationProvider } from "~/components/chat/chat-presentation";
import { DocumentSaves } from "~/components/editor/document-saves";
import { SignOutProvider } from "~/components/editor/sign-out";
import { WritingProvider } from "~/components/editor/writing-provider";
import { AppEventProvider } from "~/components/events/app-event-context";
import { AppPreferencesProvider } from "~/components/preferences/app-preferences-provider";
import { JournlAgentProvider } from "~/hooks/use-journl-agent";
import { JournlChatProvider } from "~/hooks/use-journl-chat";
import type { AppPreferences } from "~/preferences/app-preferences";
import { TRPCReactProvider } from "~/trpc/react";
import { lastUsedWorkspace } from "~/workspaces/last-used-workspace";
import { LoadedWorkspaces } from "~/workspaces/use-workspaces";
import { WorkspaceScope } from "~/workspaces/workspace-scope";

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
  const { workspaceId: open } = useParams<{ workspaceId?: string }>();
  // Account pages name no workspace. They keep the one this tab had open.
  const [last, setLast] = useState(() => lastUsedWorkspace(workspaces).id);
  if (open && open !== last) setLast(open);
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
      <WritingProvider account={owner}>
        <SignOutProvider>
          <AppEventProvider>
            <TRPCReactProvider
              key={owner}
              onUnauthorized={recheckSession}
              owner={owner}
            >
              <WorkspaceScope id={open ?? last}>
                <LoadedWorkspaces value={workspaces}>
                  <ErrorToaster />
                  <DocumentSaves />
                  <AppPreferencesProvider
                    initialPreferences={initialPreferences}
                  >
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
              </WorkspaceScope>
            </TRPCReactProvider>
          </AppEventProvider>
        </SignOutProvider>
      </WritingProvider>
    </ThemeProvider>
  );
}
