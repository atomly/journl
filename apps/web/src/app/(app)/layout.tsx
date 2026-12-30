import { withAuth } from "~/app/_guards/page-guards";
import { getUser } from "~/auth/server";
import { SidebarInset } from "~/components/ui/sidebar";
import { getAppPreferences } from "~/preferences/get-preferences";
import { getWorkspaces } from "~/workspaces/routes";
import "./styles.css";
import "./journal/journal.css";
import { AppLayoutProvider } from "../_components/app-layout-provider";
import { AppProviders } from "../_components/app-providers";
import { AppSidebarProvider } from "./@appSidebar/_components/app-sidebar-provider";
import { ChatSidebarProvider } from "./@chatSidebar/_components/chat-sidebar-provider";
import ChatSidebarTrigger from "./@chatSidebar/_components/chat-sidebar-trigger";
import { getBillingOffer } from "./@header/_components/get-billing-offer";
import { AppContainer } from "./_components/app-container";
import { AppProgressBar } from "./_components/app-progress-bar";

async function AppLayout({
  children,
  appSidebar,
  chatDrawer,
  chatSidebar,
  header,
}: LayoutProps<"/">) {
  void getBillingOffer();
  const [preferences, owner, workspaces] = await Promise.all([
    getAppPreferences(),
    getUser(),
    getWorkspaces(),
  ]);

  return (
    <AppProviders
      key={owner.id}
      initialPreferences={preferences}
      owner={owner.id}
      workspaces={workspaces}
    >
      <AppProgressBar className="fixed top-0 left-0 z-4 h-1 w-full" />
      <AppSidebarProvider owner={owner.id}>
        {appSidebar}
        <SidebarInset className="flex max-h-dvh min-w-0 flex-col gap-y-4">
          <AppLayoutProvider>
            {header}
            <ChatSidebarProvider
              data-shell-panels
              className="relative min-h-0 flex-1"
            >
              <div
                data-shell-content-stage
                className="relative flex min-h-0 min-w-0 flex-1"
              >
                <AppContainer className="min-h-0 min-w-54 flex-1 overflow-auto [--app-header-offset:0px]">
                  {children}
                </AppContainer>
                <ChatSidebarTrigger className="absolute right-[calc(16px+env(safe-area-inset-right,0px))] bottom-[calc(16px+env(safe-area-inset-bottom,0px))] z-3 hidden min-[701px]:flex" />
              </div>
              {chatSidebar}
              {chatDrawer}
            </ChatSidebarProvider>
          </AppLayoutProvider>
        </SidebarInset>
      </AppSidebarProvider>
    </AppProviders>
  );
}

export default withAuth(AppLayout);
