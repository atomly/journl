import { createCollaborativeEditor } from "@acme/better-editor/collaboration/collaborative-editor";
import { expect, fn, waitFor, within } from "storybook/test";
import { createTestDocumentSync } from "~/testing/document-sync";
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
      "These edits could not be saved. You can copy them from the editor before you discard them.",
    status: "conflict",
  },
};

/** Shows a note that can't be edited. The notice opens for typing in one. */
function showPausedNote() {
  const element = document.createElement("div");
  document.body.append(element);
  const editor = createCollaborativeEditor({
    attributes: { "aria-label": "Note" },
    document: createTestDocumentSync().type(
      "11111111-1111-4111-8111-111111111111",
      "Written before the update",
    ),
    editable: false,
    element,
  });
  return () => {
    editor.destroy();
    element.remove();
  };
}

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
      "You can keep writing.",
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
    await expect(details).toHaveTextContent(
      "Your edits will be saved once the connection is back.",
    );
    await expect(
      within(details).getByRole("link", { name: "Open document" }),
    ).toHaveAttribute("href", "/pages/1");
  },
});

export const OutdatedTab = meta.story({
  args: { problem: { kind: "reload", unsaved: false } },
  beforeEach: showPausedNote,
  play: async ({ args, canvasElement, userEvent }) => {
    const typingIn = canvasElement.ownerDocument.activeElement;
    // The notice opens in the middle of a sentence and leaves the focus there.
    await userEvent.keyboard("s");
    const page = within(canvasElement.ownerDocument.body);
    const details = await page.findByRole("dialog");
    await waitFor(() => expect(details).toBeVisible());
    await userEvent.keyboard("till writing ");
    await expect(canvasElement.ownerDocument.activeElement).toBe(typingIn);
    await expect(args.onReload).not.toHaveBeenCalled();
    await userEvent.click(
      within(details).getByRole("button", { name: "Reload" }),
    );
    await expect(args.onReload).toHaveBeenCalledOnce();
  },
});

export const OutdatedTabWithKeyboard = meta.story({
  args: { problem: { kind: "reload", unsaved: false } },
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    canvas.getByRole("button", { name: "Reload" }).focus();
    await userEvent.keyboard("{Enter}");
    const page = within(canvasElement.ownerDocument.body);
    const details = await page.findByRole("dialog");
    await waitFor(() =>
      expect(
        within(details).getByRole("button", { name: "Reload" }),
      ).toHaveFocus(),
    );
    await userEvent.keyboard("{Enter}");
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
    await expect(dialog).toHaveTextContent("could not be saved");
    await userEvent.click(
      page.getByRole("button", { name: "Review my edits first" }),
    );
    await expect(args.onMinimize).toHaveBeenLastCalledWith(true);
  },
});

export const ReviewingPausedEdits = meta.story({
  args: { minimized: true, problem: paused },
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

/** The saved note is damaged, or needs a newer editor. */
export const CannotBeOpened = meta.story({
  args: {
    problem: {
      kind: "unavailable",
      unsaved: false,
      write: {
        ...unsavedPage,
        busy: false,
        issue:
          "Try reopening this document. If it still won’t open, contact support.",
        status: "unavailable",
      },
    },
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await expect(await page.findByRole("alertdialog")).toHaveTextContent(
      "This document can’t be edited safely.",
    );
    await expect(page.queryByRole("button", { name: /Discard/ })).toBeNull();
  },
});

/** The rest of the journal still works, so it waits until it is pressed. */
export const EntryNotOpened = meta.story({
  args: {
    problem: {
      kind: "unreadable",
      unsaved: false,
      write: {
        busy: false,
        id: "view:1",
        issue:
          "The writing of Wednesday, December 23 can’t be shown. It has not been changed.",
        status: "unreadable",
      },
    },
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    await expect(page.queryByRole("dialog")).toBeNull();
    await expect(page.queryByRole("alertdialog")).toBeNull();
    await userEvent.click(
      canvas.getByRole("button", { name: "Entry not opened" }),
    );
    const details = await page.findByRole("dialog");
    await expect(details).toHaveTextContent("Wednesday, December 23");
    await expect(details).toHaveTextContent("Your other entries are saved.");
  },
});

export const DarkEntryNotOpened = EntryNotOpened.extend({
  globals: { theme: "dark" },
});

export const DarkTitleNotSaved = TitleNotSaved.extend({
  globals: { theme: "dark" },
});

export const DarkEditingPaused = EditingPaused.extend({
  globals: { theme: "dark" },
});

export const DarkOffline = OfflineWithUnsavedEdits.extend({
  globals: { theme: "dark" },
});

export const DarkCannotBeOpened = CannotBeOpened.extend({
  globals: { theme: "dark" },
});

export const PhoneEditingPaused = EditingPaused.extend({
  globals: { viewport: { value: "mobile" } },
});
