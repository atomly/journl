import { expect, fn } from "storybook/test";
import { TitleNotice } from "../../web/src/components/editor/document-notices";
import preview from "../.storybook/preview";

const meta = preview.meta({
  args: { onRetry: fn(), onUseSaved: fn() },
  component: TitleNotice,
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
          "Shown under a page title that could not be saved. Offers the one action that helps.",
      },
    },
  },
  tags: ["ai-generated"],
});

export const NotSaved = meta.story({
  args: { state: "failed" },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Retry title save" }),
    );
    await expect(args.onRetry).toHaveBeenCalledOnce();
    await expect(args.onUseSaved).not.toHaveBeenCalled();
  },
});

export const RenamedElsewhere = meta.story({
  args: { state: "conflict" },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Use saved title" }),
    );
    await expect(args.onUseSaved).toHaveBeenCalledOnce();
    await expect(args.onRetry).not.toHaveBeenCalled();
  },
});

export const DarkNotSaved = NotSaved.extend({ globals: { theme: "dark" } });
