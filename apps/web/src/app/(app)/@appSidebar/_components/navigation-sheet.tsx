"use client";

import { Button } from "@acme/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@acme/ui/sheet";
import { useSidebar } from "@acme/ui/sidebar";
import { Surface } from "@acme/ui/surface";
import { MenuIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useShellReady } from "~/components/ui/use-shell-viewport";

const SHEET_ID = "notebook-navigation";

/**
 * The navigation on a phone. A phone that is turned on its side can be as wide
 * as a computer: an open sheet then becomes a window in the middle.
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
    <Sheet open={openMobile} onOpenChange={setOpenMobile}>
      <SheetContent
        data-sidebar="sidebar"
        data-slot="sidebar"
        data-mobile="true"
        id={SHEET_ID}
        showCloseButton={false}
        className="max-h-[calc(100dvh-72px)] w-auto gap-0 overflow-hidden rounded-t-[18px] rounded-b-none bg-sidebar p-0 text-sidebar-foreground data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-[calc(100dvh-72px)] min-[701px]:inset-x-auto! min-[701px]:top-1/2! min-[701px]:bottom-auto! min-[701px]:left-1/2! min-[701px]:h-[min(754px,calc(100dvh-48px))]! min-[701px]:max-h-[calc(100dvh-48px)] min-[701px]:w-[560px] min-[701px]:max-w-[calc(100vw-48px)] min-[701px]:-translate-x-1/2 min-[701px]:-translate-y-1/2"
        finalFocus={() =>
          document.querySelector<HTMLButtonElement>(
            'header [data-sidebar="trigger"]',
          )
        }
        side="bottom"
      >
        <Surface
          material="glass"
          className="shrink-0 rounded-none border-x-0 border-t-0 px-4"
        >
          <SheetHeader className="sr-only min-[701px]:not-sr-only min-[701px]:min-h-[78px] min-[701px]:justify-center min-[701px]:pr-16">
            <SheetTitle className="font-semibold text-lg min-[701px]:text-2xl">
              Notebook navigation
            </SheetTitle>
          </SheetHeader>
        </Surface>
        <div
          aria-hidden="true"
          className="mx-auto mt-3 h-1 w-8 shrink-0 rounded bg-slate-400 min-[701px]:hidden"
        />
        <div
          data-shell-navigation-body
          className="min-h-0 w-full flex-1 overflow-auto px-0 min-[701px]:px-3"
        >
          {children}
        </div>
        {footer}
        <SheetClose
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
        </SheetClose>
      </SheetContent>
    </Sheet>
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
