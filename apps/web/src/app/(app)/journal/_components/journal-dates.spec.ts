import { expect, test } from "vitest";
import { dateRange, longDate, shortDate, weekday } from "./journal-dates";

const today = "2026-12-24";

test("dates name the year only when it is not the reader's", () => {
  expect(longDate(today)).toBe("December 24, 2026");
  expect(weekday(today)).toBe("Thursday");
  expect(shortDate("2026-12-31", today)).toBe("Dec 31");
  expect(shortDate("2027-01-08", today)).toBe("Jan 8, 2027");
});

test("a range repeats only what differs", () => {
  expect(dateRange("2026-12-18", "2026-12-18", today)).toBe("Dec 18");
  expect(dateRange("2026-12-20", "2026-12-21", today)).toBe("Dec 20 – 21");
  expect(dateRange("2026-10-18", "2026-11-02", today)).toBe("Oct 18 – Nov 2");
  expect(dateRange("2027-01-09", "2027-01-14", today)).toBe("Jan 9 – 14, 2027");
  expect(dateRange("2026-12-25", "2027-01-07", today)).toBe(
    "Dec 25 – Jan 7, 2027",
  );
});
