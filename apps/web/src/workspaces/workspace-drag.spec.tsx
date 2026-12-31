// @vitest-environment jsdom

import { Toaster } from "@acme/ui/toast";
import { initTRPC } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import SuperJSON from "superjson";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { z } from "zod/v4";
import { dropSpot, useTreeItem, useTreeRoot } from "~/components/tree-drag";
import { useTreeChildren } from "~/hooks/use-tree-children";
import type { TreePage } from "~/lib/tree-model";
import { TRPCReactProvider } from "~/trpc/react";
import { LoadedWorkspaces } from "./use-workspaces";
import { useSidebarWorkspace, WorkspaceDragProvider } from "./workspace-drag";
import { WorkspaceScope } from "./workspace-scope";
import { SHOW_WORKSPACE_AFTER_MS } from "./workspace-tabs";

vi.mock("~/env", () => ({ env: { NODE_ENV: "test" } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const workspaces = ["Garden", "Work"].map((name, position) => ({
  icon: "House",
  id: name,
  lastUsedAt: new Date(0),
  name,
  position,
}));
/** What the server has. */
let pages: Record<string, string[]>;
/** What was sent to it to move something. */
let moves: string[];

const t = initTRPC
  .context<{ workspaceId: string }>()
  .create({ transformer: SuperJSON });
const router = t.router({
  tree: t.router({
    getChildrenPaginated: t.procedure.query(({ ctx }) => ({
      items: (pages[ctx.workspaceId] ?? []).map((name) => ({
        edge_id: name,
        kind: "page",
        node_id: name,
        page: { edge_id: name, id: name, node_id: name, title: name },
        parent_node_id: null,
      })),
      resetRequired: false,
    })),
    moveItem: t.procedure
      .input(z.object({ node_id: z.string() }).loose())
      .mutation(({ ctx, input: { node_id } }) => {
        moves.push("tree.moveItem");
        const others = pages[ctx.workspaceId]?.filter((id) => id !== node_id);
        pages[ctx.workspaceId] = [node_id, ...(others ?? [])];
      }),
  }),
  workspace: t.router({
    list: t.procedure.query(() => workspaces),
    move: t.procedure.mutation(() => {
      moves.push("workspace.move");
      throw new Error("The server is down");
    }),
  }),
});

function Row({ page }: { page: TreePage }) {
  const { handleProps, itemProps, rowProps } = useTreeItem({
    edgeId: page.edge_id,
    item: { kind: "page", nodeId: page.node_id },
    label: page.title,
    parentNodeId: null,
  });
  return (
    <li {...itemProps} {...rowProps} {...handleProps}>
      {page.title}
    </li>
  );
}

const noFolders = {};
const setFolderOpen = () => {};
function Pages({ hidden }: { hidden?: boolean }) {
  const { items } = useTreeChildren({ parentNodeId: null });
  const { ref } = useTreeRoot({
    fill: true,
    indent: 12,
    openFolders: noFolders,
    parentNodeId: null,
    setFolderOpen,
  });
  return (
    <ul ref={ref} hidden={hidden}>
      {items.map((item) =>
        item.kind === "page" ? (
          <Row key={item.node_id} page={item.page} />
        ) : null,
      )}
    </ul>
  );
}

function Sidebar() {
  const { visiting } = useSidebarWorkspace();
  return (
    <>
      {workspaces.map(({ id, name }) => (
        <span key={id} {...dropSpot(id)}>
          {name}
        </span>
      ))}
      <Pages hidden={!!visiting} />
      {visiting && (
        <WorkspaceScope id={visiting}>
          <Pages />
        </WorkspaceScope>
      )}
    </>
  );
}

const ROW_HEIGHT = 36;
/** The icons are beside the pages, one above the other. */
const ICONS_LEFT = 400;
const icon = (name: string) => ({
  clientX: ICONS_LEFT + 10,
  clientY:
    workspaces.findIndex((workspace) => workspace.name === name) * ROW_HEIGHT +
    10,
});
const row = (index: number) => ({
  clientX: 80,
  clientY: (index + 0.6) * ROW_HEIGHT,
});

let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  pages = {
    Garden: ["Seed list", "Watering", "Budget"],
    Work: ["Brief", "Notes"],
  };
  moves = [];
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    return fetchRequestHandler({
      createContext: () => ({
        workspaceId: req.headers.get("x-workspace-id") ?? "",
      }),
      endpoint: "/api/trpc",
      req,
      router,
    });
  });
  // jsdom has no layout.
  document.elementsFromPoint = (x, y) => {
    const spots = document.querySelectorAll("[data-drop-spot]");
    const spot = spots[Math.floor(y / ROW_HEIGHT)];
    return x >= ICONS_LEFT && spot ? [spot] : [];
  };
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      const list = this.closest("ul");
      const item = this.closest("li");
      const rows = [...(list?.children ?? [])];
      return item
        ? new DOMRect(0, rows.indexOf(item) * ROW_HEIGHT, 200, ROW_HEIGHT)
        : new DOMRect(0, 0, 200, 300);
    },
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(() =>
    root.render(
      <Toaster>
        <TRPCReactProvider owner={crypto.randomUUID()}>
          <LoadedWorkspaces value={workspaces}>
            <WorkspaceScope id="Garden">
              <WorkspaceDragProvider>
                <Sidebar />
              </WorkspaceDragProvider>
            </WorkspaceScope>
          </LoadedWorkspaces>
        </TRPCReactProvider>
      </Toaster>,
    ),
  );
  await shows(["Seed list", "Watering", "Budget"]);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
    // dnd-kit removes its document listeners 50 ms after a sensor detaches.
    await vi.advanceTimersByTimeAsync(60);
  });
  container.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "elementsFromPoint");
});

