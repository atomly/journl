import { expect } from "storybook/test";
import preview from "../../.storybook/preview";
import { Brand } from "./brand";

const meta = preview.meta({
  component: Brand,
  parameters: {
    docs: {
      description: {
        component:
          "Exact assets/brand/lockup-light.svg and lockup-dark.svg; forced-colors uses the owning Brand component's CanvasText mask. Canonical anchors: buttons, forced-colors; approved-brand.md.",
      },
    },
  },
  tags: ["ai-generated"],
});
export const Light = meta.story({ globals: { theme: "light" } });
export const Dark = meta.story({ globals: { theme: "dark" } });
export const MarketingSize = meta.story({ args: { className: "h-8" } });
export const ForcedColors = meta.story({
  globals: { theme: "dark" },
  play: async ({ canvas }) => {
    const brand = canvas.getByRole("img", { name: "Journl" });
    await expect(getComputedStyle(brand).maskImage).toMatch(
      /lockup-mono-ink\.svg/,
    );
  },
  tags: ["forced-colors"],
});
