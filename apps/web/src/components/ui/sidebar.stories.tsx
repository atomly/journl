import { expect, fn, userEvent, waitFor, type within } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Sidebar, SidebarProvider } from "./sidebar";

/** A sidebar that can be 200 to 320 pixels wide, beside a page. */
function App({
  initialWidthRem = 13.5,
  onResizeEnd,
  side = "left",
}: {
  initialWidthRem?: number;
  onResizeEnd: (widthRem: number) => void;
  side?: "left" | "right";
}) {
  return (
    <SidebarProvider
      initialWidthRem={initialWidthRem}
      onResizeEnd={onResizeEnd}
    >
      {side === "right" && <section className="flex-1" />}
      <Sidebar
        collapsible="icon"
        maxWidth="20rem"
        minWidth="12.5rem"
        side={side}
        variant="floating"
      >
        <nav aria-label="Notebook" className="overflow-hidden p-4">
          Pages
        </nav>
      </Sidebar>
    </SidebarProvider>
  );
}

const meta = preview.meta({
  args: { onResizeEnd: fn() },
  component: App,
  globals: { viewport: { value: "desktop" } },
  parameters: {
    docs: {
      description: {
        component:
          "Its edge changes the width: drag it, or focus it and use the arrow keys, Home and End.",
      },
    },
  },
});

/** Wait until the sidebar is this wide. */
async function expectWidth(canvas: ReturnType<typeof within>, width: number) {
  const nav = canvas.getByRole("navigation", { name: "Notebook" });
  // Its own border is not part of what is inside it.
  await waitFor(() =>
    expect(Math.abs(nav.getBoundingClientRect().width - width)).toBeLessThan(3),
  );
}

/** Press the edge, and move the mouse this far. */
async function drag(edge: HTMLElement, ...steps: number[]) {
  // One user, who still holds the button when the mouse moves on.
  const user = userEvent.setup();
  const { left, top, width } = edge.getBoundingClientRect();
  const at = (x: number) => ({
    clientX: left + width / 2 + x,
    clientY: top + 100,
  });
  await user.pointer([
    { coords: at(0), keys: "[MouseLeft>]", target: edge },
    ...steps.map((x) => ({ coords: at(x), target: edge })),
  ]);
  return {
    move: (x: number) => user.pointer({ coords: at(x), target: edge }),
    release: () => user.pointer({ keys: "[/MouseLeft]", target: edge }),
  };
}

export const Keyboard = meta.story({
  play: async ({ args, canvas }) => {
    const edge = canvas.getByRole("separator", { name: "Resize navigation" });
    await expectWidth(canvas, 216);
    edge.focus();
    await userEvent.keyboard("{End}");
    await expectWidth(canvas, 320);
    await userEvent.keyboard("{ArrowRight}");
    await expect(edge).toHaveAttribute("aria-valuenow", "320");
    await userEvent.keyboard("{ArrowLeft}");
    await expectWidth(canvas, 312);
    await userEvent.keyboard("{Home}{ArrowLeft}");
    await expectWidth(canvas, 200);
    await expect(edge).toHaveAttribute("aria-valuenow", "200");
    await expect(args.onResizeEnd).toHaveBeenLastCalledWith(12.5);
  },
});

/** On the right, the left arrow makes it wider. */
export const KeyboardOnTheRight = meta.story({
  args: { side: "right" },
  play: async ({ canvas }) => {
    canvas.getByRole("separator", { name: "Resize assistant" }).focus();
    await userEvent.keyboard("{ArrowLeft}");
    await expectWidth(canvas, 224);
  },
});

/** The width follows the mouse, up to its limit. The app hears it at the end. */
export const Drag = meta.story({
  play: async ({ args, canvas }) => {
    const edge = canvas.getByRole("separator", { name: "Resize navigation" });
    const { move, release } = await drag(edge, 40, 80);
    await expectWidth(canvas, 296);
    await move(600);
    await expectWidth(canvas, 320);
    await expect(args.onResizeEnd).not.toHaveBeenCalled();
    await release();
    await expect(args.onResizeEnd).toHaveBeenCalledExactlyOnceWith(20);
  },
});

/** Escape brings back the width from before, and the app hears nothing. */
export const CancelDrag = meta.story({
  play: async ({ args, canvas }) => {
    const edge = canvas.getByRole("separator", { name: "Resize navigation" });
    const { release } = await drag(edge, 50, 100);
    await expectWidth(canvas, 316);
    await userEvent.keyboard("{Escape}");
    await release();
    await expectWidth(canvas, 216);
    await expect(args.onResizeEnd).not.toHaveBeenCalled();
  },
});

/** A click on the edge closes it to a row of icons, and opens it as it was. */
export const Click = meta.story({
  play: async ({ canvas }) => {
    const edge = () =>
      canvas.getByRole("separator", { name: "Resize navigation" });
    edge().focus();
    await userEvent.keyboard("{End}");
    await expectWidth(canvas, 320);
    await userEvent.click(edge());
    await expectWidth(canvas, 64);
    await userEvent.click(edge());
    await expectWidth(canvas, 320);
  },
});

/** Pulled far past its smallest width, it closes. */
export const DragToClose = meta.story({
  play: async ({ canvas }) => {
    const edge = canvas.getByRole("separator", { name: "Resize navigation" });
    const { release } = await drag(edge, -40, -120);
    await release();
    await expectWidth(canvas, 64);
  },
});
