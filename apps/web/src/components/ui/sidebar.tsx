"use client";

import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";
import { Separator } from "@acme/ui/separator";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@acme/ui/sheet";
import { Skeleton } from "@acme/ui/skeleton";
import { Surface } from "@acme/ui/surface";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@acme/ui/tooltip";
import { cn } from "@acme/ui/utils";
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { MenuIcon, XIcon } from "lucide-react";
import * as React from "react";
import { createPortal } from "react-dom";
import { useIsMobile, useShellReady } from "./use-shell-viewport";

const SIDEBAR_KEYBOARD_SHORTCUT_OPTION_S = "KeyS";
const SIDEBAR_KEYBOARD_SHORTCUT_CTRL_SHIFT_B = "KeyB";
const SIDEBAR_MIN_WIDTH = "14rem";
const SIDEBAR_WIDTH = "14rem";
const SIDEBAR_WIDTH_ICON = "4rem";
const SIDEBAR_WIDTH_MAX = "50rem";
const SIDEBAR_WIDTH_MOBILE = "18rem";
const SIDEBAR_DRAG_HANDLE_SPACING = 16;

function parseRem(value: `${string}rem`) {
  const parsed = Number.parseFloat(value);
  return parsed;
}

function clampNumber(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function roundNumber(value: number) {
  return Math.round(value * 1000) / 1000;
}

type SidebarContextProps = {
  state: "expanded" | "collapsed";
  open: boolean;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
  openMobile: boolean;
  setOpenMobile: React.Dispatch<React.SetStateAction<boolean>>;
  isMobile: boolean;
  toggleSidebar: () => void;
  isDraggingRail: boolean;
  setIsDraggingRail: (isDraggingRail: boolean) => void;
  initialWidthRem?: number;
  widthRem: number;
  setWidthRem: React.Dispatch<React.SetStateAction<number>>;
  handleResizeEnd: (widthRem: number) => void;
};

const SidebarContext = React.createContext<SidebarContextProps | null>(null);

function useSidebar() {
  const context = React.useContext(SidebarContext);
  if (!context) {
    throw new Error("useSidebar must be used within a SidebarProvider.");
  }
  return context;
}

type SidebarProviderProps = React.ComponentProps<"div"> & {
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  initialWidthRem?: number;
  onResizeEnd?: (widthRem: number) => void;
};

function SidebarProvider({
  defaultOpen = true,
  open: openProp,
  onOpenChange: setOpenProp,
  initialWidthRem,
  onResizeEnd,
  className,
  style,
  children,
  ref,
  ...props
}: SidebarProviderProps) {
  const isMobile = useIsMobile();
  const [openMobile, setOpenMobile] = React.useState(false);
  const [widthRem, setWidthRem] = React.useState(
    initialWidthRem ?? parseRem(SIDEBAR_WIDTH),
  );
  const [isDraggingRail, setIsDraggingRail] = React.useState(false);

  // This is the internal state of the sidebar.
  // We use openProp and setOpenProp for control from outside the component.
  const [_open, _setOpen] = React.useState(defaultOpen);
  const open = openProp ?? _open;
  const currentOpenRef = React.useRef(open);
  currentOpenRef.current = open;

  const handleResizeEnd = React.useCallback(
    (widthRem: number) => {
      onResizeEnd?.(widthRem);
    },
    [onResizeEnd],
  );

  const setOpen = React.useCallback(
    (value: boolean | ((value: boolean) => boolean)) => {
      const openState =
        typeof value === "function" ? value(currentOpenRef.current) : value;
      currentOpenRef.current = openState;
      if (setOpenProp) {
        setOpenProp(openState);
      } else {
        _setOpen(openState);
      }
    },
    [setOpenProp],
  );

  // Helper to toggle the sidebar.
  const toggleSidebar = React.useCallback(() => {
    return isMobile ? setOpenMobile((open) => !open) : setOpen((open) => !open);
  }, [isMobile, setOpen]);

  // Adds a keyboard shortcut to toggle the sidebar.
  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      const isEditableTarget =
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
          target.closest("[contenteditable='true']") !== null ||
          target.closest("[role='textbox']") !== null);

      if (event.defaultPrevented || isEditableTarget) {
        return;
      }

      const isOptionSShortcut =
        event.code === SIDEBAR_KEYBOARD_SHORTCUT_OPTION_S &&
        event.altKey &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.shiftKey;

      const isCtrlShiftBShortcut =
        event.code === SIDEBAR_KEYBOARD_SHORTCUT_CTRL_SHIFT_B &&
        event.ctrlKey &&
        event.shiftKey &&
        !event.metaKey &&
        !event.altKey;

      if (isOptionSShortcut || isCtrlShiftBShortcut) {
        event.preventDefault();
        toggleSidebar();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toggleSidebar]);

  // We add a state so that we can do data-state="expanded" or "collapsed".
  // This makes it easier to style the sidebar with Tailwind classes.
  const state = open ? "expanded" : "collapsed";

  const contextValue = React.useMemo<SidebarContextProps>(
    () => ({
      handleResizeEnd,
      initialWidthRem,
      isDraggingRail,
      isMobile,
      open,
      openMobile,
      setIsDraggingRail,
      setOpen,
      setOpenMobile,
      setWidthRem,
      state,
      toggleSidebar,
      widthRem,
    }),
    [
      isMobile,
      initialWidthRem,
      widthRem,
      handleResizeEnd,
      open,
      openMobile,
      isDraggingRail,
      setOpen,
      state,
      toggleSidebar,
    ],
  );

  return (
    <SidebarContext.Provider value={contextValue}>
      <TooltipProvider delay={0}>
        <div
          data-slot="sidebar-wrapper"
          style={
            {
              "--sidebar-width-icon": SIDEBAR_WIDTH_ICON,
              ...style,
            } as React.CSSProperties
          }
          className={cn(
            "group/sidebar-wrapper flex min-h-svh w-full max-w-full overflow-hidden has-data-[variant=inset]:bg-sidebar",
            className,
          )}
          ref={ref}
          {...props}
        >
          {children}
        </div>
      </TooltipProvider>
    </SidebarContext.Provider>
  );
}

