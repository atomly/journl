import { TableCell } from "@acme/ui/table";
import { FileText } from "lucide-react";
import { expect, fn } from "storybook/test";
import preview from "../../../../../.storybook/preview";
import { PageNameInput } from "./page-name-input";
import { PagesTable, PagesTableRow } from "./pages-table";

const pages = [
  { folder: "Trips", name: "Packing list" },
  {
    folder: "",
    name: "A page with a long name that does not fit in its column",
  },
  { folder: "Recipes", name: "Pancakes" },
];

const meta = preview.meta({
  args: {
    children: pages.map(({ folder, name }) => (
      <PagesTableRow key={name}>
        <TableCell className="journl-pages-name">
          <a href={`#${name}`}>
            <FileText aria-hidden />
            <strong className="truncate">{name}</strong>
          </a>
        </TableCell>
        <TableCell colSpan={2}>{folder}</TableCell>
      </PagesTableRow>
    )),
    columns: ["Name", "Folder"],
    label: "Pages",
    pending: false,
  },
  component: PagesTable,
});

export const Rows = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("table", { name: "Pages" })).toBeVisible();
    await expect(canvas.getAllByRole("link")).toHaveLength(pages.length);
  },
});

/** The rows keep their height while they load, so nothing jumps. */
export const Loading = meta.story({ args: { children: null, pending: true } });

/** Also says that a search found nothing, or that the list didn't load. */
export const Message = meta.story({
  args: { children: null, message: "No pages yet. Create your first page." },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent("No pages yet.");
  },
});

const rename = { onCancel: fn(), onRename: fn() };

/** Escape gives up the new name, and leaving the field doesn't save it. */
export const RenameCanceled = meta.story({
  args: {
    children: (
      <PagesTableRow>
        <TableCell className="journl-pages-name">
          <PageNameInput failed={false} name="Packing list" {...rename} />
        </TableCell>
        <TableCell colSpan={2}>Trips</TableCell>
      </PagesTableRow>
    ),
  },
  play: async ({ canvas, userEvent }) => {
    const name = canvas.getByRole("textbox", { name: "Page title" });
    await expect(name).toHaveFocus();
    await userEvent.type(name, " for Lisbon{Escape}");
    await expect(name).not.toHaveFocus();
    await expect(rename.onCancel).toHaveBeenCalledOnce();
    await expect(rename.onRename).not.toHaveBeenCalled();
  },
});

/** The name that someone gave stays, to try again or to give up. */
export const RenameNotSaved = meta.story({
  args: {
    children: (
      <PagesTableRow>
        <TableCell className="journl-pages-name">
          <PageNameInput failed name="Packing list for Lisbon" {...rename} />
        </TableCell>
        <TableCell colSpan={2}>Trips</TableCell>
      </PagesTableRow>
    ),
  },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "Title not saved.",
    );
    const name = canvas.getByRole("textbox", { name: "Page title" });
    await expect(name).toHaveValue("Packing list for Lisbon");
    await expect(name).not.toHaveFocus();
    await userEvent.type(name, "{Enter}");
    await expect(rename.onRename).toHaveBeenLastCalledWith(
      "Packing list for Lisbon",
      "Packing list for Lisbon",
    );
    await userEvent.type(name, "{Escape}");
    await expect(rename.onCancel).toHaveBeenCalledOnce();
  },
});
