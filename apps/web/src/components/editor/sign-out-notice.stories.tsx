import { expect, fn, within } from "storybook/test";
import preview from "../../../.storybook/preview";
import { SignOutNotice } from "./sign-out-notice";

const meta = preview.meta({
  args: { onSignOut: fn(), onStay: fn(), open: true },
  component: SignOutNotice,
  parameters: {
    docs: {
      description: {
        component:
          "Asks before signing out deletes edits that only this device has.",
      },
    },
  },
  tags: ["ai-generated"],
});

export const UnsentEdits = meta.story({
  play: async ({ args, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await page.findByRole("button", { name: "Stay signed in" }),
    );
    await expect(args.onStay).toHaveBeenCalled();
    await userEvent.click(
      page.getByRole("button", { name: "Sign out anyway" }),
    );
    await expect(args.onSignOut).toHaveBeenCalledOnce();
  },
});

export const DarkUnsentEdits = UnsentEdits.extend({
  globals: { theme: "dark" },
});

export const PhoneUnsentEdits = UnsentEdits.extend({
  globals: { viewport: { value: "mobile" } },
});
