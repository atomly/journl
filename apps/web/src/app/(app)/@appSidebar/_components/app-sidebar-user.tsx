"use client";

import { CreditCard } from "lucide-react";
import { UserButton } from "~/components/auth/user/user-button";
import { useSidebar } from "~/components/ui/sidebar";

export function AppSidebarUser() {
  const { isMobile } = useSidebar();
  return (
    <UserButton
      size="icon"
      className="journl-navigation-account pointer-coarse:size-11 size-8 rounded-full border-0 bg-transparent text-sidebar-foreground hover:bg-sidebar-accent data-[popup-open]:bg-sidebar-accent"
      side={isMobile ? "top" : "right"}
      sticky={isMobile}
      align={isMobile ? "start" : "end"}
      sideOffset={4}
      links={[
        {
          href: "/subscription",
          icon: <CreditCard />,
          label: "Subscription",
          visibility: "authenticated",
        },
      ]}
    />
  );
}
