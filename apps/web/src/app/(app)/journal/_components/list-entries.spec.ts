import { expect, test } from "vitest";
import { listEntries, releaseSnapshots } from "./list-entries";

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

test("older pages drop saved state once, and the latest page keeps it", () => {
  const initial = {
    documentId: "document",
    guardedRevision: 0,
    revision: 3,
    state: "saved",
  };
  const feed = {
    pages: [
      { timeline: [{ date: "2026-01-03", document_id: "a", initial }] },
      { timeline: [{ date: "2026-01-02", document_id: "b", initial }] },
    ],
  };
  const released = releaseSnapshots(feed);
  expect(released?.pages.map((page) => page.timeline)).toEqual([
    [{ date: "2026-01-03", document_id: "a" }],
    [{ date: "2026-01-02", document_id: "b", initial }],
  ]);
  // Returning a new feed every time would update the cache in a loop.
  expect(released && releaseSnapshots(released)).toBe(released);
});
