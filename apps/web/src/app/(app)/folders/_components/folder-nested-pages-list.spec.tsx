// @vitest-environment jsdom

import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  afterEach,
  beforeEach,
  expect,
  onTestFinished,
  test,
  vi,
} from "vitest";
import { FolderNestedPagesList } from "~/app/(app)/folders/_components/folder-nested-pages-list";
import { EditorOwnerProvider } from "~/components/editor/editor-writes";

const move = vi.hoisted(() => vi.fn());
vi.mock("~/workspaces/workspace-scope", () => ({
  useWorkspaceId: () => "w",
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/w/w/pages" }));
vi.mock("~/app/(app)/@appSidebar/_components/app-sidebar-provider", () => ({
  useNavigationSidebar: () => ({ isMobile: false, setOpenMobile: vi.fn() }),
}));
vi.mock("~/app/(app)/@appSidebar/_components/app-sidebar-tree-actions", () => ({
  AppSidebarTreeActions: () => null,
}));
vi.mock("~/app/(app)/@appSidebar/_components/delete-folder-button", () => ({
  DeleteFolderDialog: ({
    children,
    open,
  }: {
    children: ReactNode;
    open: boolean;
  }) => (
    <div>
      {children}
      {open && <div role="dialog">Delete folder</div>}
    </div>
  ),
}));
vi.mock("~/app/(app)/@appSidebar/_components/delete-page-button", () => ({
  DeletePageDialog: ({
    children,
    open,
  }: {
    children: ReactNode;
    open: boolean;
  }) => (
    <div>
      {children}
      {open && <div role="dialog">Delete page</div>}
    </div>
  ),
}));
vi.mock("~/workspaces/use-workspaces", () => ({
  useTopLevelName: () => "Personal",
  useWorkspaces: () => ({ active: undefined, list: [] }),
}));
vi.mock("~/env", () => ({ env: {} }));
vi.mock("~/trpc/react", () => ({
  createApiClient: () => ({}),
  useTRPC: () => {
    const mutation = { mutationKey: () => [], mutationOptions: () => ({}) };
    const query = {
      infiniteQueryFilter: () => ({}),
      infiniteQueryOptions: (input: { parent_node_id: string | null }) => input,
    };
    return {
      folders: { getByUser: { queryOptions: () => ({}) }, rename: mutation },
      tree: {
        getChildrenPaginated: query,
        getNestedPagesPaginated: query,
        moveItem: mutation,
      },
    };
  },
}));
vi.mock("@tanstack/react-query", () => ({
  useInfiniteQuery: ({
    parent_node_id,
  }: {
    parent_node_id: string | null;
  }) => ({
    data: {
      pages: [
        {
          items:
            parent_node_id !== "folder-node"
              ? [
                  {
                    edge_id: "page-edge",
                    kind: "page",
                    node_id: "page-node",
                    page: {
                      edge_id: "page-edge",
                      id: "page",
                      node_id: "page-node",
                      title: "A page",
                      updated_at: "2026-01-01",
                    },
                    parent_node_id: null,
                  },
                  {
                    edge_id: "folder-edge",
                    folder: {
                      edge_id: "folder-edge",
                      id: "folder",
                      name: "A folder",
                      node_id: "folder-node",
                      updated_at: "2026-01-01",
                    },
                    kind: "folder",
                    node_id: "folder-node",
                    parent_node_id: null,
                  },
                ]
              : [],
        },
      ],
    },
    hasNextPage: false,
    isFetchingNextPage: false,
    isPending: false,
  }),
  useIsMutating: () => 0,
  useMutation: () => ({ mutate: move }),
  useQuery: () => ({}),
  useQueryClient: () => ({ getQueriesData: () => [] }),
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

test.each([
  ["Page", "Rename", "click"],
  ["Page", "Delete", "click"],
  ["Folder", "Rename", "click"],
  ["Folder", "Delete", "click"],
  ["Page", "Rename", "Enter"],
  ["Page", "Delete", "Enter"],
  ["Folder", "Rename", "Enter"],
  ["Folder", "Delete", "Enter"],
])("%s settings %s works via %s", async (kind, action, activation) => {
  await act(async () =>
    root.render(
      <EditorOwnerProvider owner="ada">
        <FolderNestedPagesList />
      </EditorOwnerProvider>,
    ),
  );
  const trigger = container.querySelector<HTMLButtonElement>(
    `button[aria-label='${kind} settings']`,
  );
  expect(trigger).not.toBeNull();
  await act(async () => trigger?.click());
  const item = Array.from(
    document.querySelectorAll<HTMLElement>("[role=menuitem]"),
  ).find((element) => element.textContent === action);
  expect(item).toBeDefined();
  await act(async () => {
    if (activation === "click") item?.click();
    else {
      item?.focus();
      item?.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "Enter" }),
      );
    }
  });
  if (action === "Rename") {
    const input = container.querySelector<HTMLInputElement>(
      "input:not([type=hidden])",
    );
    expect(input?.value).toBe(kind === "Page" ? "A page" : "A folder");
    expect(document.activeElement).toBe(input);
  } else {
    expect(container.querySelector("[role=dialog]")?.textContent).toBe(
      kind === "Page" ? "Delete page" : "Delete folder",
    );
  }
});

test("a folder's own page shows where a page lands, and moves it there", async () => {
  // jsdom has no layout. The page is above the folder.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      const isFolder = !!this.closest('[data-tree-item="folder-node"]');
      const isRow = !!this.closest("[data-tree-item]");
      return new DOMRect(0, isFolder ? 36 : 0, 200, isRow ? 36 : 72);
    },
  );
  onTestFinished(() => void vi.restoreAllMocks());
  await act(async () =>
    root.render(
      <EditorOwnerProvider owner="ada">
        <FolderNestedPagesList rootParentNodeId="recipes" />
      </EditorOwnerProvider>,
    ),
  );
  const mouse = (target: EventTarget | null, type: string, clientY: number) =>
    act(async () => {
      target?.dispatchEvent(
        new MouseEvent(type, { bubbles: true, clientX: 80, clientY }),
      );
      await new Promise(requestAnimationFrame);
    });
  await mouse(
    container.querySelector("a[href='/w/w/pages/page']"),
    "mousedown",
    18,
  );
  await mouse(document, "mousemove", 70);
  expect(
    container.querySelector('[data-slot="tree-drop-line"]'),
  ).not.toBeNull();
  await mouse(document, "mouseup", 70);
  expect(move).toHaveBeenCalledExactlyOnceWith({
    destination: {
      anchor_edge_id: "folder-edge",
      parent_node_id: "recipes",
      position: "after",
    },
    node_id: "page-node",
  });
});
