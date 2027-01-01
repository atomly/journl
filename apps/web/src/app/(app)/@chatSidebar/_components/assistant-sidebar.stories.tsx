import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";
import { TooltipProvider } from "@acme/ui/tooltip";
import { useState } from "react";
import { expect } from "storybook/test";
import { ResizableSidebarProvider } from "~/components/ui/resizable-sidebar-provider";
import { CHAT_SIDEBAR_WIDTH_REM_DEFAULT } from "~/preferences/app-preferences";
import preview from "../../../../../.storybook/preview";
import {
  AssistantButtons,
  AssistantShortcuts,
  AssistantSidebar,
  AssistantTrigger,
} from "./assistant-sidebar";

/** An app that remembers the width of the assistant. */
function App() {
  const [widthRem, setWidthRem] = useState(CHAT_SIDEBAR_WIDTH_REM_DEFAULT);
  const [visit, setVisit] = useState(1);
  return (
    <TooltipProvider>
      <ResizableSidebarProvider
        key={visit}
        savedWidth={widthRem}
        onWidthCommit={setWidthRem}
      >
        <AssistantShortcuts />
        <section className="flex-1">
          <Input aria-label="Title" className="w-60" />
          <Button variant="outline" onClick={() => setVisit(visit + 1)}>
            Open the app again
          </Button>
        </section>
        <AssistantSidebar widthRem={widthRem}>
          <div className="flex items-center justify-between border-b px-4 py-3">
            <h2>Ask Journl</h2>
            <div>
              <AssistantButtons
                onWidthChange={setWidthRem}
                widthRem={widthRem}
              />
            </div>
          </div>
        </AssistantSidebar>
        <AssistantTrigger className="absolute right-4 bottom-4" />
      </ResizableSidebarProvider>
    </TooltipProvider>
  );
}

const meta = preview.meta({
  component: App,
  globals: { viewport: { value: "desktop" } },
});

/** The button makes it wider than its edge can. */
export const Wide = meta.story({
  play: async ({ canvas, userEvent }) => {
    const edge = canvas.getByRole("separator", { name: "Resize assistant" });
    await expect(edge).toHaveAttribute("aria-valuenow", "400");
    await userEvent.click(
      canvas.getByRole("button", { name: "Expand assistant" }),
    );
    await expect(edge).toHaveAttribute("aria-valuenow", "704");
    await userEvent.click(
      canvas.getByRole("button", { name: "Default assistant width" }),
    );
    await expect(edge).toHaveAttribute("aria-valuenow", "400");
    await userEvent.click(
      canvas.getByRole("button", { name: "Expand assistant" }),
    );
  },
});

/** The button that opens it has the focus afterwards, and the width stays. */
export const CloseAndOpen = meta.story({
  play: async ({ canvas, userEvent }) => {
    canvas.getByRole("separator", { name: "Resize assistant" }).focus();
    await userEvent.keyboard("{End}");
    await userEvent.click(
      canvas.getByRole("button", { name: "Close assistant" }),
    );
    const open = canvas.getByRole("button", { name: "Toggle Chat Sidebar" });
    await expect(open).toHaveFocus();
    await expect(
      canvas.queryByRole("button", { name: "Close assistant" }),
    ).toBeNull();
    await userEvent.click(open);
    await expect(
      canvas.getByRole("separator", { name: "Resize assistant" }),
    ).toHaveAttribute("aria-valuenow", "520");
  },
});

/**
 * Alt+S and Ctrl+Shift+B close and open it, but not while someone writes.
 * Ctrl+B and Cmd+B make text bold, so they never do.
 */
export const Shortcuts = meta.story({
  play: async ({ canvas, userEvent }) => {
    const close = () =>
      canvas.queryByRole("button", { name: "Close assistant" });
    await expect(close()).toBeVisible();
    await userEvent.keyboard("{Alt>}s{/Alt}");
    await expect(close()).toBeNull();
    await userEvent.keyboard("{Control>}{Shift>}b{/Shift}{/Control}");
    await expect(close()).toBeVisible();
    await userEvent.keyboard("{Control>}b{/Control}{Meta>}b{/Meta}");
    await expect(close()).toBeVisible();

    await userEvent.click(canvas.getByRole("textbox", { name: "Title" }));
    await userEvent.keyboard("{Alt>}s{/Alt}");
    await expect(close()).toBeVisible();
    await userEvent.keyboard("{Control>}{Shift>}b{/Shift}{/Control}");
    await expect(close()).toBeVisible();
  },
});

/** It opens with the width that someone gave it before. */
export const RemembersItsWidth = meta.story({
  play: async ({ canvas, userEvent }) => {
    const edge = canvas.getByRole("separator", { name: "Resize assistant" });
    edge.focus();
    await userEvent.keyboard("{ArrowLeft}");
    await userEvent.click(
      canvas.getByRole("button", { name: "Open the app again" }),
    );
    await expect(edge).not.toBeInTheDocument();
    await expect(
      canvas.getByRole("separator", { name: "Resize assistant" }),
    ).toHaveAttribute("aria-valuenow", "408");
  },
});
