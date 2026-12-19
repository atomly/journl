import { db } from "@acme/db/client";
import { Price, Subscription, user } from "@acme/db/schema";
import { hasPaidAccess, recordSubscriptionPeriod } from "@acme/db/usage";
import {
  and,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import Stripe from "stripe";
import { stripeClient } from "../stripe-client";

/** Stripe never changes a subscription with one of these statuses again. */
const ENDED_STATUSES = ["canceled", "incomplete_expired"];
/** A checkout page expires after one day. Two days leave room for a late check. */
const CHECKOUT_WINDOW = 2 * 24 * 60 * 60 * 1000;
/** People wait for this when they open their billing page. Webhooks retry later. */
const REQUEST_OPTIONS = { maxNetworkRetries: 0, timeout: 5000 };

/**
 * Make our copy of a customer's subscriptions match Stripe.
 *
 * Webhooks can arrive late, twice or never, so they only tell us when to look.
 * What we store always comes from Stripe's current state. Running this again is
 * safe.
 */
export async function syncCustomerSubscriptions(customerId: string) {
  // Read our copy first. A subscription that starts after this is not missing.
  const stored = await db.query.Subscription.findMany({
    where: eq(Subscription.stripeCustomerId, customerId),
  });
  const current = await listStripeSubscriptions(customerId);
  for (const subscription of current)
    await saveSubscription(customerId, subscription);

  // Stripe deletes old test subscriptions without sending an event.
  const currentIds = new Set(current.map(({ id }) => id));
  const missing = stored.filter(
    ({ status, stripeSubscriptionId }) =>
      stripeSubscriptionId &&
      !currentIds.has(stripeSubscriptionId) &&
      !ENDED_STATUSES.includes(status ?? ""),
  );
  if (missing.length > 0) await endSubscriptions(missing.map(({ id }) => id));
}

/** Make our copy of someone's subscriptions match Stripe. */
export async function syncUserSubscriptions(userId: string) {
  const customers = await findCustomers(eq(Subscription.referenceId, userId));
  for (const customerId of customers)
    await syncCustomerSubscriptions(customerId);
}

/**
 * Get someone's records ready for checkout.
 *
 * Checkout always fails for a customer that Stripe doesn't have, for example
 * after moving from a sandbox to live payments. Forget that customer, so that
 * checkout finds or creates the right one.
 */
export async function prepareCheckout(userId: string) {
  await syncUserSubscriptions(userId);

  const account = await db.query.user.findFirst({
    columns: { stripeCustomerId: true },
    where: eq(user.id, userId),
  });
  const customerId = account?.stripeCustomerId;
  if (!customerId || (await hasStripeCustomer(customerId))) return;

  await db.transaction(async (tx) => {
    await tx
      .update(user)
      .set({ stripeCustomerId: null })
      .where(eq(user.id, userId));
    // Checkout continues an unfinished attempt, with its old customer.
    await tx
      .update(Subscription)
      .set({ status: "incomplete_expired", updatedAt: new Date() })
      .where(
        and(
          eq(Subscription.stripeCustomerId, customerId),
          eq(Subscription.status, "incomplete"),
        ),
      );
  });
}

/** Find the customers whose subscriptions can still change. */
export function findCustomersToSync() {
  return findCustomers(
    and(
      notInArray(Subscription.status, ENDED_STATUSES),
      or(
        isNotNull(Subscription.stripeSubscriptionId),
        gt(Subscription.updatedAt, new Date(Date.now() - CHECKOUT_WINDOW)),
      ),
    ),
  );
}

async function findCustomers(where: ReturnType<typeof and>) {
  const rows = await db
    .selectDistinct({ customerId: Subscription.stripeCustomerId })
    .from(Subscription)
    .where(where);
  return rows.flatMap(({ customerId }) => customerId ?? []);
}

async function listStripeSubscriptions(customerId: string) {
  const subscriptions: Stripe.Subscription[] = [];
  try {
    for await (const subscription of stripeClient.subscriptions.list(
      { customer: customerId, limit: 100, status: "all" },
      REQUEST_OPTIONS,
    ))
      subscriptions.push(subscription);
  } catch (error) {
    if (!isMissingInStripe(error)) throw error;
    console.error("Stripe doesn't know this customer", { customerId });
  }
  return subscriptions;
}

async function hasStripeCustomer(customerId: string) {
  try {
    const customer = await stripeClient.customers.retrieve(
      customerId,
      undefined,
      REQUEST_OPTIONS,
    );
    return !customer.deleted;
  } catch (error) {
    if (!isMissingInStripe(error)) throw error;
    return false;
  }
}

function isMissingInStripe(error: unknown) {
  return (
    error instanceof Stripe.errors.StripeInvalidRequestError &&
    error.code === "resource_missing"
  );
}

async function saveSubscription(
  customerId: string,
  subscription: Stripe.Subscription,
) {
  const item = subscription.items.data[0];
  const price =
    item &&
    (await db.query.Price.findFirst({
      where: eq(Price.id, item.price.id),
      with: { plan: true },
    }));
  // Checkout creates the row before the subscription exists, and puts the row's
  // ID in the subscription's metadata.
  const { subscriptionId } = subscription.metadata;

  const [saved] = await db
    .update(Subscription)
    .set({
      billingInterval: item?.price.recurring?.interval,
      cancelAt: toDate(subscription.cancel_at),
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
      canceledAt: toDate(subscription.canceled_at),
      endedAt: toDate(subscription.ended_at),
      periodEnd: toDate(item?.current_period_end) ?? undefined,
      periodStart: toDate(item?.current_period_start) ?? undefined,
      planName: price?.plan.name,
      status: subscription.status,
      stripeSubscriptionId: subscription.id,
      trialEnd: toDate(subscription.trial_end),
      trialStart: toDate(subscription.trial_start),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(Subscription.stripeCustomerId, customerId),
        or(
          eq(Subscription.stripeSubscriptionId, subscription.id),
          subscriptionId
            ? and(
                isNull(Subscription.stripeSubscriptionId),
                eq(Subscription.id, subscriptionId),
              )
            : undefined,
        ),
      ),
    )
    .returning();

  if (saved && hasPaidAccess(saved)) await recordSubscriptionPeriod(db, saved);
}

/** End subscriptions that Stripe no longer has. They ended with their last period at the latest. */
async function endSubscriptions(ids: string[]) {
  const now = new Date();
  await db
    .update(Subscription)
    .set({
      cancelAtPeriodEnd: false,
      endedAt: sql`coalesce(${Subscription.endedAt}, least(${Subscription.periodEnd}, ${now.toISOString()}::timestamp))`,
      status: "canceled",
      updatedAt: now,
    })
    .where(inArray(Subscription.id, ids));
}

/** Stripe sends dates in seconds. */
function toDate(seconds: number | null | undefined) {
  return seconds ? new Date(seconds * 1000) : null;
}
