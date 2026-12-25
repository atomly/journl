import { TriangleAlertIcon } from "lucide-react";
import { expect, screen } from "storybook/test";
import preview from "../.storybook/preview";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "./alert-dialog";

const Notice = ({ description }: { description: string }) => (
  <AlertDialog open>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogMedia>
          <TriangleAlertIcon />
        </AlertDialogMedia>
        <AlertDialogTitle>Editing paused</AlertDialogTitle>
        <AlertDialogDescription>{description}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>Close</AlertDialogCancel>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
);

const meta = preview.meta({
  args: { description: "This document is no longer available." },
  component: Notice,
  title: "Alert Dialog",
});

/** The text starts right beside the icon, however short it is. */
export const ShortText = meta.story({
  play: async () => {
    const title = await screen.findByText("Editing paused");
    const icon = document.querySelector("[data-slot=alert-dialog-media]");
    // Layout sizes, because the dialog grows a little while it opens.
    await expect(title.offsetLeft).toBe(
      icon instanceof HTMLElement
        ? icon.offsetLeft + icon.offsetWidth + 16
        : undefined,
    );
  },
});

export const LongText = ShortText.extend({
  args: {
    description:
      "These edits could not be saved. You can copy them from the editor before you discard them.",
  },
});
