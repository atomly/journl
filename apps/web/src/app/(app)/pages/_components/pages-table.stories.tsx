import { TableCell } from "@acme/ui/table";
import { FileText } from "lucide-react";
import { expect } from "storybook/test";
import preview from "../../../../../.storybook/preview";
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
