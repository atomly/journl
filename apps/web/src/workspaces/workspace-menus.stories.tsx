import type { ComponentProps } from "react";
import { expect, fn, screen, waitFor } from "storybook/test";
import preview from "../../.storybook/preview";
import { WorkspaceHeading, WorkspaceMenu } from "./workspace-menus";

const personal = { icon: "House", id: "personal", name: "Personal" };
const work = { icon: "BriefcaseBusiness", id: "work", name: "Work" };
const meta = preview.meta({
  args: {
    current: personal,
    items: [personal, work, { icon: "🌿", id: "garden", name: "Garden club" }],
    onCreate: fn(),
    onEdit: fn(),
    onSelect: fn(),
  },
  component: WorkspaceMenu,
});

export const HeaderMenu = meta.story({
  play: async ({ canvas, userEvent, args }) => {
    const trigger = canvas.getByRole("button", {
      name: "Switch workspace, current workspace Personal",
    });
    await userEvent.click(trigger);
    await userEvent.click(
      await screen.findByRole("button", { name: "Edit Work" }),
    );
    await expect(args.onEdit).toHaveBeenCalledWith(work);
    await userEvent.click(trigger);
    await userEvent.click(await screen.findByRole("button", { name: "Work" }));
    await expect(args.onSelect).toHaveBeenCalledWith("work");
    // Leave it open, so the accessibility check covers the list too.
    await userEvent.click(trigger);
    await waitFor(() =>
      expect(screen.getByRole("dialog", { name: "Workspaces" })).toBeVisible(),
    );
  },
});

const onDelete = fn();
const renderHeading = (args: ComponentProps<typeof WorkspaceMenu>) => (
  <div className="w-60 rounded-2xl bg-sidebar p-3 text-sidebar-foreground">
    <WorkspaceHeading {...args} onDelete={onDelete} />
  </div>
);

export const SidebarHeading = meta.story({
  play: async ({ canvas, userEvent, args }) => {
    const trigger = canvas.getByRole("button", { name: "Personal workspace" });
    await userEvent.click(trigger);
    await expect(
      await screen.findByRole("menuitemradio", { name: "Personal" }),
    ).toBeChecked();
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Work" }));
    await expect(args.onSelect).toHaveBeenCalledWith("work");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await userEvent.click(trigger);
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Delete workspace…" }),
    );
    await expect(onDelete).toHaveBeenCalledWith(personal);
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  },
  render: renderHeading,
});

export const SidebarHeadingWithOneWorkspace = meta.story({
  args: { items: [personal] },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Personal workspace" }),
    );
    await screen.findByRole("menu");
    await expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["Edit workspace", "New workspace"]);
    await expect(screen.queryByRole("menuitemradio")).toBeNull();
    await userEvent.click(
      screen.getByRole("menuitem", { name: "New workspace" }),
    );
    await expect(args.onCreate).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  },
  render: renderHeading,
});
