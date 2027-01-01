import { expect } from "storybook/test";
import preview from "../../../../../.storybook/preview";
import { ExploreColumns } from "./explore-columns";

/** The columns with this much room, in a window that is always wide. */
function Columns({ room }: { room: number }) {
  return (
    <div style={{ width: room }}>
      <ExploreColumns
        map={
          <section aria-label="Map" className="h-80 rounded-2xl border p-4">
            Map
          </section>
        }
        preview={<p className="p-5">Preview of the selected note</p>}
        previewLabel="Preview"
      >
        <section aria-label="Notes" className="rounded-2xl border p-4">
          Notes of the thread
        </section>
      </ExploreColumns>
    </div>
  );
}

const meta = preview.meta({
  component: Columns,
  globals: { viewport: { value: "desktop" } },
});

/** As with the chat closed: the preview is beside the map and the notes. */
export const Wide = meta.story({
  args: { room: 888 },
  play: async ({ canvas }) => {
    const map = canvas.getByRole("region", { name: "Map" });
    const aside = canvas.getByRole("complementary", { name: "Preview" });
    await expect(aside.getBoundingClientRect().left).toBeGreaterThan(
      map.getBoundingClientRect().right,
    );
  },
});

/** As with the sidebar and the chat open on 1280 pixels: one below the other. */
export const Narrow = meta.story({
  args: { room: 472 },
  play: async ({ canvas }) => {
    const [map, aside, notes] = [
      canvas.getByRole("region", { name: "Map" }),
      canvas.getByRole("complementary", { name: "Preview" }),
      canvas.getByRole("region", { name: "Notes" }),
    ].map((part) => part.getBoundingClientRect());
    await expect(map?.width).toBe(472);
    await expect(aside?.top).toBeGreaterThan(
      map?.bottom ?? Number.POSITIVE_INFINITY,
    );
    await expect(notes?.top).toBeGreaterThan(
      aside?.bottom ?? Number.POSITIVE_INFINITY,
    );
  },
});
