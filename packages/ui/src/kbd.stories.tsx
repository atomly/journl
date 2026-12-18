import { expect, waitFor, within } from "storybook/test";
import preview from "../.storybook/preview";
import { Button } from "./button";
import { Kbd, KbdGroup } from "./kbd";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./tooltip";

const meta = preview.meta({
  component: Kbd,
  parameters: {
    docs: {
      description: {
        component:
          "Keys of a keyboard shortcut. In a tooltip, they follow the label of the control that the shortcut runs.",
      },
    },
  },
  tags: ["ai-generated"],
});

export const Keys = meta.story({
  render: () => (
    <KbdGroup>
      <Kbd>⌘</Kbd>
      <Kbd>⇧</Kbd>
      <Kbd>Z</Kbd>
    </KbdGroup>
  ),
});

export const InTooltip = meta.story({
  play: async ({ canvasElement }) => {
    // The tooltip opens in a portal, outside the story's canvas.
    const page = within(canvasElement.ownerDocument.body);
    const tooltip = await page.findByText("Close window", {
      selector: "[data-slot=tooltip-content]",
    });
    await waitFor(() => expect(tooltip).toBeVisible());
    await expect(within(tooltip).getByText("W")).toBeVisible();
  },
  render: () => (
    <TooltipProvider delay={0}>
      <Tooltip defaultOpen>
        <TooltipTrigger
          aria-keyshortcuts="Shift+W"
          render={<Button variant="outline">Close window</Button>}
        />
        <TooltipContent>
          Close window
          <KbdGroup>
            <Kbd>Shift</Kbd>
            <Kbd>W</Kbd>
          </KbdGroup>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  ),
});

export const DarkInTooltip = InTooltip.extend({ globals: { theme: "dark" } });
