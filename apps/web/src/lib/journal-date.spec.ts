import { expect, test } from "vitest";
import { journalDay, journalTitle, nearbyDates } from "./journal-date";

test("a journal date reads the way the journal writes it", () => {
  expect(journalTitle("2026-12-08")).toBe("December 8, 2026");
  expect(journalTitle("Brief")).toBe("Brief");
});

test.each([
  ["2027-01-01", "Today"],
  ["2026-12-31", "Yesterday"],
  ["2027-01-02", "Tomorrow"],
  ["2026-12-26", "Saturday"],
])("%s is called %s on January 1", (date, name) => {
  expect(journalDay(date, "2027-01-01")).toBe(name);
});

test("the start of a word finds the day it means", () => {
  expect(nearbyDates("Yes", "2027-01-01")).toEqual([
    { date: "2026-12-31", name: "Yesterday" },
  ]);
  expect(nearbyDates("to", "2027-01-01").map((day) => day.name)).toEqual([
    "Today",
    "Tomorrow",
  ]);
  expect(nearbyDates("balcony", "2027-01-01")).toEqual([]);
});
