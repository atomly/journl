const scope = /^\/w\/([A-Za-z0-9_-]+)(?=\/|$)/;
const content = /^\/(?:pages|folders|journal|explore)(?=[/?#]|$)/;

export function workspaceIdFromPath(pathname: string) {
  return scope.exec(pathname)?.[1] ?? "";
}

export function withinWorkspace(pathname: string) {
  return pathname.replace(scope, "") || "/";
}

/** Scope only local content. A reference can already point to a different workspace. */
export function workspacePath(path: string, workspaceId: string) {
  if (!workspaceId || !content.test(path)) return path;
  return `/w/${encodeURIComponent(workspaceId)}${path}`;
}

/**
 * How much of a page a link preloads, for `prefetch` on a Next.js link. Pages
 * and Explore load their content in the browser, so the whole page can be
 * preloaded without showing old content. Others stop at their loading file.
 */
export function linkPrefetch(href: string) {
  return /^\/(?:pages(?:\?.*)?|explore)$/.test(withinWorkspace(href))
    ? true
    : undefined;
}

/** Keep the view, never a source workspace's entity ID, filter or block selection. */
export function switchWorkspacePath(pathname: string, workspaceId: string) {
  const url = new URL(withinWorkspace(pathname), "https://journl.invalid");
  const path = url.pathname;
  let view = "/journal";
  if (/^\/journal\/\d{4}-\d{2}-\d{2}$/.test(path)) view = path;
  else if (/^\/explore(?:\/|$)/.test(path)) view = "/explore";
  else if (/^\/(?:pages|folders)(?:\/|$)/.test(path)) {
    view =
      path === "/pages" && url.searchParams.get("tab") === "folders"
        ? "/pages?tab=folders"
        : "/pages";
  }
  return workspacePath(view, workspaceId);
}
