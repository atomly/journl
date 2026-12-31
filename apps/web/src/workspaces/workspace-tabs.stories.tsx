import { expect, fn, waitFor } from "storybook/test";
import preview from "../../.storybook/preview";
import {
  NewWorkspaceButton,
  WorkspaceStrip,
  WorkspaceTabs,
} from "./workspace-tabs";

const tab = (name: string, icon: string) => ({
  href: `#${name}`,
  icon,
  id: name,
  name,
});
const items = [
  tab("Personal", "House"),
  tab("Work", "BriefcaseBusiness"),
  tab("Garden club", "🌿"),
];
const onCreate = fn();
const meta = preview.meta({
  args: {
    currentId: "Personal",
    items,
    onReorder: fn(),
    onSelect: fn(),
  },
  component: WorkspaceStrip,
  decorators: [
    (Story) => (
      <div className="w-52 rounded-2xl bg-sidebar p-3 text-sidebar-foreground">
        <WorkspaceTabs>
          <Story />
          <NewWorkspaceButton onClick={onCreate} />
        </WorkspaceTabs>
      </div>
    ),
  ],
});

export const Switch = meta.story({
  play: async ({ canvas, userEvent, args }) => {
    await expect(
      canvas.getByRole("link", { name: "Personal" }),
    ).toHaveAttribute("aria-current", "true");
    await userEvent.click(canvas.getByRole("link", { name: "Work" }));
    await expect(args.onSelect).toHaveBeenCalledWith("Work");
    await userEvent.click(
      canvas.getByRole("button", { name: "New workspace" }),
    );
    await expect(onCreate).toHaveBeenCalled();
  },
});

export const OnlyOne = meta.story({ args: { items: items.slice(0, 1) } });

const nine = [
  ...items,
  tab("Books", "BookOpen"),
  tab("Music", "Music"),
  tab("Family", "Heart"),
  tab("Photography", "Camera"),
  tab("Cooking", "Coffee"),
  tab("Languages", "Globe"),
];

/** Whether an icon is in the group on screen. */
const inView = (icon: HTMLElement) => {
  const box = icon.getBoundingClientRect();
  return icon.contains(
    document.elementFromPoint(
      box.left + box.width / 2,
      box.top + box.height / 2,
    ),
  );
};

/** Dots appear from the fifth workspace. They look around without switching. */
export const Groups = meta.story({
  args: { items: nine },
  play: async ({ canvas, userEvent, args }) => {
    const group = canvas.getByRole("button", {
      name: "Show workspace group 2 of 3",
    });
    group.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(group).toHaveAttribute("aria-current", "true"));
    await expect(args.onSelect).not.toHaveBeenCalled();
  },
});

export const KeyboardReorder = meta.story({
  play: async ({ canvas, userEvent, args }) => {
    canvas.getByRole("link", { name: "Work" }).focus();
    await userEvent.keyboard("{Alt>}{ArrowLeft}{/Alt}");
    await expect(args.onReorder).toHaveBeenCalledWith([
      "Work",
      "Personal",
      "Garden club",
    ]);
    await expect(args.onSelect).not.toHaveBeenCalled();
  },
});

/** A page is held over Work. The ring fills, and then the sidebar shows Work. */
export const PageHeldOverAWorkspace = meta.story({
  args: { openingId: "Work", receiving: true },
  play: async ({ canvas }) => {
    const ring = (name: string) =>
      canvas
        .getByRole("link", { name })
        .querySelector("svg > rect[pathLength]");
    await expect(ring("Work")).toBeVisible();
    await expect(ring("Personal")).toBeNull();
  },
});

/** The dots grow while someone presses them, so a finger can slide over them. */
export const PressedDots = meta.story({
  args: { items: nine },
  play: async ({ args, canvas, userEvent }) => {
    const dot = canvas.getByRole("button", {
      name: "Show workspace group 2 of 3",
    });
    const { height, left, top, width } = dot.getBoundingClientRect();
    await userEvent.pointer({
      coords: { clientX: left + width / 2, clientY: top + height / 2 },
      keys: "[MouseLeft>]",
      target: dot,
    });
    await waitFor(() => expect(dot).toHaveAttribute("aria-current", "true"));
    await waitFor(() =>
      expect(dot.getBoundingClientRect().height).toBeGreaterThan(height),
    );
    await expect(args.onSelect).not.toHaveBeenCalled();
  },
});

/** A page is held over the edge, which brings up the next group of icons. */
export const PageHeldOverTheEdge = meta.story({
  args: { items: nine, receiving: true },
  play: async ({ args, canvas, userEvent }) => {
    const icon = (name: string) => canvas.getByRole("link", { name });
    await expect(inView(icon("Books"))).toBe(true);
    await expect(inView(icon("Family"))).toBe(false);
    const { height, right, top } = icon("Books").getBoundingClientRect();
    const hold = (clientX: number) =>
      userEvent.pointer({
        coords: { clientX, clientY: top + height / 2 },
        target: icon("Books"),
      });
    await hold(right - 2);
    await waitFor(() => expect(inView(icon("Family"))).toBe(true), {
      timeout: 3000,
    });
    // Away from the edge, this group stays.
    await hold(right - 60);
    await expect(args.onSelect).not.toHaveBeenCalled();
  },
});
