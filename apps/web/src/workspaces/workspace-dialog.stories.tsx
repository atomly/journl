import { useState } from "react";
import { expect, fn, screen, waitFor } from "storybook/test";
import preview from "../../.storybook/preview";
import { WorkspaceDialog } from "./workspace-dialog";

const personal = { icon: "House", id: "personal", name: "Personal" };
const work = { icon: "BriefcaseBusiness", id: "work", name: "Work" };
const meta = preview.meta({
  args: {
    contents: {
      data: { entries: 14, folders: 2, pages: 1 },
      isError: false,
      refetch: fn(),
    },
    items: [personal, work],
    onRemove: fn(async () => {}),
    onSave: fn(async () => {}),
    onViewChange: fn(),
    view: { kind: "create" },
  },
  component: WorkspaceDialog,
  render: function Render(args) {
    const [view, setView] = useState(args.view);
    return (
      <WorkspaceDialog
        {...args}
        view={view}
        onViewChange={(next) => {
          args.onViewChange(next);
          setView(next);
        }}
      />
    );
  },
});

export const Create = meta.story({
  play: async ({ userEvent, args }) => {
    await expect(
      await screen.findByRole("button", { name: "Create" }),
    ).toBeDisabled();
    await userEvent.type(
      screen.getByRole("textbox", { name: "Name" }),
      "Travel",
    );
    await userEvent.click(screen.getByRole("button", { name: "Mountain" }));
    const dialog = screen.getByRole("dialog", { name: "New workspace" });
    await userEvent.click(screen.getByRole("button", { name: "Create" }));
    await expect(args.onSave).toHaveBeenCalledWith(
      { icon: "Mountain", name: "Travel" },
      undefined,
    );
    await expect(args.onViewChange).toHaveBeenCalledWith(null);
    // It must not turn into an empty box while it fades out.
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await expect(dialog).toHaveTextContent("New workspace");
  },
});

/** A mistake in the emoji field can't block saving from the other tab. */
export const InvalidEmoji = meta.story({
  args: { view: { item: work, kind: "edit" } },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Emoji" }));
    await userEvent.type(
      screen.getByRole("textbox", { name: "Another emoji" }),
      "abc",
    );
    await expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter one emoji.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Icons" }));
    await expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  },
});

/** The dialog stays open with what was typed. */
export const SaveError = meta.story({
  args: {
    onSave: fn(async () => {
      throw new Error("Offline");
    }),
    view: { item: work, kind: "edit" },
  },
  play: async ({ userEvent }) => {
    const name = await screen.findByRole("textbox", { name: "Name" });
    await userEvent.type(name, " trips");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    const alert = await screen.findByRole("alert");
    // The dialog can still be fading in.
    await waitFor(() => expect(alert).toBeVisible());
    await expect(name).toHaveValue("Work trips");
  },
});

export const OnlyWorkspace = meta.story({
  args: { items: [personal], view: { item: personal, kind: "edit" } },
  play: async () => {
    await screen.findByRole("button", { name: "Save" });
    await expect(screen.queryByRole("button", { name: "Delete…" })).toBeNull();
  },
});

export const Delete = meta.story({
  args: { view: { item: work, kind: "edit" } },
  play: async ({ userEvent, args }) => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Delete…" }),
    );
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
    await expect(args.onRemove).toHaveBeenCalledWith(work);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  },
});

/** Nothing can be deleted before its contents are known. */
export const DeleteWithoutCounts = meta.story({
  args: {
    contents: { isError: true, refetch: fn() },
    view: { item: work, kind: "delete" },
  },
  play: async ({ userEvent, args }) => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Try again" }),
    );
    await expect(args.contents.refetch).toHaveBeenCalled();
    await expect(
      screen.getByRole("button", { name: "Delete workspace" }),
    ).toBeDisabled();
  },
});
