import { addDays, format, parseISO } from "date-fns";

const nearby = [
  ["Today", 0],
  ["Yesterday", -1],
  ["Tomorrow", 1],
] as const;

/** Today where the reader is, as journal entries store dates: "2026-12-19". */
export function journalToday() {
  return format(new Date(), "yyyy-MM-dd");
}

/** "2026-12-18" as "December 18, 2026". Other text comes back unchanged. */
export function journalTitle(date: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? format(parseISO(date), "MMMM d, yyyy")
    : date;
}

/** "Yesterday" for a day next to today, the weekday for any other. */
export function journalDay(date: string, today: string) {
  return (
    nearbyDates("", today).find((day) => day.date === date)?.name ??
    format(parseISO(date), "EEEE")
  );
}

/** The days that someone typing "yes" or "today" can mean. */
export function nearbyDates(typed: string, today: string) {
  const start = typed.trim().toLowerCase();
  return nearby
    .filter(([name]) => name.toLowerCase().startsWith(start))
    .map(([name, days]) => ({
      date: format(addDays(parseISO(today), days), "yyyy-MM-dd"),
      name,
    }));
}
