import { expect, fn, waitFor, within } from "storybook/test";
import preview from "../../../.storybook/preview";
import type { SaveProblem, WriteStatus } from "./editor-writes";
import { SaveNotice } from "./save-notice";

const unsavedPage: WriteStatus = {
  busy: true,
  discard: fn(),
  href: "/pages/1",
  id: "page:1",
  retry: fn(),
  status: "ready",
};

const paused: SaveProblem = {
  kind: "conflict",
  unsaved: true,
  write: {
    ...unsavedPage,
    issue:
      "This document changed too much while you were away. Your unsaved edits are still in the editor.",
    status: "conflict",
  },
};

const meta = preview.meta({
  args: {
    onMinimize: fn(),
    onReload: fn(),
    problem: { kind: "offline", unsaved: false },
  },
  component: SaveNotice,
  decorators: [
    (Story) => (
      <div className="flex justify-end">
        <Story />
      </div>
    ),
  ],
  parameters: {
    docs: {
      description: {
        component:
          "Shown in the app header when writing cannot be saved, instead of the save indicator. Press the label to see what happened and what to do.",
      },
    },
  },
  tags: ["ai-generated"],
});

export const Offline = meta.story({
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Offline" }));
    const page = within(canvasElement.ownerDocument.body);
    await expect(await page.findByRole("dialog")).toHaveTextContent(
      "You can continue once the connection is back.",
    );
  },
});

export const OfflineWithUnsavedEdits = meta.story({
  args: {
    documentHref: unsavedPage.href,
    problem: { kind: "offline", unsaved: true, write: unsavedPage },
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Offline" }));
    const page = within(canvasElement.ownerDocument.body);
    const details = await page.findByRole("dialog");
    await expect(details).toHaveTextContent("Keep this tab open.");
    await expect(
      within(details).getByRole("link", { name: "Open document" }),
    ).toHaveAttribute("href", "/pages/1");
  },
});

export const OutdatedTab = meta.story({
  args: { problem: { kind: "reload", unsaved: false } },
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Reload" }));
    const page = within(canvasElement.ownerDocument.body);
    const details = await page.findByRole("dialog");
    await userEvent.click(
      within(details).getByRole("button", { name: "Reload" }),
    );
    await expect(args.onReload).toHaveBeenCalledOnce();
  },
});

export const TitleNotSaved = meta.story({
  args: {
    problem: {
      kind: "failed",
      unsaved: true,
      write: { ...unsavedPage, status: "failed" },
    },
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Title not saved" }),
    );
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await page.findByRole("button", { name: "Try again" }),
    );
    await expect(unsavedPage.retry).toHaveBeenCalled();
  },
});

export const EditingPaused = meta.story({
  args: { problem: paused },
  play: async ({ args, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    const dialog = await page.findByRole("alertdialog");
    await expect(dialog).toHaveTextContent("changed too much");
    await userEvent.click(
      page.getByRole("button", { name: "Review my edits first" }),
    );
    await expect(args.onMinimize).toHaveBeenLastCalledWith(true);
  },
});

export const ReviewingPausedEdits = meta.story({
  args: {
    problem: {
      ...paused,
      write: { ...unsavedPage, ...paused.write, minimized: true },
    },
  },
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    await expect(page.queryByRole("alertdialog")).toBeNull();
    await userEvent.click(
      canvas.getByRole("button", { name: "Editing paused" }),
    );
    await expect(args.onMinimize).toHaveBeenLastCalledWith(false);
  },
});

export const NoLongerAvailable = meta.story({
  args: {
    problem: {
      kind: "conflict",
      unsaved: false,
      write: {
        ...unsavedPage,
        busy: false,
        issue: "This document is no longer available.",
        status: "conflict",
      },
    },
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const dialog = await page.findByRole("alertdialog");
    // It fades in.
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(page.queryByRole("button", { name: /Discard/ })).toBeNull();
  },
});

export const DarkTitleNotSaved = TitleNotSaved.extend({
  globals: { theme: "dark" },
});

export const DarkEditingPaused = EditingPaused.extend({
  globals: { theme: "dark" },
});
