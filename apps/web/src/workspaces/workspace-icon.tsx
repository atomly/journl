import { cn } from "@acme/ui/utils";
import {
  BookOpen,
  BriefcaseBusiness,
  Camera,
  Coffee,
  Globe,
  Heart,
  House,
  Mountain,
  Music,
  Sparkles,
  Sprout,
  Star,
} from "lucide-react";
import { workspaceIcon } from "./identity";

const icons = {
  BookOpen,
  BriefcaseBusiness,
  Camera,
  Coffee,
  Globe,
  Heart,
  House,
  Mountain,
  Music,
  Sparkles,
  Sprout,
  Star,
};

/** An icon or emoji, always in a square of the same size. */
export function WorkspaceIcon({
  icon,
  className,
}: {
  icon: string;
  className?: string;
}) {
  const named = workspaceIcon.safeParse(icon);
  const box = cn("size-4 shrink-0", className);
  if (named.success) {
    const Glyph = icons[named.data];
    return <Glyph aria-hidden className={box} strokeWidth={1.75} />;
  }
  return (
    <svg aria-hidden data-emoji className={box} viewBox="0 0 16 16">
      <text
        x="8"
        y="8"
        dominantBaseline="central"
        fontSize="13.5"
        textAnchor="middle"
      >
        {icon}
      </text>
    </svg>
  );
}
