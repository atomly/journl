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

const pickerIsClosed = () =>
  waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "Choose an icon" })).toBeNull(),
  );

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
    await userEvent.click(screen.getByRole("button", { name: "Change icon" }));
    await userEvent.click(
      await screen.findByRole("gridcell", { name: "Mountain" }),
    );
    await pickerIsClosed();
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

/** Every emoji, found by its name or by a related word. */
export const ChooseEmoji = meta.story({
  // The picker loads them on the first click. They are big, so have them ready.
  loaders: [() => import("./emoji")],
  play: async ({ userEvent, args }) => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Change icon" }),
    );
    await userEvent.click(await screen.findByRole("tab", { name: "Emoji" }));
    const search = await screen.findByRole("combobox", {
      name: "Search emoji",
    });
    await userEvent.type(search, "no such thing");
    await expect(screen.queryAllByRole("gridcell")).toHaveLength(0);
    await expect(
      screen.getByText("Nothing for “no such thing”."),
    ).toBeVisible();
    await userEvent.clear(search);
    await userEvent.type(search, "travel");
    await userEvent.click(
      await screen.findByRole("gridcell", { name: "luggage" }),
    );
    await pickerIsClosed();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await expect(args.onSubmit).toHaveBeenCalledWith({
      icon: "🧳",
      name: "Work",
    });
  },
});

/** The keyboard alone can search, move in both directions and choose. */
export const ChooseIconByKeyboard = meta.story({
  play: async ({ userEvent, args }) => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Change icon" }),
    );
    const search = await screen.findByRole("combobox", {
      name: "Search icons",
    });
    await waitFor(() => expect(search).toHaveFocus());
    await expect(
      screen.getByRole("gridcell", { name: "Briefcase business" }),
    ).toHaveAttribute("aria-selected", "true");
    await userEvent.type(search, "travel");
    const found = screen.getAllByRole("gridcell");
    await userEvent.keyboard("{ArrowDown}{ArrowRight}");
    await expect(search).toHaveAttribute("aria-activedescendant", found[8]?.id);
    await userEvent.keyboard("{Enter}");
    await pickerIsClosed();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await expect(args.onSubmit).toHaveBeenCalledWith({
      icon: expect.not.stringMatching("BriefcaseBusiness"),
      name: "Work",
    });
  },
});

/** A workspace always has an icon, so removing it brings back the house. */
export const RemoveIcon = meta.story({
  play: async ({ userEvent, args }) => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Change icon" }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Remove icon" }),
    );
    await pickerIsClosed();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await expect(args.onSubmit).toHaveBeenCalledWith({
      icon: "House",
      name: "Work",
    });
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
