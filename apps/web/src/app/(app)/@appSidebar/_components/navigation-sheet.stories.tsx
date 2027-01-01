import { SidebarMenuSub, SidebarProvider } from "@acme/ui/sidebar";
import {
  SwipeAction,
  SwipeActionContent,
  SwipeActionReveal,
} from "@acme/ui/swipe-action";
import {
  expect,
  fireEvent,
  fn,
  screen,
  userEvent,
  waitFor,
} from "storybook/test";
import {
  TreeDragProvider,
  useTreeItem,
  useTreeRoot,
} from "~/components/tree-drag";
import { WorkspaceStrip, WorkspaceTabs } from "~/workspaces/workspace-tabs";
import preview from "../../../../../.storybook/preview";
import { NavigationSheet, NavigationSheetTrigger } from "./navigation-sheet";

function Page({ name }: { name: string }) {
  const { handleProps, isDragging, itemProps, rowProps } = useTreeItem({
    edgeId: name,
    item: { kind: "page", nodeId: name },
    label: name,
    parentNodeId: null,
  });
  return (
    <li {...itemProps}>
      <div {...rowProps}>
        <SwipeAction disabled={isDragging} onFullSwipe={fn()}>
          <SwipeActionReveal>Delete</SwipeActionReveal>
          <SwipeActionContent {...handleProps} className="px-4 py-3">
            {name}
          </SwipeActionContent>
        </SwipeAction>
      </div>
    </li>
  );
}

function Pages({ count }: { count: number }) {
  const { ref } = useTreeRoot({
    indent: 12,
    openFolders: {},
    parentNodeId: null,
    setFolderOpen: fn(),
  });
  return (
    <SidebarMenuSub ref={ref} aria-label="Pages" className="mx-0 px-0">
      {Array.from({ length: count }, (_, index) => (
        <Page key={`page-${index + 1}`} name={`Page ${index + 1}`} />
      ))}
    </SidebarMenuSub>
  );
}

/** The sheet of a phone, with a list of pages in it. */
function Phone({
  count,
  onDrop,
  onReorder,
}: {
  count: number;
  onDrop: () => void;
  onReorder: (ids: string[]) => void;
}) {
  return (
    <SidebarProvider>
      <TreeDragProvider onDrop={onDrop}>
        <NavigationSheet
          footer={
            <WorkspaceTabs>
              <WorkspaceStrip
                currentId="Personal"
                items={["Personal", "Work"].map((name) => ({
                  href: `#${name}`,
                  icon: "Star",
                  id: name,
                  name,
                }))}
                onReorder={onReorder}
                onSelect={fn()}
              />
            </WorkspaceTabs>
          }
        >
          <Pages count={count} />
        </NavigationSheet>
      </TreeDragProvider>
      <header>
        <NavigationSheetTrigger />
      </header>
    </SidebarProvider>
  );
}

const meta = preview.meta({
  args: { count: 40, onDrop: fn(), onReorder: fn() },
  component: Phone,
  globals: { viewport: { value: "mobile" } },
});

const opener = () => screen.getByRole("button", { name: "Toggle Sidebar" });
const sheet = () =>
  screen.queryByRole("dialog", { name: "Notebook navigation" });

async function open() {
  await userEvent.click(opener());
  await waitFor(() => expect(sheet()).toBeVisible());
  // Until it starts to slide in, it has no animation either.
  await waitFor(() =>
    expect(sheet()).not.toHaveAttribute("data-starting-style"),
  );
  await waitFor(() => expect(sheet()?.getAnimations()).toHaveLength(0));
}

async function expectClosed() {
  await waitFor(() => expect(sheet()).toBeNull());
  await waitFor(() => expect(opener()).toHaveFocus());
}

const touchEvents = {
  Down: "touchStart",
  Move: "touchMove",
  Up: "touchEnd",
} as const;

/** Put a finger on something. It stays there until it is lifted. */
async function touch(target: Element) {
  const box = target.getBoundingClientRect();
  const from = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  let at = from;
  const now = () =>
    new Touch({ clientX: at.x, clientY: at.y, identifier: 1, target });
  const send = async (type: "Down" | "Move" | "Up") => {
    const point = { clientX: at.x, clientY: at.y };
    const finger = now();
    const touches = type === "Up" ? [] : [finger];
    await fireEvent[`pointer${type}`](target, {
      ...point,
      isPrimary: true,
      pointerId: 2,
      pointerType: "touch",
    });
    await fireEvent[touchEvents[type]](target, {
      changedTouches: [finger],
      touches,
    });
  };
  await send("Down");
  return {
    lift: () => send("Up"),
    /** Slide to this far from where it came down. */
    slide: async (x: number, y: number) => {
      const before = at;
      for (const part of [0.25, 0.5, 0.75, 1]) {
        at = {
          x: before.x + (from.x + x - before.x) * part,
          y: before.y + (from.y + y - before.y) * part,
        };
        await send("Move");
      }
    },
    touch: now,
  };
}

