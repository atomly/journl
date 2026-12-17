import { expect, fn, waitFor, within } from "storybook/test";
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

export const ChangedTooMuch = meta.story({
  args: {
    canDiscard: true,
    issue:
      "This document changed too much while you were away. Your draft is still available.",
    status: "conflict",
  },
  play: async ({ args, canvasElement, userEvent }) => {
    // The dialog opens in a portal, outside the story's canvas.
    const page = within(canvasElement.ownerDocument.body);
    const dialog = await page.findByRole("alertdialog");
    await expect(dialog).toHaveTextContent("changed too much");
    await userEvent.click(
      page.getByRole("button", { name: "Discard unsaved edits and reopen" }),
    );
    await expect(args.onDiscard).toHaveBeenCalledOnce();
  },
});

export const ReviewEditsFirst = meta.story({
  args: ChangedTooMuch.input.args,
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await page.findByRole("button", { name: "Review my edits first" }),
    );
    // The choice stays one click away while the writer copies their edits.
    await userEvent.click(canvas.getByRole("button", { name: "Show options" }));
    const dialog = await page.findByRole("alertdialog");
    // It fades in.
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(args.onDiscard).not.toHaveBeenCalled();
  },
});

export const NoLongerAvailable = meta.story({
  args: {
    issue: "This document is no longer available.",
    status: "conflict",
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const dialog = await page.findByRole("alertdialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(page.queryByRole("button", { name: /Discard/ })).toBeNull();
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

export const DarkChangedTooMuch = ChangedTooMuch.extend({
  globals: { theme: "dark" },
});
