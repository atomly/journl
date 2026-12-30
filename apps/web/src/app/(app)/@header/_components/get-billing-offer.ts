import "server-only";
import { cache } from "react";
import { describeSubscription } from "~/app/(app)/subscription/_components/describe-subscription";
import { api } from "~/trpc/server";

/**
 * The one billing action that matters now. Most subscribers have none.
 *
 * The header waits for it, or the button would move the others when it arrives.
 * So the layout starts it together with its own reads, and a page never fails
 * because of it.
 */
export const getBillingOffer = cache(async () => {
  try {
    const [subscription, plan] = await Promise.all([
      api.subscription.getSubscription(),
      api.subscription.getProPlan(),
    ]);
    if (subscription)
      return describeSubscription(subscription).needsAttention
        ? { label: "Billing" }
        : undefined;
    if (plan) return { label: "Upgrade", upgradeTo: plan.name };
    console.error("No pro plan found");
  } catch (error) {
    console.error("Failed to read the billing offer", error);
  }
});
