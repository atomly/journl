import { type ComponentProps, useState } from "react";
import { expect, fn, screen, waitFor } from "storybook/test";
import preview from "../.storybook/preview";
import { Button } from "./button";
import { createToastManager, Toaster } from "./toast";

type Message = Parameters<ReturnType<typeof createToastManager>["add"]>[0];

function Message({
  message,
  ...props
}: { message: Message } & ComponentProps<typeof Toaster>) {
  const [toastManager] = useState(createToastManager);
  return (
    <Toaster {...props} toastManager={toastManager}>
      {/* Below the place of a message on a phone. */}
      <Button
        className="relative top-28 left-4"
        onClick={() => toastManager.add({ ...message, timeout: 0 })}
      >
        Show the message
      </Button>
    </Toaster>
  );
}

const undo = fn();
const open = fn();

const meta = preview.meta({
  args: {
    message: {
      actionProps: { children: "Undo", onClick: undo },
      title: "Moved to Books",
      type: "success",
    },
  },
  component: Message,
  title: "Toast",
});

export const OneAction = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button"));
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await expect(undo).toHaveBeenCalled();
  },
});

/** For a message that also leads somewhere. */
export const TwoActions = meta.story({
  args: {
    message: {
      actionProps: { children: "Undo", onClick: undo },
      data: { secondaryAction: { children: "Open", onClick: open } },
      title: "Moved to Work",
      type: "success",
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button"));
    await userEvent.click(await screen.findByRole("button", { name: "Open" }));
    await expect(open).toHaveBeenCalled();
  },
});

/** On a computer a message is in the lower right corner. */
export const Computer = TwoActions.extend({
  globals: { viewport: { value: "desktop" } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button"));
    const message = await screen.findByRole("dialog", {
      name: "Moved to Work",
    });
    await waitFor(() => {
      const { bottom, left, top } = message.getBoundingClientRect();
      expect(left).toBeGreaterThan(window.innerWidth / 2);
      expect(top).toBeGreaterThan(window.innerHeight / 2);
      expect(bottom).toBeLessThanOrEqual(window.innerHeight);
    });
  },
});

const phone = { globals: { viewport: { value: "mobile" } } };

/** On a phone a message is at the top, because drawers open from the bottom. */
export const Phone = TwoActions.extend({
  ...phone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button"));
    const message = await screen.findByRole("dialog", {
      name: "Moved to Work",
    });
    await waitFor(() => {
      const { bottom, top } = message.getBoundingClientRect();
      expect(top).toBeGreaterThanOrEqual(0);
      expect(bottom).toBeLessThan(window.innerHeight / 2);
    });
  },
});

/** A message about something that went wrong, which can need more lines. */
export const LongErrorOnPhone = meta.story({
  ...phone,
  args: {
    message: {
      description:
        "“Notes from the kitchen renovation” is still in Work. Please move it yourself.",
      title: "Couldn’t move it back",
      type: "error",
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button"));
    await expect(
      await screen.findByText(/Please move it yourself/),
    ).toBeVisible();
  },
});

/** Older messages wait below the newest one, and open under it. */
export const SeveralOnPhone = meta.story({
  ...phone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button"));
    await userEvent.click(canvas.getByRole("button"));
    const messages = await screen.findAllByRole("dialog");
    await expect(messages).toHaveLength(2);
    const [newest, older] = messages;
    if (!newest || !older) throw new Error("Two messages should show");
    await userEvent.hover(newest);
    // They are still on their way in.
    await waitFor(() => {
      const { bottom, top } = newest.getBoundingClientRect();
      expect(top).toBeGreaterThanOrEqual(0);
      expect(older.getBoundingClientRect().top).toBeGreaterThan(bottom);
    });
  },
});

/** What is behind a message takes a press as soon as the message leaves. */
export const Leaving = meta.story({
  decorators: [
    (Story) => (
      <>
        <button className="fixed inset-0" type="button">
          Behind the message
        </button>
        <div className="relative">
          <Story />
        </div>
      </>
    ),
  ],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Show the message" }),
    );
    const message = await screen.findByRole("dialog", {
      name: "Moved to Books",
    });
    // It starts outside the screen.
    await waitFor(() => expect(message.getAnimations()).toHaveLength(0));
    const { height, left, top, width } = message.getBoundingClientRect();
    const pressed = () =>
      document.elementFromPoint(left + width / 2, top + height / 2);
    await expect(message.contains(pressed())).toBe(true);

    // Slow enough to stay in front of the button until the test ends.
    message.style.transitionDuration = "60s";
    await userEvent.click(screen.getByLabelText("Close toast"));
    await waitFor(() => expect(message).toHaveAttribute("data-ending-style"));
    await expect(pressed()).toBe(
      canvas.getByRole("button", { name: "Behind the message" }),
    );
    await expect(message).toBeInTheDocument();
  },
});