function Sidebar({
  side = "left",
  variant = "sidebar",
  collapsible = "offcanvas",
  className,
  children,
  footer,
  ref,
  defaultWidth = SIDEBAR_WIDTH,
  minWidth = SIDEBAR_MIN_WIDTH,
  maxWidth = SIDEBAR_WIDTH_MAX,
  defaultOpen = true,
  ...props
}: React.ComponentProps<"div"> & {
  side?: "left" | "right";
  variant?: "sidebar" | "floating" | "inset";
  collapsible?: "offcanvas" | "icon" | "none";
  defaultWidth?: `${string}rem`;
  minWidth?: `${string}rem`;
  maxWidth?: `${string}rem`;
  defaultOpen?: boolean;
  footer?: React.ReactNode;
}) {
  const {
    isMobile,
    openMobile,
    setOpenMobile,
    isDraggingRail,
    setIsDraggingRail,
    open,
    setOpen,
    initialWidthRem,
    widthRem,
    setWidthRem,
    handleResizeEnd,
  } = useSidebar();

  React.useEffect(() => {
    setWidthRem(
      clampNumber(
        initialWidthRem ?? parseRem(defaultWidth),
        parseRem(minWidth),
        parseRem(maxWidth),
      ),
    );
  }, [initialWidthRem, defaultWidth, minWidth, maxWidth, setWidthRem]);

  const toggleSidebar = React.useCallback(() => {
    return isMobile ? setOpenMobile((open) => !open) : setOpen((open) => !open);
  }, [isMobile, setOpen, setOpenMobile]);

  const state = open ? "expanded" : "collapsed";

  const resizeCleanup = React.useRef<(() => void) | null>(null);
  React.useEffect(() => () => resizeCleanup.current?.(), []);

  // Drag resize handler
  const handleBorderPointerDown = React.useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      resizeCleanup.current?.();
      e.preventDefault();
      e.stopPropagation();

      const minWidthRem = parseRem(minWidth);
      const maxWidthRem = parseRem(maxWidth);
      const startX = e.clientX;
      const startWidthRem = widthRem;
      let latestWidthRem = widthRem;
      let isDragging = false;

      const handlePointerMove = (moveEvent: globalThis.PointerEvent) => {
        if (moveEvent.pointerId !== e.pointerId) return;
        if (!isDragging) {
          isDragging = true;
          setIsDraggingRail(true);
        }

        const deltaX = moveEvent.clientX - startX;
        const factor = side === "left" ? 1 : -1;
        const newWidthRem = startWidthRem + (deltaX * factor) / 16;

        // Apply normal min/max constraints
        const clampedWidthRem = clampNumber(
          newWidthRem,
          minWidthRem,
          maxWidthRem,
        );

        // Auto-collapse if dragged below minimum threshold
        if (newWidthRem < minWidthRem * 0.8 && collapsible !== "none") {
          setOpen(false);
        } else {
          setOpen(true);
          latestWidthRem = clampedWidthRem;
          setWidthRem(clampedWidthRem);
        }
      };

      const handlePointerUp = (upEvent: globalThis.PointerEvent) => {
        if (upEvent.pointerId !== e.pointerId) return;
        if (!isDragging) {
          // This was a click, not a drag - toggle sidebar
          if (collapsible !== "none") {
            toggleSidebar();
          }
        } else {
          handleResizeEnd(roundNumber(latestWidthRem));
        }

        // Clean up
        setIsDraggingRail(false);
        cleanupResize();
      };

      const handleCancel = () => {
        setWidthRem(startWidthRem);
        setOpen(open);
        setIsDraggingRail(false);
        cleanupResize();
      };
      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape" && !event.isComposing) {
          event.preventDefault();
          handleCancel();
        }
      };
      const cleanupResize = () => {
        document.removeEventListener("pointermove", handlePointerMove);
        document.removeEventListener("pointerup", handlePointerUp);
        document.removeEventListener("pointercancel", handleCancel);
        document.removeEventListener("keydown", handleKeyDown);
        window.removeEventListener("blur", handleCancel);
        window.removeEventListener("resize", handleCancel);
        resizeCleanup.current = null;
      };
      resizeCleanup.current = handleCancel;
      window.addEventListener("blur", handleCancel);
      window.addEventListener("resize", handleCancel);
      document.addEventListener("keydown", handleKeyDown);
      document.addEventListener("pointermove", handlePointerMove);
      document.addEventListener("pointerup", handlePointerUp);
      document.addEventListener("pointercancel", handleCancel);
    },
    [
      widthRem,
      open,
      side,
      collapsible,
      toggleSidebar,
      setWidthRem,
      setOpen,
      setIsDraggingRail,
      handleResizeEnd,
      maxWidth,
      minWidth,
    ],
  );

  if (collapsible === "none") {
    return (
      <div
        data-slot="sidebar"
        style={
          {
            "--sidebar-width": `${widthRem}rem`,
          } as React.CSSProperties
        }
        className={cn(
          "h-full w-(--sidebar-width) text-sidebar-foreground",
          variant === "floating" && "p-2",
          className,
        )}
        ref={ref}
        {...props}
      >
        <div
          className={cn(
            "relative flex h-full w-(--sidebar-width) flex-col bg-sidebar",
            variant === "floating" && "rounded-lg border",
          )}
        >
          {children}
          {footer}

          {/* Draggable border overlay */}
          <div
            className={cn(
              "absolute inset-y-0 z-2",
              side === "left" ? "right-0" : "left-0",
            )}
          >
            <SidebarDragHandle
              side={side}
              onPointerDown={handleBorderPointerDown}
              width={widthRem}
              min={parseRem(minWidth)}
              max={parseRem(maxWidth)}
              onResize={(next) => {
                setOpen(true);
                setWidthRem(next);
                handleResizeEnd(next);
              }}
              collapsible={collapsible}
            />
          </div>
        </div>
      </div>
    );
  }

  const navigationSheet = (
    <Sheet open={openMobile} onOpenChange={setOpenMobile} {...props}>
      <SheetContent
        data-sidebar="sidebar"
        data-slot="sidebar"
        data-mobile="true"
        id="notebook-navigation"
        showCloseButton={false}
        className="max-h-[calc(100dvh-72px)] w-auto gap-0 overflow-hidden rounded-t-[18px] rounded-b-none bg-sidebar p-0 text-sidebar-foreground data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-[calc(100dvh-72px)] min-[701px]:inset-x-auto! min-[701px]:top-1/2! min-[701px]:bottom-auto! min-[701px]:left-1/2! min-[701px]:h-[min(754px,calc(100dvh-48px))]! min-[701px]:max-h-[calc(100dvh-48px)] min-[701px]:w-[560px] min-[701px]:max-w-[calc(100vw-48px)] min-[701px]:-translate-x-1/2 min-[701px]:-translate-y-1/2"
        finalFocus={() =>
          document.querySelector<HTMLButtonElement>(
            'header [data-sidebar="trigger"]',
          )
        }
        style={
          {
            "--sidebar-width": SIDEBAR_WIDTH_MOBILE,
          } as React.CSSProperties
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
  if (isMobile) return navigationSheet;

  return (
    <>
      {side === "left" && navigationSheet}
      <div
        className="group peer hidden text-sidebar-foreground min-[701px]:block"
        data-state={state}
        data-expanded-width={widthRem > 30}
        data-collapsible={state === "collapsed" ? collapsible : ""}
        data-variant={variant}
        data-side={side}
        data-slot="sidebar"
        data-dragging={isDraggingRail}
        ref={ref}
        style={
          {
            "--sidebar-width": `${widthRem}rem`,
          } as React.CSSProperties
        }
      >
        {/* This is what handles the sidebar gap on desktop */}
        <div
          data-slot="sidebar-gap"
          className={cn(
            "relative w-(--sidebar-width) max-w-[70vw] bg-transparent transition-[width,margin-right] duration-200 ease-linear group-data-[collapsible=offcanvas]:mr-0 group-data-[side=left]:mr-8 group-data-[side=right]:mr-4 motion-reduce:transition-none",
            "group-data-[collapsible=offcanvas]:w-0",
            "group-data-[side=right]:rotate-180",
            variant === "floating" || variant === "inset"
              ? "group-data-[collapsible=icon]:w-(--sidebar-width-icon)"
              : "group-data-[collapsible=icon]:w-(--sidebar-width-icon)",
            "group-data-[dragging=true]_*:!duration-0 group-data-[dragging=true]:duration-0!",
          )}
        />
        <div
          data-slot="sidebar-container"
          inert={state === "collapsed" && collapsible === "offcanvas"}
          aria-hidden={
            state === "collapsed" && collapsible === "offcanvas"
              ? true
              : undefined
          }
          className={cn(
            "fixed inset-y-4 z-2 hidden h-[calc(100dvh-32px)] w-(--sidebar-width) max-w-[70vw] transition-[left,translate,width] duration-200 ease-linear motion-reduce:transition-none min-[701px]:flex",
            side === "left"
              ? "left-4 group-data-[collapsible=offcanvas]:left-[calc(var(--sidebar-width)*-1)]"
              : "right-4 group-data-[collapsible=offcanvas]:translate-x-[calc(100%+--spacing(6))]",
            // Adjust the padding for floating and inset variants.
            variant === "floating" || variant === "inset"
              ? [
                  "p-0 group-data-[collapsible=icon]:w-(--sidebar-width-icon)",
                  state === "collapsed" && collapsible !== "icon" && "px-0",
                ]
              : "group-data-[collapsible=icon]:w-(--sidebar-width-icon) group-data-[side=left]:border-r group-data-[side=right]:border-l",
            "group-data-[dragging=true]_*:!duration-0 group-data-[dragging=true]:duration-0!",
            className,
          )}
          {...props}
        >
          <div
            data-sidebar="sidebar"
            data-slot="sidebar-inner"
            className="relative flex h-full w-full flex-col bg-sidebar group-data-[variant=floating]:rounded-3xl group-data-[variant=floating]:border group-data-[variant=floating]:border-sidebar-border group-data-[variant=floating]:shadow-sm"
          >
            {children}
            {footer}

            {/* Draggable border overlay */}
            <div
              className={cn(
                "absolute inset-y-0 z-2",
                side === "left" ? "right-0" : "left-0",
              )}
            >
              {!(collapsible === "offcanvas" && state === "collapsed") && (
                <SidebarDragHandle
                  side={side}
                  onPointerDown={handleBorderPointerDown}
                  width={widthRem}
                  min={parseRem(minWidth)}
                  max={parseRem(maxWidth)}
                  onResize={(next) => {
                    setOpen(true);
                    setWidthRem(next);
                    handleResizeEnd(next);
                  }}
                  collapsible={collapsible}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

type SidebarDraggerProps = {
  className?: string;
  side: "left" | "right";
  width: number;
  min: number;
  max: number;
  onResize: (width: number) => void;
  onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => void;
  collapsible?: "offcanvas" | "icon" | "none";
};

function SidebarDragHandle({
  width,
  min,
  max,
  onResize,
  className,
  side,
  onPointerDown,
  collapsible,
}: SidebarDraggerProps) {
  const dragHandleRef = React.useRef<HTMLButtonElement>(null);
  const [isHovering, setIsHovering] = React.useState(false);
  const [isDragging, setIsDragging] = React.useState(false);
  const [position, setPosition] = React.useState({
    x: 0,
    y: 0,
  });

  function handleButtonPointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0) return;
    setIsDragging(true);
    onPointerDown(e);
  }

  function handleMouseEnter() {
    setIsHovering(true);
  }

  function handleMouseLeave() {
    setIsHovering(false);
  }

  function handleMouseMove(e: React.MouseEvent) {
    const mouseRect = e.currentTarget.getBoundingClientRect();
    const dragRect = dragHandleRef.current?.getBoundingClientRect();
    setPosition({
      x:
        side === "left"
          ? (dragRect?.[side] || 0) + SIDEBAR_DRAG_HANDLE_SPACING
          : window.innerWidth -
            (dragRect?.[side] || 0) +
            SIDEBAR_DRAG_HANDLE_SPACING,
      y: e.clientY - mouseRect.top,
    });
  }

  React.useEffect(() => {
    function handleMouseUp() {
      setIsDragging(false);
    }

    function handleCancelKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.isComposing) handleMouseUp();
    }
    window.addEventListener("pointerup", handleMouseUp);
    window.addEventListener("pointercancel", handleMouseUp);
    window.addEventListener("blur", handleMouseUp);
    window.addEventListener("resize", handleMouseUp);
    window.addEventListener("keydown", handleCancelKey);
    return () => {
      window.removeEventListener("pointerup", handleMouseUp);
      window.removeEventListener("pointercancel", handleMouseUp);
      window.removeEventListener("blur", handleMouseUp);
      window.removeEventListener("resize", handleMouseUp);
      window.removeEventListener("keydown", handleCancelKey);
    };
  }, []);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: <This is element tracks the mouse cursor, it's not technically interactive.>
    <div
      className="group/resize-border relative h-full w-1"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onMouseMove={handleMouseMove}
    >
      {/* Visual resize indicator - thin border highlight */}
      <div
        className={cn(
          "my-1.5 h-[calc(100%-1rem)] cursor-col-resize bg-transparent transition-colors",
          "group-hover/resize-border:bg-sidebar-border/70",
          side === "left" ? "ml-auto w-0.5" : "mr-auto w-0.5",
          className,
        )}
      />
      {/* Main drag area - wider for better UX but invisible */}
      {/* biome-ignore lint/a11y/useSemanticElements: Focusable separator implements keyboard resizing. */}
      <button
        type="button"
        role="separator"
        aria-label={side === "left" ? "Resize navigation" : "Resize assistant"}
        aria-orientation="vertical"
        aria-valuemin={min * 16}
        aria-valuemax={max * 16}
        aria-valuenow={width * 16}
        onKeyDown={(event) => {
          const direction = side === "left" ? 1 : -1;
          const next =
            event.key === "Home"
              ? min
              : event.key === "End"
                ? max
                : event.key === "ArrowRight"
                  ? width + direction * 0.5
                  : event.key === "ArrowLeft"
                    ? width - direction * 0.5
                    : null;
          if (next === null) return;
          event.preventDefault();
          onResize(clampNumber(next, min, max));
        }}
        onPointerDown={handleButtonPointerDown}
        className={cn(
          "absolute inset-y-0 cursor-col-resize touch-none bg-transparent",
          side === "left" ? "-left-1 w-3" : "-right-1 w-3",
          "group/resize-border transition-colors",
        )}
        ref={dragHandleRef}
      />
      {/* Custom tooltip that follows mouse cursor */}
      {isHovering &&
        !isDragging &&
        createPortal(
          <div
            className={cn(
              "pointer-events-none absolute z-6000 rounded-md border px-3 py-2 text-xs shadow-lg",
              "whitespace-nowrap bg-popover text-popover-foreground",
            )}
            style={{
              top: `${position.y}px`,
              [side]: `${position.x}px`,
              transform: "translateY(-50%)",
            }}
          >
            <div className="space-y-0.5 text-left font-normal">
              <div>
                <span className="font-semibold">Drag</span> to resize sidebar
              </div>
              {collapsible !== "none" && (
                <div>
                  <span className="font-semibold">Click</span> to toggle sidebar
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

function SidebarTrigger({
  children,
  className,
  onClick,
  ...props
}: React.ComponentProps<typeof Button>) {
  const { isMobile, openMobile, setOpenMobile, toggleSidebar } = useSidebar();
  const ready = useShellReady();

  return (
    <Button
      data-sidebar="trigger"
      data-slot="sidebar-trigger"
      disabled={!ready}
      variant="ghost"
      size="icon"
      aria-controls={isMobile ? "notebook-navigation" : undefined}
      aria-expanded={isMobile ? openMobile : undefined}
      className={cn("size-11 touch-manipulation rounded-full", className)}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented) return;
        if (isMobile) setOpenMobile(true);
        else toggleSidebar();
      }}
      {...props}
    >
      {children ?? <MenuIcon className="size-5" />}
      <span className="sr-only">Toggle Sidebar</span>
    </Button>
  );
}

function SidebarRail({
  className,
  enableDrag = true,
  ref,
  ...props
}: React.ComponentProps<"button"> & {
  enableDrag?: boolean;
}) {
  const { toggleSidebar } = useSidebar();

  const handleMouseDown = React.useCallback(() => {
    if (enableDrag) {
      toggleSidebar();
    }
  }, [enableDrag, toggleSidebar]);

  return (
    <button
      ref={ref}
      data-sidebar="rail"
      data-slot="sidebar-rail"
      aria-label="Toggle Sidebar"
      tabIndex={-1}
      onMouseDown={handleMouseDown}
      title="Toggle Sidebar"
      className={cn(
        "absolute inset-y-0 z-2 hidden w-4 -translate-x-1/2 transition-all ease-linear after:absolute after:inset-y-0 after:left-1/2 after:w-0.5 hover:after:bg-sidebar-border group-data-[side=left]:-right-4 group-data-[side=right]:left-0 sm:flex",
        "in-data-[side=left]:cursor-w-resize in-data-[side=right]:cursor-e-resize",
        "[[data-side=left][data-state=collapsed]_&]:cursor-e-resize [[data-side=right][data-state=collapsed]_&]:cursor-w-resize",
        "group-data-[collapsible=offcanvas]:translate-x-0 hover:group-data-[collapsible=offcanvas]:bg-sidebar group-data-[collapsible=offcanvas]:after:left-full",
        "[[data-side=left][data-collapsible=offcanvas]_&]:-right-2",
        "[[data-side=right][data-collapsible=offcanvas]_&]:-left-2",
        className,
      )}
      {...props}
    />
  );
}

function SidebarInset({ className, ...props }: React.ComponentProps<"main">) {
  return (
    <main
      data-slot="sidebar-inset"
      className={cn(
        "relative flex w-full flex-1 flex-col bg-background",
        "min-[701px]:peer-data-[variant=inset]:peer-data-[state=collapsed]:ml-2 min-[701px]:peer-data-[variant=inset]:m-2 min-[701px]:peer-data-[variant=inset]:ml-0 min-[701px]:peer-data-[variant=inset]:rounded-xl min-[701px]:peer-data-[variant=inset]:shadow-sm",
        className,
      )}
      {...props}
    />
  );
}

function SidebarInput({
  className,
  ...props
}: React.ComponentProps<typeof Input>) {
  return (
    <Input
      data-slot="sidebar-input"
      data-sidebar="input"
      className={cn("h-8 w-full bg-background shadow-none", className)}
      {...props}
    />
  );
}

function SidebarHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-header"
      data-sidebar="header"
      className={cn("flex flex-col gap-2 p-2", className)}
      {...props}
    />
  );
}

function SidebarFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-footer"
      data-sidebar="footer"
      className={cn("flex flex-col gap-2 p-2", className)}
      {...props}
    />
  );
}

