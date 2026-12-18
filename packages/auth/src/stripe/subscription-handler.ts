import { db } from "@acme/db/client";
import { Price, Subscription } from "@acme/db/schema";
import { recordSubscriptionPeriod } from "@acme/db/usage";
import { eq, sql } from "drizzle-orm";
import type Stripe from "stripe";
import { stripeClient } from "../stripe-client";

export async function handleSubscriptionEvents(
  event: Stripe.Event,
): Promise<void> {
  const customerId = getCustomerIdFromEvent(event);

  if (!customerId) {
    console.warn(`No customer id found for event: ${event.type}`);
    return;
  }

  const subscriptionId = getSubscriptionIdFromEvent(event);
  const canFallbackToLatestSubscription =
    shouldFallbackToLatestSubscription(event);

  if (!subscriptionId && !canFallbackToLatestSubscription) {
    console.warn(`No subscription id found for event: ${event.type}`);
    return;
  }

  const stripeSubscription = await retrieveStripeSubscription({
    canFallbackToLatestSubscription,
    customerId,
    subscriptionId,
  });

  if (!stripeSubscription) {
    await markSubscriptionsCanceledByCustomerId(customerId);
    return;
  }

  const firstItem = stripeSubscription.items.data[0];
  const price =
    firstItem &&
    (await db.query.Price.findFirst({
      where: eq(Price.id, firstItem.price.id),
      with: { plan: true },
    }));

  // The auth plugin stores what the event says, and events can arrive late or
  // twice. Replace all of it with the subscription as it is now.
  const [updatedSubscription] = await db
    .update(Subscription)
    .set({
      cancelAt: toDate(stripeSubscription.cancel_at),
      cancelAtPeriodEnd: stripeSubscription.cancel_at_period_end,
      canceledAt: toDate(stripeSubscription.canceled_at),
      endedAt: toDate(stripeSubscription.ended_at),
      periodEnd: toDate(firstItem?.current_period_end) ?? undefined,
      periodStart: toDate(firstItem?.current_period_start) ?? undefined,
      planName: price?.plan.name,
      status: stripeSubscription.status,
      trialEnd: toDate(stripeSubscription.trial_end),
      trialStart: toDate(stripeSubscription.trial_start),
    })
    .where(eq(Subscription.stripeSubscriptionId, stripeSubscription.id))
    .returning();

  if (updatedSubscription && isPaidUsageStatus(updatedSubscription.status)) {
    await recordSubscriptionPeriod(db, updatedSubscription);
  }
}

/** Stripe sends dates in seconds. */
function toDate(seconds: number | null | undefined) {
  return seconds ? new Date(seconds * 1000) : null;
}

function getCustomerIdFromEvent(event: Stripe.Event): string | null {
  const maybeCustomer = (event.data.object as { customer?: StripeId }).customer;

  return getStripeId(maybeCustomer);
}

function getSubscriptionIdFromEvent(event: Stripe.Event): string | null {
  if (event.type.startsWith("customer.subscription.")) {
    return (event.data.object as Stripe.Subscription).id;
  }

  if (event.type.startsWith("invoice.")) {
    const invoice = event.data.object as Stripe.Invoice;
    return getStripeId(
      invoice.parent?.subscription_details?.subscription as StripeId,
    );
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    return getStripeId(session.subscription as StripeId);
  }

  return null;
}

type StripeId = string | { id: string } | null | undefined;

function getStripeId(value: StripeId): string | null {
  if (!value) {
    return null;
  }

  return typeof value === "string" ? value : value.id;
}

async function retrieveStripeSubscription(input: {
  canFallbackToLatestSubscription: boolean;
  customerId: string;
  subscriptionId: string | null;
}) {
  if (input.subscriptionId) {
    try {
      return await stripeClient.subscriptions.retrieve(input.subscriptionId, {
        expand: ["default_payment_method"],
      });
    } catch (error) {
      if (!isStripeNotFoundError(error)) {
        throw error;
      }
    }
  }

  if (!input.canFallbackToLatestSubscription) {
    return null;
  }

  const subscriptions = await stripeClient.subscriptions.list({
    customer: input.customerId,
    expand: ["data.default_payment_method"],
    limit: 1,
    status: "all",
  });

  return subscriptions.data[0] ?? null;
}

async function markSubscriptionsCanceledByCustomerId(customerId: string) {
  await db
    .update(Subscription)
    .set({
      cancelAtPeriodEnd: false,
      endedAt: sql`coalesce(${Subscription.endedAt}, ${new Date().toISOString()})`,
      status: "canceled",
    })
    .where(eq(Subscription.stripeCustomerId, customerId));
}

function isStripeNotFoundError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "statusCode" in error &&
    (error as { statusCode?: number }).statusCode === 404
  );
}

function shouldFallbackToLatestSubscription(event: Stripe.Event) {
  return event.type === "checkout.session.completed";
}

function isPaidUsageStatus(status: string | null | undefined) {
  return status === "active" || status === "trialing";
}
