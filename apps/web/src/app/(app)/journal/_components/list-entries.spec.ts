import { expect, test } from "vitest";
import { listEntries, recordEntry } from "./list-entries";

const pages = [
  { timeline: [{ date: "2026-01-03" }, { date: "2026-01-02" }] },
  { timeline: [{ date: "2025-12-25" }] },
];
const dates = (today: string) =>
  listEntries(pages, today).map((entry) => entry.date);

test("a day that has not started for the reader is left out", () => {
  expect(dates("2026-01-02")).toEqual(["2026-01-02", "2025-12-25"]);
});

test("today comes first when the server did not send it", () => {
  expect(dates("2026-01-04")).toEqual([
    "2026-01-04",
    "2026-01-03",
    "2026-01-02",
    "2025-12-25",
  ]);
  expect(listEntries([], "2026-01-04")).toEqual([{ date: "2026-01-04" }]);
});

test("today is not repeated when the server sent it", () => {
  expect(dates("2026-01-03")).toEqual([
    "2026-01-03",
    "2026-01-02",
    "2025-12-25",
  ]);
});

test("today starts with the document that the server prepared for it", () => {
  const document = { documentId: "today", revision: 0, state: "" };
  const [first, ...rest] = pages;
  if (!first) throw new Error("Missing page");
  const feed = [
    {
      ...first,
      upcoming: [{ date: "2026-01-04", document }, { date: "2026-01-05" }],
    },
    ...rest,
  ];
  const entries = listEntries(feed, "2026-01-04");
  expect(entries[0]).toEqual({ date: "2026-01-04", document });
  // Days after today are never shown.
  expect(entries.slice(1)).toEqual(listEntries(pages, "2026-01-03"));
});

test("a changed date replaces its row, or starts the list if it had none", () => {
  const changed = { date: "2025-12-25", document_id: "written" };
  expect(recordEntry({ pages }, changed).pages).toEqual([
    pages[0],
    { timeline: [changed] },
  ]);
  const today = { date: "2026-01-04", document_id: "today" };
  expect(
    listEntries(recordEntry({ pages }, today).pages, "2026-01-04")[0],
  ).toBe(today);
});