function SidebarSeparator({
  className,
  ...props
}: React.ComponentProps<typeof Separator>) {
  return (
    <Separator
      data-slot="sidebar-separator"
      data-sidebar="separator"
      className={cn("mx-2 w-auto bg-sidebar-border", className)}
      {...props}
    />
  );
}

function SidebarContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-content"
      data-sidebar="content"
      className={cn(
        "flex min-h-0 flex-1 flex-col gap-2 overflow-auto group-data-[collapsible=icon]:overflow-hidden",
        className,
      )}
      {...props}
    />
  );
}

function SidebarGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-group"
      data-sidebar="group"
      className={cn("relative flex w-full min-w-0 flex-col p-2", className)}
      {...props}
    />
  );
}

function SidebarGroupLabel({
  className,
  render,
  ...props
}: useRender.ComponentProps<"div"> & React.ComponentProps<"div">) {
  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(
      {
        className: cn(
          "flex h-8 shrink-0 items-center rounded-md px-2 font-medium text-sidebar-foreground/70 text-xs outline-hidden ring-sidebar-ring transition-[margin,opacity] duration-200 ease-linear focus-visible:ring-2 [&>svg]:size-3.5 [&>svg]:shrink-0",
          "group-data-[collapsible=icon]:-mt-8 group-data-[collapsible=icon]:opacity-0",
          className,
        ),
      },
      props,
    ),
    render,
    state: { sidebar: "group-label", slot: "sidebar-group-label" },
  });
}

