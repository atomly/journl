/**
 * The address that shows another workspace in the same way: a day stays on that
 * day, and a page or folder becomes the list of pages.
 */
export function sameView(
  address: { pathname: string; search: Pick<URLSearchParams, "get"> },
  workspaceId: string,
) {
  const [, , , section, item] = address.pathname.split("/");
  const home = `/w/${workspaceId}`;
  if (section === "journal" && item) return `${home}/journal/${item}`;
  if (section === "explore") return `${home}/explore`;
  if (section === "folders") return `${home}/pages`;
  if (section === "pages")
    return !item && address.search.get("tab") === "folders"
      ? `${home}/pages?tab=folders`
      : `${home}/pages`;
  return `${home}/journal`;
}