/** The pages that the sidebar shows, from top to bottom. */
const shows = (names: string[]) =>
  vi.waitFor(async () => {
    await act(() => vi.advanceTimersByTimeAsync(20));
    expect(
      [...container.querySelectorAll("ul:not([hidden]) li")].map(
        (item) => item.textContent,
      ),
    ).toEqual(names);
  });

const mouse = (
  type: string,
  at: { clientX: number; clientY: number },
  target: EventTarget = document,
) =>
  act(async () => {
    target.dispatchEvent(
      new MouseEvent(type, { bubbles: true, cancelable: true, ...at }),
    );
    await vi.advanceTimersByTimeAsync(20);
  });

/** Pick up the last page and hold it over the other workspace until it shows. */
async function carryBudgetToWork() {
  const budget = container.querySelector('[data-tree-row="Budget"]');
  if (!budget) throw new Error("The page is missing");
  await mouse("mousedown", row(2), budget);
  await mouse("mousemove", icon("Work"));
  await act(() => vi.advanceTimersByTimeAsync(SHOW_WORKSPACE_AFTER_MS));
  await shows(["Brief", "Notes"]);
}

test.each([
  [
    "Escape",
    () =>
      act(async () => {
        document.dispatchEvent(
          new KeyboardEvent("keydown", { code: "Escape" }),
        );
      }),
  ],
  [
    "letting go outside the sidebar",
    () => mouse("mouseup", { clientX: 900, clientY: 600 }),
  ],
])("%s returns to the first workspace and moves nothing", async (_, end) => {
  await carryBudgetToWork();
  await mouse("mousemove", row(1));
  await mouse("mousemove", { clientX: 900, clientY: 600 });
  await end();
  await shows(["Seed list", "Watering", "Budget"]);
  await mouse("mouseup", { clientX: 900, clientY: 600 });
  expect(moves).toEqual([]);
});

test("letting go on the icon it came from puts it at the top there", async () => {
  await carryBudgetToWork();
  await mouse("mousemove", icon("Garden"));
  await mouse("mouseup", icon("Garden"));
  await shows(["Budget", "Seed list", "Watering"]);
  expect(moves).toEqual(["tree.moveItem"]);
});

test("a move that fails returns to the workspace it started in", async () => {
  await carryBudgetToWork();
  await mouse("mouseup", icon("Work"));
  await shows(["Seed list", "Watering", "Budget"]);
  expect(moves).toEqual(["workspace.move"]);
  expect(document.body.textContent).toContain("Couldn’t move this.");
});