function SidebarGroupAction({
  className,
  render,
  ...props
}: useRender.ComponentProps<"button"> & React.ComponentProps<"button">) {
  return useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(
      {
        className: cn(
          "absolute top-3.5 right-3 flex aspect-square w-5 items-center justify-center rounded-md p-0 text-sidebar-foreground outline-hidden ring-sidebar-ring transition-transform hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 [&>svg]:size-3.5 [&>svg]:shrink-0",
          // Increases the hit area of the button on mobile.
          "after:absolute after:-inset-2 min-[701px]:after:hidden",
          "group-data-[collapsible=icon]:hidden",
          className,
        ),
      },
      props,
    ),
    render,
    state: { sidebar: "group-action", slot: "sidebar-group-action" },
  });
}

function SidebarGroupContent({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-group-content"
      data-sidebar="group-content"
      className={cn("w-full text-sm", className)}
      {...props}
    />
  );
}

function SidebarMenu({ className, ...props }: React.ComponentProps<"ul">) {
  return (
    <ul
      data-slot="sidebar-menu"
      data-sidebar="menu"
      className={cn("flex w-full min-w-0 flex-col gap-1", className)}
      {...props}
    />
  );
}

function SidebarMenuItem({ className, ...props }: React.ComponentProps<"li">) {
  return (
    <li
      data-slot="sidebar-menu-item"
      data-sidebar="menu-item"
      className={cn("group/menu-item relative", className)}
      {...props}
    />
  );
}

