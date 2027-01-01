import { expect, fireEvent, fn, userEvent, type within } from "storybook/test";
import preview from "../.storybook/preview";
import { Button } from "./button";
import {
  SwipeAction,
  SwipeActionContent,
  SwipeActionReveal,
} from "./swipe-action";

/** A page in a list. Swipe it to the left to delete it. */
function Row({
  disabled,
  onAsk,
  onDelete,
  onOpen,
}: {
  disabled?: boolean;
  onAsk: () => void;
  onDelete: () => void;
  onOpen: () => void;
}) {
  return (
    <SwipeAction className="w-80" disabled={disabled} onFullSwipe={onAsk}>
      <SwipeActionReveal className="pl-1">
        <Button className="flex-1" onClick={onDelete} variant="destructive">
          Delete
        </Button>
      </SwipeActionReveal>
      <SwipeActionContent>
        <Button
          className="w-full justify-start"
          onClick={onOpen}
          variant="ghost"
        >
          Water plan
        </Button>
      </SwipeActionContent>
    </SwipeAction>
  );
}

const meta = preview.meta({
  args: { onAsk: fn(), onDelete: fn(), onOpen: fn() },
  component: Row,
  globals: { viewport: { value: "mobile" } },
  parameters: {
    docs: {
      description: {
        component:
          "Swipe a part of the way to show the action, or over most of the row to run it. A tap on the row closes it.",
      },
    },
  },
});

type Canvas = ReturnType<typeof within>;
const page = (canvas: Canvas) =>
  canvas.getByRole("button", { name: "Water plan" });
/** Only a row that is open shows it. */
const action = (canvas: Canvas) =>
  canvas.queryByRole("button", { name: "Delete" });

/** Press the row near its right end, move this far, and let go. */
async function swipe(
  canvas: Canvas,
  pointer: "finger" | "mouse",
  ...steps: { x: number; y?: number }[]
) {
  // One user, who still holds on when the pointer moves.
  const user = userEvent.setup();
  const target = page(canvas);
  const { right, top } = target.getBoundingClientRect();
  const at = ({ x, y = 0 }: { x: number; y?: number }) => ({
    clientX: right - 20 + x,
    clientY: top + 10 + y,
  });
  const key = pointer === "finger" ? "TouchA" : "MouseLeft";
  const pointerName = pointer === "finger" ? "TouchA" : undefined;
  await user.pointer([
    { coords: at({ x: 0 }), keys: `[${key}>]`, target },
    ...steps.map((step) => ({ coords: at(step), pointerName, target })),
    { coords: at(steps.at(-1) ?? { x: 0 }), keys: `[/${key}]`, target },
  ]);
}

/** A part of the way shows the action, which can be tapped. */
export const Finger = meta.story({
  play: async ({ args, canvas }) => {
    await expect(action(canvas)).toBeNull();
    await swipe(canvas, "finger", { x: -20 }, { x: -60 });
    await expect(action(canvas)).toBeVisible();
    await expect(args.onOpen).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("button", { name: "Delete" }));
    await expect(args.onDelete).toHaveBeenCalledOnce();
    await expect(args.onAsk).not.toHaveBeenCalled();
  },
});

export const Mouse = meta.story({
  play: async ({ args, canvas }) => {
    await swipe(canvas, "mouse", { x: -20 }, { x: -60 });
    await expect(action(canvas)).toBeVisible();
    // The click that ends a swipe doesn't open the page.
    await expect(args.onOpen).not.toHaveBeenCalled();
  },
});

/** Over most of the row, it runs the action and closes. */
export const FullSwipe = meta.story({
  play: async ({ args, canvas }) => {
    await swipe(canvas, "finger", { x: -20 }, { x: -240 });
    await expect(args.onAsk).toHaveBeenCalledOnce();
    await expect(action(canvas)).toBeNull();
  },
});

export const FullSwipeWithAMouse = meta.story({
  play: async ({ args, canvas }) => {
    await swipe(canvas, "mouse", { x: -20 }, { x: -240 });
    await expect(args.onAsk).toHaveBeenCalledOnce();
    await expect(action(canvas)).toBeNull();
    await expect(args.onOpen).not.toHaveBeenCalled();
  },
});

/** Less than half the way, or back again, leaves the row as it was. */
export const ShortSwipe = meta.story({
  play: async ({ args, canvas }) => {
    await swipe(canvas, "finger", { x: -20 }, { x: -30 });
    await expect(action(canvas)).toBeNull();
    await swipe(canvas, "finger", { x: -100 }, { x: 0 });
    await expect(action(canvas)).toBeNull();
    await expect(args.onOpen).not.toHaveBeenCalled();
  },
});

/** A tap on an open row closes it. The next one opens the page. */
export const TapToClose = meta.story({
  play: async ({ args, canvas }) => {
    for (const pointer of ["finger", "mouse"] as const) {
      await swipe(canvas, pointer, { x: -20 }, { x: -60 });
      await expect(action(canvas)).toBeVisible();
      await swipe(canvas, pointer);
      await expect(action(canvas)).toBeNull();
      await expect(args.onOpen).not.toHaveBeenCalled();
    }
    await userEvent.click(page(canvas));
    await expect(args.onOpen).toHaveBeenCalledOnce();
  },
});

/** A browser may send no click after a swipe. The keyboard's still counts. */
export const KeyboardAfterASwipe = meta.story({
  play: async ({ args, canvas }) => {
    const target = page(canvas);
    const finger = { clientY: 10, isPrimary: true, pointerId: 2 };
    await fireEvent.pointerDown(target, { ...finger, clientX: 200 });
    await fireEvent.pointerMove(target, { ...finger, clientX: 170 });
    await fireEvent.pointerUp(target, { ...finger, clientX: 170 });
    target.focus();
    await userEvent.keyboard("{Enter}");
    await expect(args.onOpen).toHaveBeenCalledOnce();
  },
});

/** A finger that goes down scrolls the page, also when it then turns. */
export const Scroll = meta.story({
  play: async ({ canvas }) => {
    await swipe(canvas, "finger", { x: -5, y: 20 }, { x: -200, y: 40 });
    await expect(action(canvas)).toBeNull();
  },
});

/** While someone drags the row to another place, it can't be swiped. */
export const Disabled = meta.story({
  args: { disabled: true },
  play: async ({ args, canvas }) => {
    await swipe(canvas, "finger", { x: -20 }, { x: -240 });
    await expect(action(canvas)).toBeNull();
    await expect(args.onAsk).not.toHaveBeenCalled();
  },
});
