/** Noon, so the day is the same in every time zone that can read it. */
export function dayOf(date: string) {
  return new Date(`${date}T12:00:00`);
}

function format(date: string, options: Intl.DateTimeFormatOptions) {
  return dayOf(date).toLocaleDateString("en-US", options);
}

/** `Thursday` */
export function weekday(date: string) {
  return format(date, { weekday: "long" });
}

/** `December 24, 2026` */
export function longDate(date: string) {
  return format(date, { day: "numeric", month: "long", year: "numeric" });
}

/** `Dec 24`, or `Jan 8, 2027` in another year than the reader's. */
export function shortDate(date: string, today: string) {
  return format(date, {
    day: "numeric",
    month: "short",
    ...(sameYear(date, today) ? {} : { year: "numeric" }),
  });
}

/** `Dec 20 – 21`, `Oct 18 – Nov 2` or `Jan 9 – 14, 2027`. */
export function dateRange(from: string, to: string, today: string) {
  if (from === to) return shortDate(from, today);
  if (from.slice(0, 7) !== to.slice(0, 7))
    return `${shortDate(from, today)} – ${shortDate(to, today)}`;
  const days = `${format(from, { day: "numeric", month: "short" })} – ${Number(to.slice(8))}`;
  return sameYear(from, today) ? days : `${days}, ${from.slice(0, 4)}`;
}

function sameYear(date: string, other: string) {
  return date.slice(0, 4) === other.slice(0, 4);
}
