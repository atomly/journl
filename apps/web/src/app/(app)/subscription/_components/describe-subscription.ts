import { centsToDollars } from "~/lib/currency";
import type { Subscription } from "~/trpc";

type SubscriptionDates = Pick<
  Exclude<Subscription, null>,
  "cancelAt" | "cancelAtPeriodEnd" | "periodEnd" | "periodStart" | "status"
> & { plan: { price: { unitAmount: number } } };

// The page renders on the server, which does not know the reader's time zone.
const longDate = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
});

/**
 * Say what happens next with a subscription, and when.
 *
 * Stripe can report a renewal late, so a date that has passed is left out
 * instead of shown as the next one.
 */
export function describeSubscription(
  subscription: SubscriptionDates,
  now = new Date(),
) {
  const { cancelAt, cancelAtPeriodEnd, periodEnd, periodStart, status } =
    subscription;
  const price = centsToDollars(subscription.plan.price.unitAmount, {
    decimals: 2,
  });
  const upcoming = (date: Date | null) =>
    date && date > now ? longDate.format(date) : null;

  const period =
    periodStart && periodEnd
      ? { end: longDate.format(periodEnd), start: longDate.format(periodStart) }
      : null;

  if (cancelAt || cancelAtPeriodEnd) {
    const date = upcoming(cancelAt ?? periodEnd);
    return {
      date,
      detail: date
        ? "Your subscription won’t renew after that."
        : "Check your billing portal for the end date.",
      heading: "End date",
      period,
      price,
      status: "Ending" as const,
    };
  }

  const date = upcoming(periodEnd);
  const isTrial = status === "trialing";
  return {
    date,
    detail: date
      ? `We’ll charge ${price} automatically.`
      : "Check your billing portal for the next charge.",
    heading: isTrial ? "First payment" : "Next payment",
    period,
    price,
    status: isTrial ? ("Trial" as const) : ("Active" as const),
  };
}
