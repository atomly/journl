/** Shown instead of the editor when the saved writing of a date is damaged. */
export function UnreadableEntry({ children }: { children?: React.ReactNode }) {
  return (
    <div className="space-y-4" data-journal-content-unavailable>
      {children}
      <p role="status" className="text-muted-foreground text-sm">
        This entry could not be opened safely. Its saved content is unchanged.
        Other entries are still available.
      </p>
    </div>
  );
}
