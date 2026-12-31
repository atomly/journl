import { useState } from "react";
import { expect } from "storybook/test";
import { SidebarProvider } from "~/components/ui/sidebar";
import { CHAT_SIDEBAR_WIDTH_REM_DEFAULT } from "~/preferences/app-preferences";
import preview from "../../../../../.storybook/preview";
import {
  AssistantButtons,
  AssistantSidebar,
  AssistantTrigger,
} from "./assistant-sidebar";

/** An app that remembers the width of the assistant. */
function App() {
  const [widthRem, setWidthRem] = useState(CHAT_SIDEBAR_WIDTH_REM_DEFAULT);
  return (
    <SidebarProvider initialWidthRem={widthRem} onResizeEnd={setWidthRem}>
      <section className="flex-1" />
      <AssistantSidebar widthRem={widthRem}>
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2>Ask Journl</h2>
          <div>
            <AssistantButtons onWidthChange={setWidthRem} widthRem={widthRem} />
          </div>
        </div>
      </AssistantSidebar>
      <AssistantTrigger className="absolute right-4 bottom-4" />
    </SidebarProvider>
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
