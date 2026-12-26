import { EditorContent } from "@acme/better-editor/ui/editor-content";
import { useCollaborativeEditor } from "@acme/better-editor/ui/use-collaborative-editor";
import { emptySnapshot } from "@acme/document/empty-snapshot";
import { expect, fn, waitFor, within } from "storybook/test";
import { DocumentProvider, useDocument } from "~/documents/client";
import preview from "../../../.storybook/preview";
import { SaveNotice } from "./save-notice";
import type { SaveProblem } from "./use-save-state";

const href = "/pages/1";
const tryAgain = fn();
const paused: SaveProblem = {
  discard: fn(),
  href,
  kind: "refused",
  unsaved: true,
};

const note = emptySnapshot("11111111-1111-4111-8111-111111111111");

/** A note that can't be edited. The notice opens for typing in one. */
function PausedNote() {
  const { document } = useDocument(note);
  const { editor } = useCollaborativeEditor({
    document,
    editable: false,
  });
  return <EditorContent editor={editor} />;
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
    documentHref: href,
    problem: { href, kind: "offline", unsaved: true },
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
  args: { problem: { kind: "outdated", unsaved: false } },
  decorators: [
    (Story) => (
      <DocumentProvider account="storybook">
        <Story />
        <PausedNote />
      </DocumentProvider>
    ),
  ],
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
  args: { problem: { kind: "outdated", unsaved: false } },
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
      href,
      kind: "title not saved",
      tryAgain,
      unsaved: true,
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
    await expect(tryAgain).toHaveBeenCalled();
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
    problem: { discard: fn(), href, kind: "missing", unsaved: false },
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
    problem: { href, kind: "stopped", unsaved: false },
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
      href: "/w/1/journal/2026-12-23",
      kind: "unreadable",
      unsaved: false,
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
