import { expect, test } from "vitest";
import { describeSubscription } from "./describe-subscription";

const now = new Date("2026-10-25T12:00:00.000Z");
const subscription = {
  cancelAt: null,
  cancelAtPeriodEnd: false,
  periodEnd: new Date("2026-11-20T23:30:00.000Z"),
  periodStart: new Date("2026-10-20T23:30:00.000Z"),
  plan: { price: { unitAmount: 799 } },
  status: "active",
};

test.each([
  ["active", {}, "Active", "Next payment", "November 20, 2026"],
  [
    "on trial",
    { status: "trialing" },
    "Trial",
    "First payment",
    "November 20, 2026",
  ],
  [
    "cancelled at the end of the period",
    { cancelAtPeriodEnd: true },
    "Ending",
    "End date",
    "November 20, 2026",
  ],
  [
    "cancelled on a date",
    { cancelAt: new Date("2026-11-02T10:00:00.000Z") },
    "Ending",
    "End date",
    "November 2, 2026",
  ],
])("a subscription that is %s", (_case, values, status, heading, date) => {
  const result = describeSubscription({ ...subscription, ...values }, now);
  expect(result).toMatchObject({ date, heading, status });
  expect(result.detail.includes("charge")).toBe(status !== "Ending");
  expect(result.period).toEqual({
    end: "November 20, 2026",
    start: "October 20, 2026",
  });
});

test.each([
  ["missing", { periodEnd: null, periodStart: null }],
  ["already past", { periodEnd: new Date("2026-10-24T00:00:00.000Z") }],
])("no date is made up when the stored one is %s", (_case, values) => {
  for (const cancelAtPeriodEnd of [false, true])
    expect(
      describeSubscription(
        { ...subscription, ...values, cancelAtPeriodEnd },
        now,
      ),
    ).toMatchObject({
      date: null,
      detail: expect.stringContaining("billing portal"),
    });
});
