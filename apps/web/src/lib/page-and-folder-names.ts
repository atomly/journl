/** What the app calls a page, also while it has no title. */
export function pageName(title: string | null | undefined) {
  return title || "New page";
}

/** What the app calls a folder, also while it has no name. */
export function folderName(name: string | null | undefined) {
  return name || "New folder";
}
