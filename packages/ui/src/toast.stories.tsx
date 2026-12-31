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
      <Button onClick={() => toastManager.add({ ...message, timeout: 0 })}>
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
    // It starts below the edge of the screen.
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
