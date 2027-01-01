"use client";

import { SidebarProvider } from "@acme/ui/sidebar";
import type { SidebarResizeHandle } from "@acme/ui/sidebar-resize-handle";
import { cn } from "@acme/ui/utils";
import {
  type ComponentProps,
  createContext,
  useContext,
  useState,
} from "react";

type SidebarWidth = Pick<
  ComponentProps<typeof SidebarResizeHandle>,
  "onWidthChange" | "onWidthCommit" | "width"
>;

const SidebarWidthContext = createContext<SidebarWidth | null>(null);

/** The width of the sidebar and its setters, for its `SidebarResizeHandle`. */
export function useSidebarWidth() {
  const width = useContext(SidebarWidthContext);
  if (!width)
    throw new Error(
      "useSidebarWidth must be used within a ResizableSidebarProvider.",
    );
  return width;
}

/** A `SidebarProvider` that gives its sidebar the width that was saved. */
export function ResizableSidebarProvider({
  className,
  onWidthCommit,
  savedWidth,
  ...props
}: ComponentProps<typeof SidebarProvider> & {
  /** Someone chose this width, in rem. */
  onWidthCommit: (width: number) => void;
  /** In rem. The sidebar follows it, except while someone drags its edge. */
  savedWidth: number;
}) {
  const [width, setWidth] = useState(savedWidth);
  const [previous, setPrevious] = useState(savedWidth);
  if (savedWidth !== previous) {
    setPrevious(savedWidth);
    setWidth(savedWidth);
  }
  return (
    <SidebarWidthContext
      value={{ onWidthChange: setWidth, onWidthCommit, width }}
    >
      <SidebarProvider
        className={cn("max-w-full overflow-hidden", className)}
        style={{ "--sidebar-width": `${width}rem` }}
        {...props}
      />
    </SidebarWidthContext>
  );
}
