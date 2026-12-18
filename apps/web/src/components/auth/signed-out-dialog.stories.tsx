import { expect, waitFor, within } from "storybook/test";
import preview from "../../../.storybook/preview";
import { SignedOutDialog } from "./signed-out-dialog";

const meta = preview.meta({
  args: {
    email: "maya@example.com",
    isOtherUser: false,
    open: true,
    signInURL: "/auth/sign-in",
    unsaved: "edits",
  },
  component: SignedOutDialog,
  parameters: {
    docs: {
      description: {
        component:
          "Shown when a session ends while the page holds unsaved text. It closes by itself once the same user has signed in again.",
      },
    },
  },
  tags: ["ai-generated"],
});

export const UnsavedEdits = meta.story({
  play: async ({ canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    const dialog = await page.findByRole("alertdialog", {
      name: "You’ve been signed out",
    });
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(dialog).toHaveTextContent("to save your latest edits");
    await expect(within(dialog).getAllByRole("link")).toHaveLength(1);
    await expect(within(dialog).queryByRole("button")).toBeNull();
    // Typing must not press the button, and nothing closes the dialog.
    await expect(dialog).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect(dialog).toBeVisible();
  },
});

export const UnsentMessage = meta.story({ args: { unsaved: "message" } });

export const AnotherAccount = meta.story({
  args: { isOtherUser: true },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await expect(await page.findByRole("alertdialog")).toHaveTextContent(
      "Sign in as maya@example.com",
    );
  },
});

export const DarkUnsavedEdits = UnsavedEdits.extend({
  globals: { theme: "dark" },
});