const sidebarMenuButtonVariants = cva(
  "peer/menu-button flex w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left text-sm outline-hidden ring-sidebar-ring transition-[width,height,padding] hover:bg-muted/60 hover:text-foreground focus-visible:ring-2 active:bg-muted/60 active:text-foreground disabled:pointer-events-none disabled:opacity-50 group-has-data-[sidebar=menu-action]/menu-item:pr-8 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-[active=true]:bg-sidebar-accent data-[active=true]:font-semibold data-[active=true]:text-sidebar-accent-foreground data-[active=true]:hover:bg-sidebar-accent data-[active=true]:hover:text-sidebar-accent-foreground data-[active=true]:focus-visible:bg-sidebar-accent data-[active=true]:focus-visible:text-sidebar-accent-foreground data-[popup-open]:hover:bg-muted/60 data-[popup-open]:hover:text-foreground group-data-[collapsible=icon]:size-10 group-data-[collapsible=icon]:p-0 [&>span:last-child]:truncate [&>svg]:size-3.5 [&>svg]:shrink-0",
  {
    defaultVariants: {
      size: "default",
      variant: "default",
    },
    variants: {
      size: {
        default: "h-8 text-sm",
        lg: "h-12 text-sm group-data-[collapsible=icon]:p-0!",
        sm: "h-7 text-xs",
      },
      variant: {
        default: "hover:bg-muted/60 hover:text-foreground",
        outline:
          "bg-background shadow-[0_0_0_1px_hsl(var(--sidebar-border))] hover:bg-muted/60 hover:text-foreground hover:shadow-[0_0_0_1px_hsl(var(--sidebar-border))]",
      },
    },
  },
);

