import { expect } from "storybook/test";
import preview from "../.storybook/preview";
import { Button } from "./button";
import { Surface } from "./surface";

const meta = preview.meta({
  args: {
    children: (
      <>
        <h2 className="font-semibold text-2xl">Readable material</h2>
        <p>
          Reading content stays opaque. Glass is reserved for functional chrome.
        </p>
        <Button variant="outline">Search notebook</Button>
      </>
    ),
    className: "review-stack p-6",
  },
  component: Surface,
  parameters: {
    docs: {
      description: {
        component:
          "Canonical states: transparency-reduced, focus-ring, forced-colors. Uses the theme from @acme/ui/theme.css. The light that Journl puts behind its glass belongs to the app, so glass sits on a plain background here.",
      },
    },
  },
  tags: ["ai-generated"],
});
export const Paper = meta.story({ args: { material: "paper" } });
export const Solid = meta.story({ args: { material: "solid" } });
export const Glass = meta.story({ args: { material: "glass" } });
export const Opaque = meta.story({
  args: { material: "glass" },
  globals: { transparency: "opaque" },
  play: async ({ canvasElement }) => {
    const surface = canvasElement.querySelector('[data-slot="surface"]');
    await expect(surface).not.toBeNull();
    await expect(getComputedStyle(surface as Element).backdropFilter).toBe(
      "none",
    );
  },
});
export const ReducedMotion = meta.story({
  args: { material: "glass" },
  globals: { motion: "reduced" },
});
export const DarkGlass = Glass.extend({ globals: { theme: "dark" } });
export const DarkOpaque = Opaque.extend({
  globals: { theme: "dark", transparency: "opaque" },
});