const page = (name: string) => screen.getByText(name);
const top = () => sheet()?.getBoundingClientRect().top;

/** A button in the header opens it, and gets the focus back. */
export const Buttons = meta.story({
  play: async () => {
    await open();
    await userEvent.click(
      screen.getByRole("button", { name: "Close navigation" }),
    );
    await expectClosed();
    await open();
    await userEvent.keyboard("{Escape}");
    await expectClosed();
  },
});

/** Pulled down from the first pages of the list, it follows and closes. */
export const PullTheList = meta.story({
  play: async () => {
    await open();
    const before = top() ?? 0;
    const finger = await touch(page("Page 2"));
    await finger.slide(0, 200);
    await expect(top()).toBeGreaterThan(before + 150);
    await finger.slide(0, 500);
    await finger.lift();
    await expectClosed();
  },
});

/** A list that is shorter than the sheet can be pulled too. */
export const PullAShortList = meta.story({
  args: { count: 3 },
  play: async () => {
    await open();
    const finger = await touch(page("Page 2"));
    await finger.slide(0, 500);
    await finger.lift();
    await expectClosed();
  },
});

/** Further down in the list, a finger scrolls it and the sheet stays. */
export const ScrolledList = meta.story({
  play: async () => {
    await open();
    const before = top();
    page("Page 20").scrollIntoView();
    const finger = await touch(page("Page 22"));
    await finger.slide(0, 300);
    await expect(top()).toBe(before);
    await finger.lift();
    await expect(sheet()).toBeVisible();
  },
});

/** A finger that goes to the side shows "Delete", also when it goes down a bit. */
export const SwipeAPage = meta.story({
  play: async () => {
    await open();
    const before = top();
    const finger = await touch(page("Page 2"));
    await finger.slide(-70, 30);
    await expect(top()).toBe(before);
    await finger.lift();
    await expect(
      page("Page 2").parentElement?.querySelector(
        "[data-slot=swipe-action-reveal]",
      ),
    ).toBeVisible();
    await expect(top()).toBe(before);
  },
});

/** A page that is held first moves in the list, and the sheet stays. */
export const DragAPage = meta.story({
  play: async ({ args }) => {
    await open();
    const before = top();
    const finger = await touch(page("Page 2"));
    const label = () => document.querySelector('[data-slot="tree-drag-label"]');
    await waitFor(() => expect(label()).toHaveTextContent("Page 2"));
    await finger.slide(0, 160);
    await expect(top()).toBe(before);
    await finger.lift();
    await waitFor(() => expect(args.onDrop).toHaveBeenCalledOnce());
    await expect(sheet()).toBeVisible();
  },
});

/** A second finger elsewhere on the screen doesn't drop the page. */
export const SecondFinger = meta.story({
  play: async ({ args }) => {
    await open();
    const finger = await touch(page("Page 2"));
    const label = () => document.querySelector('[data-slot="tree-drag-label"]');
    await waitFor(() => expect(label()).toHaveTextContent("Page 2"));
    const other = page("Page 6");
    const point = { clientX: 20, clientY: 20, identifier: 2, target: other };
    await fireEvent.touchEnd(other, {
      changedTouches: [new Touch(point)],
      touches: [finger.touch()],
    });
    await expect(label()).toHaveTextContent("Page 2");
    await finger.slide(0, 160);
    await finger.lift();
    await waitFor(() => expect(args.onDrop).toHaveBeenCalledOnce());
  },
});

/** A workspace that is held stays under the finger, and the sheet stays. */
export const DragAWorkspace = meta.story({
  play: async ({ args }) => {
    await open();
    const before = top();
    const icon = screen.getByRole("link", { name: "Personal" });
    const { height, left, top: y, width } = icon.getBoundingClientRect();
    const finger = await touch(icon);
    const lifted = () => document.querySelector(".journl-workspace-lifted");
    await waitFor(() => expect(lifted()).toBeVisible());
    await finger.slide(width, 6);
    await waitFor(() => {
      const box = lifted()?.getBoundingClientRect();
      const x = (box?.left ?? 0) + (box?.width ?? 0) / 2;
      expect(Math.abs(x - (left + width * 1.5))).toBeLessThan(6);
      expect(Math.abs((box?.top ?? 0) - y)).toBeLessThan(height / 2);
    });
    await expect(top()).toBe(before);
    await finger.lift();
    await waitFor(() =>
      expect(args.onReorder).toHaveBeenCalledWith(["Work", "Personal"]),
    );
  },
});
