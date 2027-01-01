import { Spinner } from "@acme/ui/spinner";
import { CloudCheckIcon } from "lucide-react";

type SaveIndicatorProps = {
  /** Says it in words, for a tooltip and for assistive technology. */
  label: string;
  /** Some edits are not saved yet. */
  saving?: boolean;
  /** Takes the place of the icon when there is a problem, see `SaveNotice`. */
  children?: React.ReactNode;
};

/**
 * Whether writing is saved, as one icon.
 *
 * @example
 * <SaveIndicator label="Saved" />
 * <SaveIndicator label="Offline"><SaveNotice {...notice} /></SaveIndicator>
 */
export function SaveIndicator({
  children,
  label,
  saving = false,
}: SaveIndicatorProps) {
  return (
    <div
      data-save-status={saving ? "unsaved" : "saved"}
      className="inline-flex pointer-coarse:size-11 size-8 shrink-0 items-center justify-center"
      title={children ? undefined : label}
    >
      <span role="status" aria-atomic="true" className="sr-only">
        {label}
      </span>
      {children ||
        (saving ? (
          <Spinner
            aria-hidden="true"
            className="text-muted-foreground motion-reduce:animate-none"
          />
        ) : (
          <CloudCheckIcon
            aria-hidden="true"
            className="size-4 text-muted-foreground"
          />
        ))}
    </div>
  );
}