function SidebarMenuButton({
  render,
  isActive = false,
  variant = "default",
  size = "default",
  tooltip,
  className,
  ...props
}: useRender.ComponentProps<"button"> &
  React.ComponentProps<"button"> & {
    isActive?: boolean;
    tooltip?: string | React.ComponentProps<typeof TooltipContent>;
  } & VariantProps<typeof sidebarMenuButtonVariants>) {
  const { isMobile, state } = useSidebar();

  const button = useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(
      {
        className: cn(sidebarMenuButtonVariants({ size, variant }), className),
      },
      props,
    ),
    render,
    state: {
      active: String(isActive),
      sidebar: "menu-button",
      size: size,
      slot: "sidebar-menu-button",
    },
  });

  if (!tooltip) {
    return button;
  }

  if (typeof tooltip === "string") {
    tooltip = {
      children: tooltip,
    };
  }

  return (
    <Tooltip>
      <TooltipTrigger render={button} />
      <TooltipContent
        side="right"
        align="center"
        hidden={state !== "collapsed" || isMobile}
        {...tooltip}
      />
    </Tooltip>
  );
}

function SidebarMenuAction({
  className,
  render,
  showOnHover = false,
  ...props
}: useRender.ComponentProps<"button"> &
  React.ComponentProps<"button"> & {
    showOnHover?: boolean;
  }) {
  return useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(
      {
        className: cn(
          "absolute top-1.5 right-1 flex aspect-square w-5 items-center justify-center rounded-md p-0 text-sidebar-foreground outline-hidden ring-sidebar-ring transition-transform hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 peer-hover/menu-button:text-sidebar-accent-foreground [&>svg]:size-3.5 [&>svg]:shrink-0",
          // Increases the hit area of the button on mobile.
          "after:absolute after:-inset-2 min-[701px]:after:hidden",
          "peer-data-[size=sm]/menu-button:top-1",
          "peer-data-[size=default]/menu-button:top-1.5",
          "peer-data-[size=lg]/menu-button:top-2.5",
          "group-data-[collapsible=icon]:hidden",
          showOnHover &&
            "group-focus-within/menu-item:opacity-100 group-hover/menu-item:opacity-100 data-[popup-open]:opacity-100 peer-data-[active=true]/menu-button:text-sidebar-accent-foreground min-[701px]:opacity-0",
          className,
        ),
      },
      props,
    ),
    render,
    state: { sidebar: "menu-action", slot: "sidebar-menu-action" },
  });
}

