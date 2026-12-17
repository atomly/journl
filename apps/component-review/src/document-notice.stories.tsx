import { expect, fn } from "storybook/test";
import { DocumentNotice } from "../../web/src/components/editor/document-notices";
import preview from "../.storybook/preview";

const meta = preview.meta({
  args: { onDiscard: fn(), onReload: fn(), status: "ready" },
  component: DocumentNotice,
  decorators: [
    (Story) => (
      <div className="max-w-2xl">
        <Story />
      </div>
    ),
  ],
  parameters: {
    docs: {
      description: {
        component:
          "Shown above a page or journal entry while it cannot be edited. Journl renders the same component for every document type.",
      },
    },
  },
  tags: ["ai-generated"],
});

export const Offline = meta.story({
  args: { status: "offline" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent("Offline");
  },
});

export const OutdatedTab = meta.story({
  args: { status: "reload" },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Reload" }));
    await expect(args.onReload).toHaveBeenCalledOnce();
  },
});

export const UnsavedEditsRefused = meta.story({
  args: {
    canDiscard: true,
    issue:
      "Someone else changed the same block. Your draft is still available.",
    status: "conflict",
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "Someone else changed the same block",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Discard unsaved edits and reopen" }),
    );
    await expect(args.onDiscard).toHaveBeenCalledOnce();
  },
});

export const NoLongerAvailable = meta.story({
  args: {
    issue: "This document is no longer available.",
    status: "conflict",
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toBeVisible();
    await expect(canvas.queryByRole("button")).toBeNull();
  },
});

export const StorageUnavailable = meta.story({
  args: { issue: "Keep this tab open until your edits save." },
});

export const Editing = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("status")).toBeNull();
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
});

export const DarkUnsavedEditsRefused = UnsavedEditsRefused.extend({
  globals: { theme: "dark" },
});
