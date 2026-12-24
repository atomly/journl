export type MoveFolder = {
  name: string;
  node_id: string;
  parent_node_id: string | null;
};

/** A workspace, as a place that something can move to. */
export type MoveGroup = {
  /** Left out for things that don't go in folders. */
  folders?: readonly MoveFolder[];
  /** The folder the item is in, or `null` at the top. Only in its workspace. */
  here?: string | null;
  /** Why nothing can move here now. */
  unavailable?: string;
  workspace: { icon: string; id: string; name: string };
};

export type MoveRow = {
  depth: number;
  disabled: boolean;
  /** Whether its folders show. Only for a workspace that has any. */
  expanded?: boolean;
  /** `null` means the top of the workspace. */
  folderId: string | null;
  group: MoveGroup;
  here: boolean;
  id: string;
  /** The path of a folder in search results, and otherwise its name. */
  label: string;
};

const nameOf = (folder: MoveFolder) => folder.name || "New folder";

/** The folders of a workspace in the order of its tree, by name. */
function walk(folders: readonly MoveFolder[], movingId: string | undefined) {
  const children = new Map<string | null, MoveFolder[]>();
  for (const folder of folders) {
    const siblings = children.get(folder.parent_node_id) ?? [];
    siblings.push(folder);
    children.set(folder.parent_node_id, siblings);
  }
  const found: { folder: MoveFolder; path: string[] }[] = [];
  const visit = (parentId: string | null, path: string[]) => {
    const siblings = children.get(parentId) ?? [];
    // Broken data can contain a cycle. Each parent is visited once.
    children.delete(parentId);
    for (const folder of [...siblings].sort((a, b) =>
      nameOf(a).localeCompare(nameOf(b)),
    )) {
      // A folder can't go into itself, or into anything in it.
      if (folder.node_id === movingId) continue;
      const own = [...path, nameOf(folder)];
      found.push({ folder, path: own });
      visit(folder.node_id, own);
    }
  };
  visit(null, []);
  return found;
}

const includes = (text: string, query: string) =>
  text.toLocaleLowerCase().includes(query);

/**
 * The list of places to move something to: each workspace, followed by its
 * folders when it is expanded.
 *
 * A search looks through the folders of every workspace, and keeps the name of
 * the workspace above its results.
 */
export function listMoveRows({
  expanded,
  groups,
  movingId,
  query,
}: {
  expanded: ReadonlySet<string>;
  groups: readonly MoveGroup[];
  /** The folder that moves, if it is one. */
  movingId?: string;
  query: string;
}): MoveRow[] {
  const search = query.trim().toLocaleLowerCase();
  return groups.flatMap((group) => {
    const { folders, here, unavailable, workspace } = group;
    const all = walk(folders ?? [], movingId);
    const matches = search
      ? all.filter(({ path }) => includes(path.join(" "), search))
      : all;
    if (search && !matches.length && !includes(workspace.name, search))
      return [];
    const open = !!search || expanded.has(workspace.id);
    const row = (folderId: string | null) => ({
      disabled: here === folderId || !!unavailable,
      folderId,
      group,
      here: here === folderId,
      id: `${workspace.id}/${folderId ?? ""}`,
    });
    return [
      {
        ...row(null),
        depth: 0,
        expanded: !search && all.length ? open : undefined,
        label: workspace.name,
      },
      ...(open ? matches : []).map(({ folder, path }) => ({
        ...row(folder.node_id),
        depth: search ? 1 : path.length,
        label: search ? path.join(" / ") : nameOf(folder),
      })),
    ];
  });
}

/** The row to start on: the best match of a search, or else the first one. */
export function firstMoveRow(rows: readonly MoveRow[], query: string) {
  const search = query.trim().toLocaleLowerCase();
  const free = rows.filter((row) => !row.disabled);
  return (search && free.find((row) => includes(row.label, search))) || free[0];
}
