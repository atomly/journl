"use client";

import { Button } from "@acme/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from "@acme/ui/drawer";
import { useSidebar } from "@acme/ui/sidebar";
import { Surface } from "@acme/ui/surface";
import { cn } from "@acme/ui/utils";
import { MenuIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useShellReady } from "~/components/ui/use-shell-viewport";

const SHEET_ID = "notebook-navigation";

/**
 * The navigation on a phone. A phone that is turned on its side can be as wide
 * as a computer: an open sheet then becomes a window in the middle.
 *
 * Someone who pulls it down closes it, from the bar or from the top of the list.
 */
export function NavigationSheet({
  children,
  footer,
}: {
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { openMobile, setOpenMobile } = useSidebar();
  return (
    <Drawer open={openMobile} onOpenChange={setOpenMobile} showSwipeHandle>
      <DrawerContent
        data-sidebar="sidebar"
        data-slot="sidebar"
        data-mobile="true"
        id={SHEET_ID}
        className={cn(
          "h-[calc(100dvh-72px)] max-h-none bg-sidebar text-base text-sidebar-foreground shadow-lg [--drawer-bleed-background:var(--sidebar)] data-[swipe-direction=down]:rounded-t-[18px]",
          // The bar to pull it by.
          "*:data-[slot=drawer-swipe-handle]:mt-[5px] *:data-[slot=drawer-swipe-handle]:after:w-8! *:data-[slot=drawer-swipe-handle]:after:bg-slate-400",
          // A menu that opens over it dims it, and leaves it where it is.
          "[--peek:0px] [--stack-step:0] data-nested-drawer-open:h-[calc(100dvh-72px)]! data-nested-drawer-open:brightness-100 *:data-[slot=drawer-content]:opacity-100!",
          // The window in the middle.
          "min-[701px]:-translate-1/2 min-[701px]:inset-x-auto! min-[701px]:top-1/2! min-[701px]:bottom-auto! min-[701px]:left-1/2! min-[701px]:h-[min(754px,calc(100dvh-48px))]! min-[701px]:w-[560px] min-[701px]:max-w-[calc(100vw-48px)] min-[701px]:*:data-[slot=drawer-swipe-handle]:hidden min-[701px]:[--bleed:0px]",
        )}
        finalFocus={() =>
          document.querySelector<HTMLButtonElement>(
            'header [data-sidebar="trigger"]',
          )
        }
      >
        <Surface
          material="glass"
          className="shrink-0 rounded-none border-0 px-4 min-[701px]:border-b"
        >
          <DrawerHeader className="sr-only min-[701px]:not-sr-only min-[701px]:flex min-[701px]:min-h-[78px] min-[701px]:justify-center min-[701px]:p-0 min-[701px]:pr-16 min-[701px]:text-left!">
            <DrawerTitle className="font-semibold text-lg min-[701px]:text-2xl">
              Notebook navigation
            </DrawerTitle>
          </DrawerHeader>
        </Surface>
        <div
          data-shell-navigation-body
          className="min-h-0 w-full flex-1 overflow-auto px-0 min-[701px]:px-3"
        >
          {children}
        </div>
        {footer}
        <DrawerClose
          aria-label="Close navigation"
          render={
            <Button
              variant="ghost"
              size="icon"
              className="absolute top-5 right-3 size-11 rounded-full min-[701px]:top-3"
            />
          }
        >
          <XIcon />
        </DrawerClose>
      </DrawerContent>
    </Drawer>
  );
}

/** Opens the navigation on a phone. */
export function NavigationSheetTrigger() {
  const { openMobile, setOpenMobile } = useSidebar();
  const ready = useShellReady();
  return (
    <Button
      data-sidebar="trigger"
      disabled={!ready}
      variant="ghost"
      size="icon"
      aria-controls={SHEET_ID}
      aria-expanded={openMobile}
      aria-label="Toggle Sidebar"
      className="size-11 touch-manipulation rounded-full min-[701px]:hidden"
      onClick={() => setOpenMobile(true)}
    >
      <MenuIcon className="size-5" />
    </Button>
  );
}
