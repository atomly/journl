import { Button } from "@acme/ui/button";
import preview from "../../../../../.storybook/preview";
import { describeSubscription } from "./describe-subscription";
import { PlanSummary } from "./plan-summary";

const now = new Date("2026-12-18T12:00:00.000Z");

function paid(
  values: Partial<Parameters<typeof describeSubscription>[0]>,
  percent = 32,
) {
  const { action, label, message, price } = describeSubscription(
    {
      cancelAt: null,
      cancelAtPeriodEnd: false,
      periodEnd: new Date("2027-01-12T00:00:00.000Z"),
      plan: {
        displayName: "Pro",
        price: { recurring: { interval: "month" }, unitAmount: 499 },
      },
      status: "active",
      ...values,
    },
    now,
  );
  return {
    children: <Button>{action}</Button>,
    label,
    message,
    name: "Pro",
    price,
    usage: { percent, resetsOn: "January 12, 2027" },
  };
}

const meta = preview.meta({
  component: PlanSummary,
  parameters: {
    docs: {
      description: {
        component: "Someone's plan, what happens next and what they used.",
      },
    },
  },
});

export const Active = meta.story({ args: paid({}) });
export const Trial = meta.story({ args: paid({ status: "trialing" }, 0) });
export const Ending = meta.story({ args: paid({ cancelAtPeriodEnd: true }) });
export const PaymentProblem = meta.story({
  args: paid({ status: "past_due" }),
});
export const Unpaid = meta.story({ args: paid({ status: "unpaid" }) });
export const Paused = meta.story({ args: paid({ status: "paused" }) });
export const StripeUnreachable = meta.story({
  args: paid({ periodEnd: new Date("2026-01-26T00:00:00.000Z") }),
});
export const Ended = meta.story({
  args: {
    children: <Button>Upgrade to Pro for $4.99 per month</Button>,
    message: "Pro ended on January 26, 2026.",
    name: "Free",
    usage: { percent: 100, resetsOn: "January 12, 2027" },
  },
});
export const Free = meta.story({
  args: {
    children: <Button>Upgrade to Pro for $4.99 per month</Button>,
    message: "You’re on the free plan.",
    name: "Free",
    usage: { percent: 0, resetsOn: null },
  },
});
