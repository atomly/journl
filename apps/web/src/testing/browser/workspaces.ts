import type { Page } from "@playwright/test";
import { browserFixture } from "./data";
import { expect } from "./fixtures";

export type BrowserWorkspace = {
  id: string;
  name: string;
};

/** Call the API as the signed-in account, optionally in one workspace. */
export async function callApi(
  page: Page,
  path: string,
  input?: unknown,
  workspaceId?: string,
) {
  const url = `/api/trpc/${path}`;
  const headers: Record<string, string> = workspaceId
    ? { "x-workspace-id": workspaceId }
    : {};
  const response = await (input
    ? page.request.post(url, { data: { json: input }, headers })
    : page.request.get(url, { headers }));
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()).result.data.json;
}

export const addWorkspace = (
  page: Page,
  name: string,
  icon = "Star",
): Promise<BrowserWorkspace> =>
  callApi(page, "workspace.create", { icon, name });

/** Delete the workspaces that a test added. */
export async function removeAddedWorkspaces(page: Page) {
  const list: BrowserWorkspace[] = await callApi(page, "workspace.list");
  const seeded: string[] = Object.values(browserFixture.workspaces);
  for (const { id, name } of list)
    if (!seeded.includes(id))
      await callApi(page, "workspace.remove", { id, name });
}

type Tree = (string | [folder: string, contents: Tree])[];

/** Fill a workspace with pages, and with folders written as `[name, contents]`. */
export async function addPages(
  page: Page,
  workspaceId: string,
  tree: Tree,
  parent: string | null = null,
) {
  for (const entry of tree) {
    const destination = { parent_node_id: parent, position: "after" };
    if (typeof entry === "string") {
      await callApi(
        page,
        "tree.createPage",
        { destination, title: entry },
        workspaceId,
      );
      continue;
    }
    const [name, contents] = entry;
    const folder = await callApi(
      page,
      "tree.createFolder",
      { destination, name },
      workspaceId,
    );
    await addPages(page, workspaceId, contents, folder.node_id);
  }
}

/** Show the sidebar, which phones keep closed. */
export async function openNavigation(page: Page, isMobile: boolean) {
  const sheet = page.getByRole("dialog", { name: "Notebook navigation" });
  if (!isMobile || (await sheet.isVisible())) return;
  await page
    .locator("header")
    .getByRole("button", { exact: true, name: "Toggle Sidebar" })
    .click();
  // It counts as visible while it is still below the screen. A menu that opens
  // in it then follows its button in jumps, also between a press and its release.
  await expect
    .poll(() =>
      sheet.evaluate(
        (element) =>
          !element.hasAttribute("data-starting-style") &&
          element.getAnimations().length === 0,
      ),
    )
    .toBe(true);
}
