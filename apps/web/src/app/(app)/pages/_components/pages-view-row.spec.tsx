// @vitest-environment jsdom

import { Toaster } from "@acme/ui/toast";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test, vi } from "vitest";
import { EditorOwnerProvider } from "~/components/editor/editor-writes";
import { TRPCReactProvider } from "~/trpc/react";
import { WorkspaceScope } from "~/workspaces/workspace-scope";
import { PagesTable } from "./pages-table";
import { PagesViewRow } from "./pages-view-row";

vi.mock("~/env", () => ({ env: { NODE_ENV: "test" } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/w/home/pages",
  useRouter: () => ({ push: vi.fn() }),
}));

test("a page that cannot be duplicated says so", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const fetch = vi.fn(() => Promise.reject(new TypeError("Failed to fetch")));
  vi.stubGlobal("fetch", fetch);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  onTestFinished(async () => {
    await act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });
  await act(() =>
    root.render(
      <Toaster>
        <TRPCReactProvider owner="ada">
          <WorkspaceScope id="home">
            <EditorOwnerProvider owner="ada">
              <PagesTable
                columns={["Name", "Folder"]}
                label="Pages"
                pending={false}
              >
                <PagesViewRow
                  page={{
                    created_at: "2026-12-01",
                    document_id: "garden-document",
                    edge_id: "garden-edge",
                    folder_id: null,
                    folder_name: null,
                    id: "garden",
                    node_id: "garden-node",
                    parent_node_id: null,
                    title: "Small balcony garden",
                    updated_at: "2026-12-01",
                    user_id: "ada",
                    workspace_id: "home",
                  }}
                  tone="neutral"
                  onMove={() => {}}
                />
              </PagesTable>
            </EditorOwnerProvider>
          </WorkspaceScope>
        </TRPCReactProvider>
      </Toaster>,
    ),
  );
  await act(async () =>
    container
      .querySelector<HTMLElement>("button[aria-label^='Actions for']")
      ?.click(),
  );
  const duplicate = [
    ...document.querySelectorAll<HTMLElement>("[role=menuitem]"),
  ].find((item) => item.textContent === "Duplicate");
  await act(async () => duplicate?.click());
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain(
      "Couldn't duplicate the page. Please try again.",
    ),
  );
  expect(fetch).toHaveBeenCalledOnce();
});