function SidebarMenuBadge({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-menu-badge"
      data-sidebar="menu-badge"
      className={cn(
        "pointer-events-none absolute right-1 flex h-5 min-w-5 select-none items-center justify-center rounded-md px-1 font-medium text-sidebar-foreground text-xs tabular-nums",
        "peer-hover/menu-button:text-sidebar-accent-foreground peer-data-[active=true]/menu-button:text-sidebar-accent-foreground",
        "peer-data-[size=sm]/menu-button:top-1",
        "peer-data-[size=default]/menu-button:top-1.5",
        "peer-data-[size=lg]/menu-button:top-2.5",
        "group-data-[collapsible=icon]:hidden",
        className,
      )}
      {...props}
    />
  );
}

function SidebarMenuSkeleton({
  className,
  showIcon = false,
  ...props
}: React.ComponentProps<"div"> & {
  showIcon?: boolean;
}) {
  // Random width between 50 to 90%.
  const width = React.useMemo(() => {
    return `${Math.floor(Math.random() * 40) + 50}%`;
  }, []);

  return (
    <div
      data-slot="sidebar-menu-skeleton"
      data-sidebar="menu-skeleton"
      className={cn("flex h-8 items-center gap-2 rounded-md px-2", className)}
      {...props}
    >
      {showIcon && (
        <Skeleton
          className="size-4 rounded-md"
          data-sidebar="menu-skeleton-icon"
        />
      )}
      <Skeleton
        className="h-4 max-w-(--skeleton-width) flex-1"
        data-sidebar="menu-skeleton-text"
        style={
          {
            "--skeleton-width": width,
          } as React.CSSProperties
        }
      />
    </div>
  );
}

