/**
 * The workspace to open when the address names none.
 *
 * @param workspaces - At least one, as `openWorkspaces` returns them.
 */
export function lastUsedWorkspace<Item extends { lastUsedAt: Date }>(
  workspaces: Item[],
) {
  return workspaces.reduce((latest, item) =>
    item.lastUsedAt > latest.lastUsedAt ? item : latest,
  );
}
