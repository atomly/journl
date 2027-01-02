import { expect } from "storybook/test";
import preview from "../.storybook/preview";
import { Avatar, AvatarFallback } from "./avatar";
import { Badge } from "./badge";
import { Button } from "./button";
import { Checkbox } from "./checkbox";
import { Command, CommandItem, CommandList } from "./command";
import { Input } from "./input";
import { Kbd } from "./kbd";
import { Skeleton } from "./skeleton";
import { Switch } from "./switch";
import { Tabs, TabsList, TabsTrigger } from "./tabs";

const surfaces = {
  Background: "bg-background",
  Card: "bg-card",
  "Glass popup": "border border-glass-popup-edge bg-glass-popup shadow-md",
  Page: "bg-(--page-background)",
  Paper: "bg-(--paper)",
  Popup: "border border-popover-edge bg-popover shadow-md",
  "Popup footer": "bg-popover *:bg-muted/50",
  Sidebar: "bg-sidebar",
};

const meta = preview.meta({
  parameters: {
    docs: {
      description: {
        component:
          "Every control on every surface. The test fails when a neutral background disappears into the surface behind it, or when the edge of a field or switch is too faint to find.",
      },
    },
  },
  title: "Contrast",
});

/** Reads any CSS color as 0–255 channels and an alpha of 0–1. */
function channels(color: string) {
  const context = Object.assign(document.createElement("canvas"), {
    height: 1,
    width: 1,
  }).getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("This browser has no 2D canvas.");
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [red = 0, green = 0, blue = 0, alpha = 0] = context.getImageData(
    0,
    0,
    1,
    1,
  ).data;
  return { alpha: alpha / 255, rgb: [red, green, blue] };
}

function paint(color: string, below: number[]) {
  const { alpha, rgb } = channels(color);
  return rgb.map((value, i) => value * alpha + (below[i] ?? 0) * (1 - alpha));
}

/** The color you see at an element, with every layer behind it. */
function visibleBackground(element: Element | null): number[] {
  if (!element) return [255, 255, 255];
  return paint(
    getComputedStyle(element).backgroundColor,
    visibleBackground(element.parentElement),
  );
}

function luminance(rgb: number[]) {
  const [red = 0, green = 0, blue = 0] = rgb.map((value) => {
    const channel = value / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(one: number[], other: number[]) {
  const [dark = 0, light = 0] = [luminance(one), luminance(other)].sort(
    (a, b) => a - b,
  );
  return (light + 0.05) / (dark + 0.05);
}

export const Light = meta.story({
  play: async ({ canvasElement }) => {
    const faint: string[] = [];
    for (const surface of canvasElement.querySelectorAll("[data-surface]")) {
      const check = (selector: string, minimum: number, edge = false) => {
        const elements = surface.querySelectorAll(selector);
        if (elements.length === 0) faint.push(`${selector} is missing`);
        for (const element of elements) {
          const behind = visibleBackground(element.parentElement);
          const seen = edge
            ? paint(getComputedStyle(element).borderTopColor, behind)
            : visibleBackground(element);
          const ratio = contrast(seen, behind);
          if (ratio < minimum)
            faint.push(
              `${surface.getAttribute("data-surface")}: ${selector} ${ratio.toFixed(2)}`,
            );
        }
      };
      // Decoration only has to be visible. An edge that shows where a control
      // is needs 3:1 (WCAG 1.4.11).
      check("[data-fill]", 1.1);
      check("[data-edge]", 3, true);
      check("[data-slot=switch]", 3);
    }
    await expect(faint).toEqual([]);
  },
  render: () => (
    <div className="review-stack max-w-none!">
      <h1 className="font-semibold text-2xl">Controls on every surface</h1>
      {Object.entries(surfaces).map(([name, classes]) => (
        <section
          key={name}
          className={`rounded-xl text-foreground ${classes}`}
          data-surface={name}
        >
          <div className="review-row p-4">
            <h2 className="w-28 font-medium text-sm">{name}</h2>
            <Button data-fill variant="secondary">
              Secondary
            </Button>
            <Button data-edge variant="outline">
              Outline
            </Button>
            <Button data-edge variant="destructive">
              Delete
            </Button>
            <Button variant="ghost">Ghost</Button>
            <Button data-fill aria-expanded variant="ghost">
              Ghost, open
            </Button>
            <Button variant="link">Link</Button>
            <Badge data-fill variant="secondary">
              Badge
            </Badge>
            <Badge variant="outline">Outline badge</Badge>
            <Kbd data-fill>K</Kbd>
            <Avatar>
              <AvatarFallback data-fill>JO</AvatarFallback>
            </Avatar>
            <Skeleton data-fill className="h-6 w-16 animate-none" />
            <Checkbox data-edge aria-label={`${name} checkbox`} />
            <Switch aria-label={`${name} switch`} />
            <Input
              data-edge
              aria-label={`${name} input`}
              className="w-32"
              placeholder="Input"
            />
            <Tabs defaultValue="one">
              <TabsList data-fill>
                <TabsTrigger value="one">One</TabsTrigger>
                <TabsTrigger value="two">Two</TabsTrigger>
              </TabsList>
            </Tabs>
            <Command
              className="h-auto w-40 bg-transparent"
              label={`${name} list`}
              value="first"
            >
              <CommandList>
                <CommandItem data-fill value="first">
                  Highlighted
                </CommandItem>
                <CommandItem value="second">Row</CommandItem>
              </CommandList>
            </Command>
          </div>
        </section>
      ))}
    </div>
  ),
});
export const Dark = Light.extend({ globals: { theme: "dark" } });