function SidebarMenuSub({ className, ...props }: React.ComponentProps<"ul">) {
  return (
    <ul
      data-slot="sidebar-menu-sub"
      data-sidebar="menu-sub"
      className={cn(
        "mx-3.5 flex min-w-0 translate-x-px flex-col gap-1 border-sidebar-border border-l px-2.5 py-0.5",
        "group-data-[collapsible=icon]:hidden",
        className,
      )}
      {...props}
    />
  );
}

function SidebarMenuSubItem({
  className,
  ...props
}: React.ComponentProps<"li">) {
  return (
    <li
      data-slot="sidebar-menu-sub-item"
      data-sidebar="menu-sub-item"
      className={cn("group/menu-sub-item relative", className)}
      {...props}
    />
  );
}

function SidebarMenuSubButton({
  render,
  size = "md",
  isActive = false,
  className,
  ...props
}: useRender.ComponentProps<"a"> &
  React.ComponentProps<"a"> & {
    size?: "sm" | "md";
    isActive?: boolean;
  }) {
  return useRender({
    defaultTagName: "a",
    props: mergeProps<"a">(
      {
        className: cn(
          "flex h-7 min-w-0 -translate-x-px items-center gap-2 overflow-hidden rounded-md px-2 text-sidebar-foreground outline-hidden ring-sidebar-ring hover:bg-muted/60 hover:text-foreground focus-visible:ring-2 active:bg-muted/60 active:text-foreground disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&>span:last-child]:truncate [&>svg]:size-3.5 [&>svg]:shrink-0 [&>svg]:text-current",
          "data-[active=true]:bg-sidebar-accent data-[active=true]:text-sidebar-accent-foreground data-[active=true]:hover:bg-sidebar-accent data-[active=true]:hover:text-sidebar-accent-foreground data-[active=true]:focus-visible:bg-sidebar-accent data-[active=true]:focus-visible:text-sidebar-accent-foreground",
          size === "sm" && "text-xs",
          size === "md" && "text-sm",
          "group-data-[collapsible=icon]:hidden",
          className,
        ),
      },
      props,
    ),
    render,
    state: {
      active: String(isActive),
      sidebar: "menu-sub-button",
      size: size,
      slot: "sidebar-menu-sub-button",
    },
  });
}

export {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInput,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
};
