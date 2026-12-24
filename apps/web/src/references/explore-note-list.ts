export function exploreUpdatedLabel(updatedAt: string | undefined) {
  if (!updatedAt || Number.isNaN(Date.parse(updatedAt))) return undefined;
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(
    new Date(updatedAt),
  );
}
