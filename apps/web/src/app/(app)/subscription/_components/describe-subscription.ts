import { centsToDollars } from "~/lib/currency";
import type { Subscription } from "~/trpc";

type SubscriptionDetails = Pick<
  Exclude<Subscription, null>,
  "cancelAt" | "cancelAtPeriodEnd" | "periodEnd" | "status"
> & {
  plan: {
    displayName: string;
    price: { recurring: { interval: string }; unitAmount: number };
  };
};

export type SubscriptionSummary = {
  /** What the button that opens Stripe says. */
  action: string;
  label: "Active" | "Ending" | "Paused" | "Payment problem" | "Trial";
  message: string;
  /** Whether the owner loses the plan unless they do something. */
  needsAttention: boolean;
  price: string;
};

// The page renders on the server, which does not know the reader's time zone.
const longDate = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
});

export const formatDate = (date: Date) => longDate.format(date);

/** Say what state a subscription is in, what happens next and what its owner can do. */
export function describeSubscription(
  subscription: SubscriptionDetails,
  now = new Date(),
): SubscriptionSummary {
  const { cancelAt, cancelAtPeriodEnd, periodEnd, plan, status } = subscription;
  const name = plan.displayName;
  const amount = centsToDollars(plan.price.unitAmount, { decimals: 2 });
  const price = `${amount} per ${plan.price.recurring.interval}`;
  // A date that has passed means that we couldn't check with Stripe.
  const upcoming = (date: Date | null) =>
    date && date > now ? formatDate(date) : null;

  if (status === "past_due" || status === "unpaid")
    return {
      action: "Update payment method",
      label: "Payment problem",
      message:
        status === "past_due"
          ? `We couldn’t charge your payment method. Update it to keep ${name}.`
          : `${name} is off because we couldn’t charge your payment method. Update it to turn ${name} back on.`,
      needsAttention: true,
      price,
    };

  if (status === "paused")
    return {
      action: "Manage subscription",
      label: "Paused",
      message: `${name} is paused. Resume it to use it again.`,
      needsAttention: true,
      price,
    };

  if (cancelAt || cancelAtPeriodEnd) {
    const date = upcoming(cancelAt ?? periodEnd);
    return {
      action: "Manage subscription",
      label: "Ending",
      message: date
        ? `You can use ${name} until ${date}. It won’t renew.`
        : `${name} won’t renew.`,
      needsAttention: true,
      price,
    };
  }

  const date = upcoming(periodEnd);
  const isTrial = status === "trialing";
  const charge = isTrial ? "Your trial ends" : "Renews";
  return {
    action: "Manage subscription",
    label: isTrial ? "Trial" : "Active",
    message: date
      ? `${charge} on ${date}${isTrial ? `. After that, ${name} costs ${price}.` : ` for ${amount}.`}`
      : "We couldn’t reach Stripe to check your next payment. Please try again later.",
    needsAttention: false,
    price,
  };
}
