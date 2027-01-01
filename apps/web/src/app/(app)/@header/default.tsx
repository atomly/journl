import { SaveStatus } from "~/components/editor/save-status";
import { HeaderWorkspace } from "~/workspaces/workspace-navigation";
import { NavigationSheetTrigger } from "../@appSidebar/_components/navigation-sheet";
import { AppHeader } from "./_components/app-header";
import { HeaderRouteActions } from "./_components/header-route-actions";
import { HeaderSearchButton } from "./_components/header-search-modal";
import { HeaderSubscriptionButton } from "./_components/header-subscription-button";

export default function JournalHeader() {
  return (
    <AppHeader className="flex shrink-0 items-center gap-2">
      <div className="flex h-full min-w-0 flex-1 items-center gap-1 rounded-xl border border-glass-edge bg-glass-header p-1 shadow-glass min-[701px]:gap-2 min-[701px]:p-3">
        <NavigationSheetTrigger />
        <HeaderRouteActions
          // Without `Suspense` around the parts. React sends the content of a
          // boundary later on a page of this size, and that moves the others.
          workspace={<HeaderWorkspace />}
          actions={
            <>
              <HeaderSubscriptionButton />
              <SaveStatus />
              <HeaderSearchButton placement="header" />
            </>
          }
        />
      </div>
    </AppHeader>
  );
}
