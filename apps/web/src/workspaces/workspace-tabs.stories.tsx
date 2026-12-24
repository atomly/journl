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

/** Dots appear from the fifth workspace. They look around without switching. */
export const Groups = meta.story({
  args: {
    items: [
      ...items,
      tab("Books", "BookOpen"),
      tab("Music", "Music"),
      tab("Family", "Heart"),
      tab("Photography", "Camera"),
      tab("Cooking", "Coffee"),
      tab("Languages", "Globe"),
    ],
  },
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
