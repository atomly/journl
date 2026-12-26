import { type ComponentProps, useState } from "react";
import { expect, fn, screen, waitFor } from "storybook/test";
import preview from "../../.storybook/preview";
import {
  DeleteWorkspaceForm,
  WorkspaceDialog,
  WorkspaceForm,
} from "./workspace-dialog";

/** Closes like in the app, so a story can check what is left on screen. */
function Example(props: ComponentProps<typeof WorkspaceForm>) {
  const [open, setOpen] = useState(true);
  return (
    <WorkspaceDialog open={open} onOpenChange={setOpen}>
      <WorkspaceForm
        {...props}
        onCancel={() => {
          props.onCancel();
          setOpen(false);
        }}
      />
    </WorkspaceDialog>
  );
}

const meta = preview.meta({
  args: {
    defaultValue: { icon: "BriefcaseBusiness", name: "Work" },
    onCancel: fn(),
    onDelete: fn(),
    onSubmit: fn(),
    submitLabel: "Save",
    title: "Edit workspace",
  },
  component: WorkspaceForm,
  render: (args) => <Example {...args} />,
});

export const Create = meta.story({
  args: {
    defaultValue: { icon: "House", name: "" },
    onDelete: undefined,
    submitLabel: "Create",
    title: "New workspace",
  },
  play: async ({ userEvent, args }) => {
    const create = await screen.findByRole("button", { name: "Create" });
    await expect(create).toBeDisabled();
    await expect(screen.queryByRole("button", { name: "Delete…" })).toBeNull();
    await userEvent.type(
      screen.getByRole("textbox", { name: "Name" }),
      "Travel",
    );
    const mountain = screen.getByRole("button", { name: "Mountain" });
    await userEvent.click(mountain);
    // Pressing it again keeps it: a workspace always has an icon.
    await userEvent.click(mountain);
    await expect(mountain).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(create);
    await expect(args.onSubmit).toHaveBeenCalledWith({
      icon: "Mountain",
      name: "Travel",
    });
  },
});

export const Edit = meta.story({
  play: async ({ userEvent, args }) => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Delete…" }),
    );
    await expect(args.onDelete).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  },
});

/** A mistake in the emoji field can't block saving from the other tab. */
export const InvalidEmoji = meta.story({
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("tab", { name: "Emoji" }));
    await userEvent.type(
      screen.getByRole("textbox", { name: "Another emoji" }),
      "abc",
    );
    await expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter one emoji.",
    );
    await expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.click(screen.getByRole("tab", { name: "Icons" }));
    await expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  },
});

export const SaveError = meta.story({
  args: { failed: true },
  play: async () => {
    const alert = await screen.findByRole("alert");
    // The dialog can still be fading in.
    await waitFor(() => expect(alert).toBeVisible());
    await expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  },
});

const onDelete = fn();
const onRetry = fn();
export const Delete = meta.story({
  play: async ({ userEvent }) => {
    await waitFor(() =>
      expect(
        screen.getByText(/1 page, 2 folders and 14 journal entries/),
      ).toBeVisible(),
    );
    const remove = screen.getByRole("button", { name: "Delete workspace" });
    await expect(remove).toBeDisabled();
    await userEvent.type(
      screen.getByRole("textbox", { name: "Type Work to confirm" }),
      "Work",
    );
    await userEvent.click(remove);
    await expect(onDelete).toHaveBeenCalled();
  },
  render: ({ onCancel }) => (
    <WorkspaceDialog defaultOpen>
      <DeleteWorkspaceForm
        name="Work"
        contents={{ entries: 14, folders: 2, pages: 1 }}
        onCancel={onCancel}
        onRetry={onRetry}
        onSubmit={onDelete}
      />
    </WorkspaceDialog>
  ),
});

/** Nothing can be deleted before its contents are known. */
export const DeleteWithoutCounts = meta.story({
  play: async ({ userEvent }) => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Try again" }),
    );
    await expect(onRetry).toHaveBeenCalled();
    await expect(
      screen.getByRole("button", { name: "Delete workspace" }),
    ).toBeDisabled();
  },
  render: ({ onCancel }) => (
    <WorkspaceDialog defaultOpen>
      <DeleteWorkspaceForm
        name="Work"
        contents={null}
        onCancel={onCancel}
        onRetry={onRetry}
        onSubmit={onDelete}
      />
    </WorkspaceDialog>
  ),
});
