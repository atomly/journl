import { expect, test } from "vitest";
import { describeSubscription } from "./describe-subscription";

const now = new Date("2026-12-18T12:00:00.000Z");
const past = new Date("2026-01-26T00:00:00.000Z");
const subscription = {
  cancelAt: null,
  cancelAtPeriodEnd: false,
  periodEnd: new Date("2027-01-12T23:30:00.000Z"),
  plan: {
    displayName: "Pro",
    price: { recurring: { interval: "month" }, unitAmount: 499 },
  },
  status: "active",
};

test.each([
  [{}, "Active", "Renews on January 12, 2027 for $4.99."],
  [
    { status: "trialing" },
    "Trial",
    "Your trial ends on January 12, 2027. After that, Pro costs $4.99 per month.",
  ],
])("a subscription that continues: %o", (values, label, message) => {
  expect(
    describeSubscription({ ...subscription, ...values }, now),
  ).toMatchObject({
    action: "Manage subscription",
    label,
    message,
    needsAttention: false,
    price: "$4.99 per month",
  });
});

test.each([
  [{ cancelAtPeriodEnd: true }, "Ending", "until January 12, 2027"],
  [
    { cancelAt: new Date("2026-12-28T10:00:00.000Z") },
    "Ending",
    "until December 28, 2026",
  ],
  [{ status: "paused" }, "Paused", "Pro is paused"],
  // A failed payment matters more than a planned end.
  [
    { cancelAtPeriodEnd: true, status: "past_due" },
    "Payment problem",
    "to keep Pro",
  ],
  [{ status: "unpaid" }, "Payment problem", "Pro is off"],
])("a subscription that needs attention: %o", (values, label, message) => {
  expect(
    describeSubscription({ ...subscription, ...values }, now),
  ).toMatchObject({
    label,
    message: expect.stringContaining(message),
    needsAttention: true,
  });
});

test.each([null, past])(
  "a date in the past is never shown: %s",
  (periodEnd) => {
    for (const cancelAtPeriodEnd of [false, true]) {
      const { message } = describeSubscription(
        { ...subscription, cancelAtPeriodEnd, periodEnd },
        now,
      );
      expect(message).not.toMatch(/\d{4}/);
    }
  },
);
