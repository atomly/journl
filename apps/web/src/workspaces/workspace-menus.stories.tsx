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
export const SidebarHeading = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Personal workspace" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Delete workspace…" }),
    );
    await expect(onDelete).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  },
  render: ({ onEdit }) => (
    <div className="w-52 rounded-2xl bg-sidebar p-3 text-sidebar-foreground">
      <WorkspaceHeading
        item={personal}
        onDelete={onDelete}
        onEdit={() => onEdit(personal)}
      />
    </div>
  ),
});
