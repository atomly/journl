import { expect, fn } from "storybook/test";
import { TitleNotice } from "../../web/src/components/editor/document-notices";
import preview from "../.storybook/preview";

const meta = preview.meta({
  args: { onRetry: fn() },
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
          "Shown under a page title that could not be saved. A rename from somewhere else is merged without a notice.",
      },
    },
  },
  tags: ["ai-generated"],
});

export const NotSaved = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Retry title save" }),
    );
    await expect(args.onRetry).toHaveBeenCalledOnce();
  },
});

export const DarkNotSaved = NotSaved.extend({ globals: { theme: "dark" } });
