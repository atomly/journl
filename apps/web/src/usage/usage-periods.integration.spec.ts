import { handleStripeWebhookEvent } from "@acme/auth";
import {
  Plan,
  Price,
  Subscription,
  UsageAggregate,
  UsagePeriod,
  user,
} from "@acme/db/schema";
import { ensureUsagePeriodAtDate, getUsageQuota } from "@acme/db/usage";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createPostgresFixture } from "~/testing/postgres";

const DAY = 24 * 60 * 60 * 1000;
const OWNER = "owner";
const STRIPE_ID = "sub_stripe";
/** Every paid period in these tests starts here and lasts until `renewal`. */
const start = new Date("2026-10-20T15:30:00.000Z");
const renewal = new Date("2026-11-20T15:30:00.000Z");
const secondRenewal = new Date("2026-12-20T15:30:00.000Z");

const fixture = vi.hoisted(() => ({
  db: undefined as unknown,
  list: vi.fn(),
}));
vi.mock("@acme/db/client", () => ({
  get db() {
    return fixture.db;
  },
}));
vi.mock("@acme/auth/env", () => ({ env: { STRIPE_SECRET_KEY: "unused" } }));
vi.mock("stripe", () => ({
  default: class {
    static errors = { StripeInvalidRequestError: Error };
    subscriptions = { list: fixture.list };
  },
}));

const { db } = createPostgresFixture({
  Plan,
  Price,
  Subscription,
  UsageAggregate,
  UsagePeriod,
  user,
});
fixture.db = db;

beforeEach(async () => {
  vi.useFakeTimers({ now: start, toFake: ["Date"] });
  await db.insert(user).values({
    email: "owner@example.invalid",
    id: OWNER,
    name: "Owner",
  });
  await db.insert(Plan).values([
    { displayName: "Free", id: "free", name: "free", quota: 50 },
    { displayName: "Pro", id: "pro", name: "pro", quota: 500 },
    { displayName: "Max", id: "max", name: "max", quota: 2000 },
  ]);
  await db.insert(Price).values(
    ["pro", "max"].map((planId) => ({
      currency: "usd",
      id: `price_${planId}`,
      planId,
      recurring: { interval: "month" as const, intervalCount: 1 },
      type: "recurring" as const,
      unitAmount: 799,
    })),
  );
});

afterEach(async () => {
  vi.useRealTimers();
  fixture.list.mockReset();
  await db.delete(UsagePeriod);
  await db.delete(Subscription);
  await db.delete(Price);
  await db.delete(Plan);
  await db.delete(user);
});

function subscribe(values: Partial<typeof Subscription.$inferInsert> = {}) {
  return db.insert(Subscription).values({
    id: "subscription",
    periodEnd: renewal,
    periodStart: start,
    planName: "pro",
    referenceId: OWNER,
    status: "active",
    stripeCustomerId: "cus",
    stripeSubscriptionId: STRIPE_ID,
    ...values,
  });
}

const seconds = (date: Date) => date.getTime() / 1000;

/** Send a webhook while Stripe reports this as the current subscription. */
async function receiveWebhook({
  end = renewal,
  from = start,
  price = "price_pro",
  type = "customer.subscription.updated",
  ...current
}: {
  cancel_at?: number;
  cancel_at_period_end?: boolean;
  end?: Date;
  ended_at?: number;
  from?: Date;
  price?: string;
  status?: string;
  type?: string;
} = {}) {
  fixture.list.mockReturnValue([
    {
      cancel_at: null,
      cancel_at_period_end: false,
      canceled_at: null,
      ended_at: null,
      id: STRIPE_ID,
      items: {
        data: [
          {
            current_period_end: seconds(end),
            current_period_start: seconds(from),
            price: { id: price, recurring: { interval: "month" } },
          },
        ],
      },
      metadata: {},
      status: "active",
      trial_end: null,
      trial_start: null,
      ...current,
    },
  ]);
  await handleStripeWebhookEvent({
    data: { object: { customer: "cus", id: STRIPE_ID } },
    type,
  } as Parameters<typeof handleStripeWebhookEvent>[0]);
}

async function spend(usd: number, at: Date) {
  const period = await ensureUsagePeriodAtDate(db, OWNER, at.toISOString());
  const total = Number(period.usageAggregate?.total_cost ?? 0) + usd;
  await db
    .insert(UsageAggregate)
    .values({
      total_cost: String(total),
      usage_period_id: period.id,
      user_id: OWNER,
    })
    .onConflictDoUpdate({
      set: { total_cost: String(total) },
      target: [UsageAggregate.user_id, UsageAggregate.usage_period_id],
    });
  return period;
}

function quotaAt(date: Date) {
  vi.setSystemTime(date);
  return getUsageQuota(db, OWNER);
}

const after = (date: Date, ms: number) => new Date(date.getTime() + ms);

test("a paid allowance resets exactly when Stripe renews the subscription", async () => {
  await subscribe();
  await receiveWebhook();
  await spend(4, after(renewal, -1));
  await receiveWebhook({ end: secondRenewal, from: renewal });

  expect(await quotaAt(after(renewal, -1))).toMatchObject({
    currentUsageUsd: 4,
    subscriptionType: "pro",
  });
  expect(await quotaAt(renewal)).toMatchObject({
    currentUsageUsd: 0,
    subscriptionType: "pro",
  });
  // Usage reported late still counts where it happened.
  await spend(0.5, after(renewal, -1));
  expect(await quotaAt(renewal)).toMatchObject({ currentUsageUsd: 0 });
});

