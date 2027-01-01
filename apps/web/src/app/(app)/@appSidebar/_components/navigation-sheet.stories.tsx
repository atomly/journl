import { SidebarProvider } from "@acme/ui/sidebar";
import { expect, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../../.storybook/preview";
import { NavigationSheet, NavigationSheetTrigger } from "./navigation-sheet";

const meta = preview.meta({
  component: NavigationSheet,
  globals: { viewport: { value: "mobile" } },
});

/** A button in the header opens it. */
export const Phone = meta.story({
  args: {
    children: (
      <nav aria-label="Notebook" className="p-4">
        Pages
      </nav>
    ),
  },
  play: async ({ canvas, canvasElement }) => {
    const open = canvas.getByRole("button", { name: "Toggle Sidebar" });
    const page = canvasElement.ownerDocument.body;
    const sheet = () =>
      within(page).queryByRole("dialog", { name: "Notebook navigation" });
    await userEvent.click(open);
    await waitFor(() => expect(sheet()).toBeVisible());
    await expect(within(page).getByText("Pages")).toBeVisible();
    await expect(within(page).queryByRole("separator")).toBeNull();
    await userEvent.click(
      within(page).getByRole("button", { name: "Close navigation" }),
    );
    await waitFor(() => expect(sheet()).toBeNull());
    await waitFor(() => expect(open).toHaveFocus());

    await userEvent.click(open);
    await waitFor(() => expect(sheet()).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(sheet()).toBeNull());
  },
  render: (args) => (
    <SidebarProvider>
      <NavigationSheet {...args} />
      <header>
        <NavigationSheetTrigger />
      </header>
    </SidebarProvider>
  ),
});
