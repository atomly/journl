import { cn } from "@acme/ui/utils";
import type { ComponentProps } from "react";

export function CrumbSeparator({
  className,
  ...props
}: ComponentProps<"span">) {
  return (
    <span
      aria-hidden
      className={cn("journl-crumb-separator", className)}
      {...props}
    >
      /
    </span>
  );
}
