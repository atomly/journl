import { Icon } from "lucide-react";
import type { SlashMenuItem } from "../engine/slash-items";

/** Draws the icon of a menu entry, which a definition holds as data. */
export function BlockIcon({
  className,
  icon: Component,
}: {
  className?: string;
  icon: NonNullable<SlashMenuItem["icon"]>;
}) {
  return "node" in Component ? (
    <Icon className={className} iconNode={Component.node} />
  ) : (
    <Component className={className} />
  );
}
