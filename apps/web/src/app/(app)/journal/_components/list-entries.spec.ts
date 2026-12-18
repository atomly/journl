import { expect, test } from "vitest";
import { listEntries } from "./list-entries";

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
