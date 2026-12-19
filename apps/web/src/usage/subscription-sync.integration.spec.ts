import {
  findCustomersToSync,
  prepareCheckout,
  syncCustomerSubscriptions,
  syncUserSubscriptions,
} from "@acme/auth";
import {
  Plan,
  Price,
  Subscription,
  UsageAggregate,
  UsagePeriod,
  user,
} from "@acme/db/schema";
import { findActiveSubscription, getUsageQuota } from "@acme/db/usage";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createPostgresFixture } from "~/testing/postgres";

const DAY = 24 * 60 * 60 * 1000;
const OWNER = "owner";
const CUSTOMER = "cus";
const now = new Date("2026-12-18T12:00:00.000Z");
const daysFromNow = (days: number) => new Date(now.getTime() + days * DAY);
const seconds = (date: Date) => date.getTime() / 1000;

const stripe = vi.hoisted(() => {
  class StripeInvalidRequestError extends Error {
    code = "resource_missing";
  }
  return {
    db: undefined as unknown,
    list: vi.fn(),
    retrieveCustomer: vi.fn(),
    StripeInvalidRequestError,
  };
});
vi.mock("@acme/db/client", () => ({
  get db() {
    return stripe.db;
  },
}));
vi.mock("@acme/auth/env", () => ({ env: { STRIPE_SECRET_KEY: "unused" } }));
vi.mock("stripe", () => ({
  default: class {
    static errors = {
      StripeInvalidRequestError: stripe.StripeInvalidRequestError,
    };
    customers = { retrieve: stripe.retrieveCustomer };
    subscriptions = { list: stripe.list };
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
stripe.db = db;

beforeEach(async () => {
  vi.useFakeTimers({ now, toFake: ["Date"] });
  await db
    .insert(user)
    .values({ email: "owner@example.invalid", id: OWNER, name: "Owner" });
  await db.insert(Plan).values([
    { displayName: "Free", id: "free", name: "free", quota: 50 },
    { displayName: "Pro", id: "pro", name: "pro", quota: 500 },
  ]);
  await db.insert(Price).values({
    currency: "usd",
    id: "price_pro",
    planId: "pro",
    recurring: { interval: "month", intervalCount: 1 },
    type: "recurring",
    unitAmount: 499,
  });
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  stripe.list.mockReset();
  stripe.retrieveCustomer.mockReset();
  await db.delete(UsagePeriod);
  await db.delete(Subscription);
  await db.delete(Price);
  await db.delete(Plan);
  await db.delete(user);
});

/** What we stored when the last webhook arrived, almost 11 months ago. */
const stale = {
  id: "subscription",
  periodEnd: new Date("2026-01-26T00:00:00.000Z"),
  periodStart: new Date("2025-12-26T00:00:00.000Z"),
  planName: "pro",
  referenceId: OWNER,
  status: "active",
  stripeCustomerId: CUSTOMER,
  stripeSubscriptionId: "sub",
};

function store(values: Partial<typeof Subscription.$inferInsert> = {}) {
  return db.insert(Subscription).values({ ...stale, ...values });
}

/** A subscription as Stripe has it now. */
function inStripe(values: Record<string, unknown> = {}) {
  return {
    cancel_at: null,
    cancel_at_period_end: false,
    canceled_at: null,
    ended_at: null,
    id: "sub",
    items: {
      data: [
        {
          current_period_end: seconds(daysFromNow(8)),
          current_period_start: seconds(daysFromNow(-22)),
          price: { id: "price_pro", recurring: { interval: "month" } },
        },
      ],
    },
    metadata: {},
    status: "active",
    trial_end: null,
    trial_start: null,
    ...values,
  };
}

const readSubscription = () => db.query.Subscription.findFirst();

test("a subscription whose webhooks stopped catches up with its renewals", async () => {
  await store();
  stripe.list.mockReturnValue([inStripe()]);
  await syncUserSubscriptions(OWNER);

  expect(await findActiveSubscription(db, OWNER)).toMatchObject({
    periodEnd: daysFromNow(8),
    periodStart: daysFromNow(-22),
    status: "active",
  });
  expect(await getUsageQuota(db, OWNER)).toMatchObject({
    quotaUsd: 5,
    subscriptionType: "pro",
  });
});

test("a subscription that was canceled in Stripe stops being active", async () => {
  await store();
  const ended = new Date("2026-03-26T00:00:00.000Z");
  stripe.list.mockReturnValue([
    inStripe({ ended_at: seconds(ended), status: "canceled" }),
  ]);
  await syncUserSubscriptions(OWNER);

  expect(await readSubscription()).toMatchObject({
    endedAt: ended,
    status: "canceled",
  });
  expect(await findActiveSubscription(db, OWNER)).toBeUndefined();
});

test("a subscription that Stripe deleted ended with its last known period", async () => {
  await store();
  stripe.list.mockReturnValue([]);
  await syncUserSubscriptions(OWNER);

  expect(await readSubscription()).toMatchObject({
    endedAt: stale.periodEnd,
    status: "canceled",
  });
  expect(await getUsageQuota(db, OWNER)).toMatchObject({
    subscriptionType: "free",
  });
});

test("a customer that Stripe doesn't know has no subscription", async () => {
  vi.spyOn(console, "error").mockReturnValue();
  await store({ periodEnd: daysFromNow(8) });
  stripe.list.mockImplementation(() => {
    throw new stripe.StripeInvalidRequestError("No such customer");
  });
  await syncUserSubscriptions(OWNER);
  expect(await readSubscription()).toMatchObject({
    endedAt: now,
    status: "canceled",
  });
});

test("nothing changes when Stripe can't be reached", async () => {
  await store();
  const before = await readSubscription();
  stripe.list.mockImplementation(() => {
    throw new Error("Stripe is down");
  });
  await expect(syncUserSubscriptions(OWNER)).rejects.toThrow("Stripe is down");
  expect(await readSubscription()).toEqual(before);
});

test("a finished checkout counts even when its webhook never arrives", async () => {
  await store({
    periodEnd: null,
    periodStart: null,
    status: "incomplete",
    stripeSubscriptionId: null,
  });
  stripe.list.mockReturnValue([
    inStripe({ metadata: { subscriptionId: stale.id } }),
    // An older subscription from the same checkout must not replace it.
    inStripe({
      id: "sub_old",
      metadata: { subscriptionId: stale.id },
      status: "canceled",
    }),
  ]);
  await syncCustomerSubscriptions(CUSTOMER);
  expect(await readSubscription()).toMatchObject({
    status: "active",
    stripeSubscriptionId: "sub",
  });
});

test("the paid plan lasts while Stripe retries a payment, and stops after that", async () => {
  await store();
  stripe.list.mockReturnValue([inStripe({ status: "past_due" })]);
  await syncUserSubscriptions(OWNER);
  expect(await getUsageQuota(db, OWNER)).toMatchObject({
    subscriptionType: "pro",
  });

  stripe.list.mockReturnValue([inStripe({ status: "unpaid" })]);
  await syncUserSubscriptions(OWNER);
  expect(await getUsageQuota(db, OWNER)).toMatchObject({
    subscriptionType: "free",
  });
});

test("the daily check covers every subscription that can still change", async () => {
  const checkout = { status: "incomplete", stripeSubscriptionId: null };
  const cases = {
    abandoned: { ...checkout, updatedAt: daysFromNow(-3) },
    active: {},
    canceled: { status: "canceled" },
    expired: { status: "incomplete_expired" },
    "new checkout": { ...checkout, updatedAt: daysFromNow(-1) },
    unpaid: { status: "unpaid" },
  };
  for (const [name, values] of Object.entries(cases))
    await store({ id: name, stripeCustomerId: name, ...values });
  expect((await findCustomersToSync()).sort()).toEqual([
    "active",
    "new checkout",
    "unpaid",
  ]);
});

const missing = () => {
  throw new stripe.StripeInvalidRequestError("No such customer");
};

test.each([
  ["never had", missing],
  ["deleted", async () => ({ deleted: true, id: CUSTOMER })],
])("checkout starts over for a customer that Stripe %s", async (_, answer) => {
  vi.spyOn(console, "error").mockReturnValue();
  await db.update(user).set({ stripeCustomerId: CUSTOMER });
  await store({ id: "old" });
  await store({
    id: "unfinished",
    status: "incomplete",
    stripeSubscriptionId: null,
  });
  stripe.list.mockImplementation(missing);
  stripe.retrieveCustomer.mockImplementation(answer);
  await prepareCheckout(OWNER);

  expect(await db.query.user.findFirst()).toMatchObject({
    stripeCustomerId: null,
  });
  const statuses = (await db.query.Subscription.findMany()).map(
    ({ id, status }) => [id, status],
  );
  expect(Object.fromEntries(statuses)).toEqual({
    old: "canceled",
    unfinished: "incomplete_expired",
  });
});

test("checkout keeps the customer when Stripe has it or can't be reached", async () => {
  await db.update(user).set({ stripeCustomerId: CUSTOMER });
  stripe.retrieveCustomer.mockResolvedValue({ id: CUSTOMER });
  await prepareCheckout(OWNER);
  stripe.retrieveCustomer.mockRejectedValue(new Error("Stripe is down"));
  await expect(prepareCheckout(OWNER)).rejects.toThrow("Stripe is down");
  expect(await db.query.user.findFirst()).toMatchObject({
    stripeCustomerId: CUSTOMER,
  });
});
