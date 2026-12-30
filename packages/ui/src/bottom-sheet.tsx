"use client";

import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { cn } from "cn";

/**
 * A panel at the bottom of the screen that leaves the page usable. There is no
 * backdrop: a tap beside it reaches the page, and also closes it. So do a swipe
 * down and Escape.
 */
function BottomSheet(
  props: Omit<DrawerPrimitive.Root.Props, "modal" | "swipeDirection">,
) {
  return (
    <DrawerPrimitive.Root modal={false} swipeDirection="down" {...props} />
  );
}

function BottomSheetContent({
  children,
  className,
  ...props
}: DrawerPrimitive.Popup.Props) {
  return (
    <DrawerPrimitive.Portal data-slot="bottom-sheet-portal">
      <DrawerPrimitive.Viewport
        data-slot="bottom-sheet-viewport"
        className="fixed inset-x-0 bottom-0 z-50"
      >
        <DrawerPrimitive.Popup
          data-slot="bottom-sheet-content"
          className={cn(
            "flex max-h-[min(26rem,60dvh)] select-none flex-col rounded-t-2xl border-popover-edge border-t bg-popover pb-[env(safe-area-inset-bottom,0px)] text-popover-foreground shadow-lg outline-none",
            "translate-y-(--drawer-swipe-movement-y) transition-transform duration-200 ease-out data-ending-style:translate-y-full data-starting-style:translate-y-full data-swiping:transition-none motion-reduce:transition-none",
            className,
          )}
          {...props}
        >
          <div
            aria-hidden
            className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-foreground/20"
          />
          {children}
        </DrawerPrimitive.Popup>
      </DrawerPrimitive.Viewport>
    </DrawerPrimitive.Portal>
  );
}

/** The name of the sheet, for example `<BottomSheetTitle className="sr-only">`. */
function BottomSheetTitle({
  className,
  ...props
}: DrawerPrimitive.Title.Props) {
  return (
    <DrawerPrimitive.Title
      data-slot="bottom-sheet-title"
      className={cn("font-semibold text-base", className)}
      {...props}
    />
  );
}

export { BottomSheet, BottomSheetContent, BottomSheetTitle };
