import { useState } from "react";
import {
  expect,
  fireEvent,
  fn,
  userEvent,
  waitFor,
  within,
} from "storybook/test";
import preview from "../.storybook/preview";
import { Sidebar, SidebarProvider } from "./sidebar";
import { SidebarResizeHandle } from "./sidebar-resize-handle";
import { TooltipProvider } from "./tooltip";

/** A sidebar that can be 200 to 320 pixels wide, beside a page. */
function App({
  onWidthCommit,
  savedWidth = 13.5,
  side = "left",
}: {
  onWidthCommit: (width: number) => void;
  /** In rem. */
  savedWidth?: number;
  side?: "left" | "right";
}) {
  const [width, setWidth] = useState(savedWidth);
  return (
    <TooltipProvider>
      <SidebarProvider style={{ "--sidebar-width": `${width}rem` }}>
        {side === "right" && <section className="flex-1" />}
        <Sidebar collapsible="icon" side={side}>
          <nav aria-label="Notebook" className="overflow-hidden p-4">
            Pages
          </nav>
          <SidebarResizeHandle
            aria-label="Resize notebook"
            max={20}
            min={12.5}
            onWidthChange={setWidth}
            onWidthCommit={onWidthCommit}
            side={side}
            width={width}
          />
        </Sidebar>
      </SidebarProvider>
    </TooltipProvider>
  );
}

const meta = preview.meta({
  args: { onWidthCommit: fn() },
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
    const edge = canvas.getByRole("separator", { name: "Resize notebook" });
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
    await expect(args.onWidthCommit).toHaveBeenLastCalledWith(12.5);
  },
});

/** On the right, the left arrow makes it wider. */
export const KeyboardOnTheRight = meta.story({
  args: { side: "right" },
  play: async ({ canvas }) => {
    canvas.getByRole("separator", { name: "Resize notebook" }).focus();
    await userEvent.keyboard("{ArrowLeft}");
    await expectWidth(canvas, 224);
  },
});

/** The width follows the mouse, up to its limit. The app hears it at the end. */
export const Drag = meta.story({
  play: async ({ args, canvas }) => {
    const edge = canvas.getByRole("separator", { name: "Resize notebook" });
    const { move, release } = await drag(edge, 40, 80);
    await expectWidth(canvas, 296);
    await move(600);
    await expectWidth(canvas, 320);
    await expect(args.onWidthCommit).not.toHaveBeenCalled();
    await release();
    await expect(args.onWidthCommit).toHaveBeenCalledExactlyOnceWith(20);
  },
});

/** Escape brings back the width from before, and the app hears nothing. */
export const CancelDrag = meta.story({
  play: async ({ args, canvas }) => {
    const edge = canvas.getByRole("separator", { name: "Resize notebook" });
    const { release } = await drag(edge, 50, 100);
    await expectWidth(canvas, 316);
    await userEvent.keyboard("{Escape}");
    await release();
    await expectWidth(canvas, 216);
    await expect(args.onWidthCommit).not.toHaveBeenCalled();
  },
});

/** A click on the edge closes it to a row of icons, and opens it as it was. */
export const Click = meta.story({
  play: async ({ canvas }) => {
    const edge = () =>
      canvas.getByRole("separator", { name: "Resize notebook" });
    edge().focus();
    await userEvent.keyboard("{End}");
    await expectWidth(canvas, 320);
    // The mouse may report that it moved, and be at the same place.
    const { release } = await drag(edge());
    fireEvent.pointerMove(edge(), {
      clientX: edge().getBoundingClientRect().left + edge().offsetWidth / 2,
      pointerId: 1,
    });
    await release();
    await expectWidth(canvas, 64);
    await userEvent.click(edge());
    await expectWidth(canvas, 320);
  },
});

/** Pulled far past its smallest width, it closes. */
export const DragToClose = meta.story({
  play: async ({ canvas }) => {
    const edge = canvas.getByRole("separator", { name: "Resize notebook" });
    const { release } = await drag(edge, -40, -120);
    await release();
    await expectWidth(canvas, 64);
  },
});

/** On the right, it follows the mouse to the left. */
export const DragOnTheRight = meta.story({
  args: { side: "right" },
  play: async ({ args, canvas }) => {
    const edge = canvas.getByRole("separator", { name: "Resize notebook" });
    const { release } = await drag(edge, -20, -64);
    await expectWidth(canvas, 280);
    await release();
    await expect(args.onWidthCommit).toHaveBeenCalledExactlyOnceWith(17.5);
  },
});

/** Someone goes to another window with the button still down. */
export const LeaveWhileDragging = meta.story({
  play: async ({ args, canvas }) => {
    const edge = canvas.getByRole("separator", { name: "Resize notebook" });
    const { release } = await drag(edge, 50, 100);
    await expectWidth(canvas, 316);
    fireEvent.blur(window);
    await expectWidth(canvas, 216);
    await release();
    await expect(args.onWidthCommit).not.toHaveBeenCalled();
  },
});

/** It says what the edge does, and never takes a press meant for the edge. */
export const Hint = meta.story({
  play: async ({ canvas, canvasElement }) => {
    await userEvent.hover(
      canvas.getByRole("separator", { name: "Resize notebook" }),
    );
    const hint = await within(canvasElement.ownerDocument.body).findByText(
      "to resize sidebar",
    );
    await waitFor(() => expect(hint).toBeVisible());
    await expect(hint).toHaveStyle({ pointerEvents: "none" });
  },
});
