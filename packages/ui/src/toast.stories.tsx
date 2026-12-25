import { type ComponentProps, useState } from "react";
import { expect, fn, screen } from "storybook/test";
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
