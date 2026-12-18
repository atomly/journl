"use client";

import { Toolbar } from "@base-ui/react/toolbar";
import { cn } from "cn";
import type { ComponentProps } from "react";

/** A vertical line between groups of toolbar controls. */
export function EditorToolbarSeparator({
  className,
  ...props
}: ComponentProps<typeof Toolbar.Separator>) {
  return (
    <Toolbar.Separator
      {...props}
      className={cn("better-editor-toolbar-separator", className)}
    />
  );
}
