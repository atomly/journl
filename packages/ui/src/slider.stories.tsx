import { useState } from "react";
import { expect, fn, userEvent, waitFor } from "storybook/test";
import preview from "../.storybook/preview";
import { Slider } from "./slider";

/** Four groups of something, and the dots to go through them. */
function Groups({ onShow }: { onShow: (group: number) => void }) {
  const [group, setGroup] = useState(0);
  return (
    <>
      <p>Group {group + 1}</p>
      <Slider
        aria-label="Groups"
        max={3}
        onValueChange={(next) => {
          const shown = Array.isArray(next) ? next[0] : next;
          setGroup(shown);
          onShow(shown);
        }}
        value={group}
        variant="dots"
      />
    </>
  );
}

const meta = preview.meta({
  args: { onShow: fn() },
  component: Groups,
  title: "Slider/Dots",
});

const dots = (canvas: { getByRole: (role: "slider") => HTMLElement }) => {
  const row = canvas
    .getByRole("slider")
    .closest<HTMLElement>("[data-slot=slider]");
  if (!row) throw new Error("Missing the dots");
  return row;
};

/** They grow when a finger comes down, and follow it, also beside the row. */
export const PressAndSlide = meta.story({
  play: async ({ canvas }) => {
    const row = dots(canvas);
    const { left, top, width } = row.getBoundingClientRect();
    const at = (part: number, below = 8) => ({
      clientX: left + width * part,
      clientY: top + below,
    });
    const target = row.firstElementChild ?? row;
    // One user, who still holds on when the finger moves.
    const user = userEvent.setup();
    await user.pointer({ coords: at(0), keys: "[MouseLeft>]", target });
    await waitFor(() =>
      expect(row.getBoundingClientRect().width).toBeGreaterThan(width + 10),
    );
    await user.pointer({ coords: at(3, 90), target });
    await expect(canvas.getByText("Group 4")).toBeVisible();
    await user.pointer({ coords: at(-1, 90), target });
    await expect(canvas.getByText("Group 1")).toBeVisible();
    await user.pointer({ keys: "[/MouseLeft]", target });
    await waitFor(() =>
      expect(row.getBoundingClientRect().width).toBeCloseTo(width, 0),
    );
  },
});

/** A press on a dot shows its group. */
export const PressADot = meta.story({
  play: async ({ args, canvas }) => {
    const row = dots(canvas);
    const { left, top, width } = row.getBoundingClientRect();
    await userEvent.pointer({
      coords: { clientX: left + (width * 2) / 3, clientY: top + 8 },
      keys: "[MouseLeft]",
      target: row.firstElementChild ?? row,
    });
    await expect(canvas.getByText("Group 3")).toBeVisible();
    await expect(args.onShow).toHaveBeenCalledExactlyOnceWith(2);
  },
});

/** A screen reader hears one slider, and where it is. */
export const Keyboard = meta.story({
  play: async ({ canvas }) => {
    const slider = canvas.getByRole("slider", { name: "Groups" });
    await expect(slider).toHaveAttribute("aria-valuetext", "1 of 4");
    await userEvent.tab();
    await expect(slider).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}");
    await expect(slider).toHaveAttribute("aria-valuetext", "4 of 4");
    await userEvent.keyboard("{Home}");
    await expect(canvas.getByText("Group 1")).toBeVisible();
  },
});