test("usage between a renewal and its webhook counts towards the new paid period", async () => {
  await subscribe();
  await receiveWebhook();
  expect(await quotaAt(renewal)).toMatchObject({
    quotaUsd: 5,
    subscriptionType: "pro",
  });
  await spend(3, after(renewal, 1000));
  expect(await quotaAt(after(renewal, 2000))).toMatchObject({
    currentUsageUsd: 3,
    subscriptionType: "pro",
  });

  await receiveWebhook({ end: secondRenewal, from: renewal });
  const quota = await quotaAt(after(renewal, 3000));
  expect(quota).toMatchObject({ currentUsageUsd: 3, subscriptionType: "pro" });
  expect(new Date(quota.periodEnd ?? "")).toEqual(secondRenewal);
  expect(await db.$count(UsagePeriod)).toBe(2);
});

test("a missed renewal is assumed for one period only", async () => {
  await subscribe();
  await receiveWebhook();
  expect(await quotaAt(after(renewal, 32 * DAY))).toMatchObject({
    subscriptionType: "free",
  });
});

test.each([{ cancelAtPeriodEnd: true }, { cancelAt: renewal }])(
  "a cancelled subscription gives way to the free plan: %o",
  async (values) => {
    await subscribe(values);
    await spend(4, start);
    expect(await quotaAt(after(renewal, -1))).toMatchObject({
      currentUsageUsd: 4,
      subscriptionType: "pro",
    });
    expect(await quotaAt(renewal)).toMatchObject({
      currentUsageUsd: 0,
      subscriptionType: "free",
    });
    await spend(0.1, renewal);
    expect(await quotaAt(renewal)).toMatchObject({
      currentUsageUsd: 0.1,
      subscriptionType: "free",
    });
  },
);

test("cancelling immediately ends the paid allowance at once", async () => {
  await subscribe();
  await receiveWebhook();
  const ended = after(start, 5 * DAY);
  await receiveWebhook({
    ended_at: seconds(ended),
    status: "canceled",
    type: "customer.subscription.deleted",
  });
  expect(await quotaAt(after(ended, -1))).toMatchObject({
    subscriptionType: "pro",
  });
  expect(await quotaAt(ended)).toMatchObject({ subscriptionType: "free" });
});

test("duplicate and late webhooks keep the current dates and usage", async () => {
  await subscribe();
  await receiveWebhook();
  await spend(2, start);
  await receiveWebhook();
  // The plugin stores an old event's data first. Stripe's current state must win.
  await db.update(Subscription).set({
    cancelAt: renewal,
    endedAt: start,
    planName: "max",
    status: "canceled",
  });
  await receiveWebhook();
  expect(await quotaAt(start)).toMatchObject({
    currentUsageUsd: 2,
    quotaUsd: 5,
    subscriptionType: "pro",
  });
  expect(await db.$count(UsagePeriod)).toBe(1);
  expect(await db.query.Subscription.findFirst()).toMatchObject({
    cancelAt: null,
    endedAt: null,
    periodEnd: renewal,
    periodStart: start,
    planName: "pro",
    status: "active",
  });
});

test("changing plan or undoing a cancellation keeps the period's usage", async () => {
  await subscribe();
  await receiveWebhook();
  await spend(2, start);
  await receiveWebhook({ cancel_at_period_end: true });
  await receiveWebhook();
  await receiveWebhook({ price: "price_max" });
  expect(await quotaAt(after(start, DAY))).toMatchObject({
    currentUsageUsd: 2,
    quotaUsd: 20,
  });
  // Extending a trial moves the end and keeps the start.
  await receiveWebhook({ end: after(renewal, DAY), price: "price_max" });
  expect(await quotaAt(renewal)).toMatchObject({ currentUsageUsd: 2 });
  expect(await db.$count(UsagePeriod)).toBe(1);
});

test("a free period ends where a paid one starts", async () => {
  const signUp = after(start, -10 * DAY);
  const free = await spend(0.25, signUp);
  expect(new Date(free.period_start)).toEqual(
    new Date("2026-10-10T00:00:00.000Z"),
  );
  expect(new Date(free.period_end)).toEqual(
    new Date("2026-11-09T00:00:00.000Z"),
  );
  await subscribe();
  await receiveWebhook();
  expect(await quotaAt(after(start, -1))).toMatchObject({
    currentUsageUsd: 0.25,
    subscriptionType: "free",
  });
  expect(await quotaAt(start)).toMatchObject({
    currentUsageUsd: 0,
    subscriptionType: "pro",
  });
  const trimmed = await db.query.UsagePeriod.findFirst({
    where: eq(UsagePeriod.id, free.id),
  });
  expect(new Date(trimmed?.period_end ?? "")).toEqual(start);
});

test("usage that arrives together or out of order shares one free period", async () => {
  const periods = await Promise.all(
    [3, 1, 2, 0].map((ms) =>
      ensureUsagePeriodAtDate(db, OWNER, after(start, ms).toISOString()),
    ),
  );
  expect(new Set(periods.map(({ id }) => id)).size).toBe(1);
});

test("with two active subscriptions, the one that covers today counts", async () => {
  await subscribe();
  await subscribe({
    id: "later",
    periodEnd: after(secondRenewal, 31 * DAY),
    periodStart: secondRenewal,
    planName: "max",
    stripeSubscriptionId: "sub_later",
  });
  expect(await quotaAt(start)).toMatchObject({ quotaUsd: 5 });
});
