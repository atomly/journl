import { expect, test } from "vitest";
import {
  covers,
  type JournalFeed,
  journalRows,
  recordEntry,
} from "./journal-rows";

const entry = (date: string) => ({ date });
const page = (
  dates: string[],
  {
    newer = null,
    older = null,
  }: Partial<Omit<JournalFeed["pages"][0], "entries">> = {},
) => ({ entries: dates.map(entry), newer, older });

const feed: JournalFeed = {
  pages: [
    page(["2027-01-08", "2026-12-23", "2026-12-22"], { older: "2026-12-22" }),
    page(["2026-12-19", "2026-11-28"]),
  ],
};

/** Read rows as `2026-12-23` for a day and `20–21 (2)` for a gap. */
const read = (...input: Parameters<typeof journalRows>) =>
  journalRows(...input).map((row) =>
    row.type === "day"
      ? row.entry.date
      : `${row.from.slice(5)}..${row.to.slice(5)} (${row.days})`,
  );

test("days without writing fold into one line between the days around them", () => {
  expect(read(feed, { open: ["2026-12-24"], until: "2026-12-24" })).toEqual([
    "2026-12-24",
    "2026-12-23",
    "2026-12-22",
    "12-20..12-21 (2)",
    "2026-12-19",
    "11-29..12-18 (20)",
    "2026-11-28",
  ]);
});

test("a picked empty day splits its gap, and later days show when asked for", () => {
  expect(read(feed, { open: ["2026-12-24", "2026-12-17"] })).toEqual([
    "2027-01-08",
    "12-25..01-07 (14)",
    "2026-12-24",
    "2026-12-23",
    "2026-12-22",
    "12-20..12-21 (2)",
    "2026-12-19",
    "12-18..12-18 (1)",
    "2026-12-17",
    "11-29..12-16 (18)",
    "2026-11-28",
  ]);
});

test("today shows in an empty journal", () => {
  expect(read({ pages: [page([])] }, { open: ["2026-12-24"] })).toEqual([
    "2026-12-24",
  ]);
});

test("today waits until the days before it have loaded", () => {
  const middle = {
    pages: [
      page(["2026-11-21", "2026-11-03"], {
        newer: "2026-11-21",
        older: "2026-11-03",
      }),
    ],
  };
  expect(read(middle, { open: ["2026-12-24"] })).toEqual([
    "2026-11-21",
    "11-04..11-20 (17)",
    "2026-11-03",
  ]);
  expect(covers(middle, "2026-11-10")).toBe(true);
  expect(covers(middle, "2026-11-22")).toBe(false);
  expect(covers(middle, "2026-11-02")).toBe(false);
  expect(covers(undefined, "2026-11-10")).toBe(false);
});

test("a new entry takes its place, also on a page without entries", () => {
  const next = recordEntry(feed, entry("2026-12-20"));
  expect(next.pages.map((p) => p.entries.map((e) => e.date))).toEqual([
    ["2027-01-08", "2026-12-23", "2026-12-22"],
    ["2026-12-20", "2026-12-19", "2026-11-28"],
  ]);
  const again = recordEntry(next, entry("2026-12-20"));
  expect(again.pages[1]?.entries[0]).toEqual({ date: "2026-12-20" });
  expect(again.pages[1]?.entries).toHaveLength(3);
  expect(recordEntry({ pages: [page([])] }, entry("2026-12-24"))).toEqual({
    pages: [page(["2026-12-24"])],
  });
});
