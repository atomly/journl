import { expect, test } from "vitest";
import { addDays } from "./local-date";

test("days are added across months, years and leap days", () => {
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
  expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
  // Clocks change on this day in Europe and in America.
  expect(addDays("2026-03-28", 2)).toBe("2026-03-30");
  expect(addDays("2026-11-01", 1)).toBe("2026-11-02");
});
