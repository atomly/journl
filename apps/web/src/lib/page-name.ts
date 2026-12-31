/** What the app calls a page, also while it has no title. */
export function pageName(title: string | null | undefined) {
  return title || "New page";
}
