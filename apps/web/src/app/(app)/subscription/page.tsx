import { syncUserSubscriptions } from "@acme/auth";
import { withAuth } from "~/app/_guards/page-guards";
import { getUser } from "~/auth/server";
import { centsToDollars } from "~/lib/currency";
import { api } from "~/trpc/server";
import { BillingButton } from "../_components/billing-button";
import {
  describeSubscription,
  formatDate,
} from "./_components/describe-subscription";
import { PlanSummary } from "./_components/plan-summary";

export const dynamic = "force-dynamic";

async function SubscriptionPage() {
  const { id } = await getUser();
  // Also covers coming back from Stripe before its webhook arrives. If Stripe
  // can't be reached, show what we stored last.
  await syncUserSubscriptions(id).catch((error) => {
    console.error("Failed to sync subscriptions with Stripe", error);
  });

  return (
    <div data-workspace-section className="pt-8 pb-24 text-card-foreground">
      <div className="space-y-8">
        <h1 className="text-balance font-semibold text-3xl tracking-tight md:text-[40px]">
          Plan Summary
        </h1>
        <CurrentPlan />
      </div>
    </div>
  );
}

async function CurrentPlan() {
  const [subscription, quota] = await Promise.all([
    api.subscription.getSubscription(),
    api.usage.getUsageQuota(),
  ]);
  const { currentUsageUsd, periodEnd, quotaUsd } = quota;
  const usage = {
    percent:
      quotaUsd > 0 ? Math.min(100, (currentUsageUsd / quotaUsd) * 100) : 100,
    resetsOn: periodEnd && formatDate(new Date(periodEnd)),
  };

  if (subscription) {
    const { action, label, message, price } =
      describeSubscription(subscription);
    return (
      <PlanSummary
        label={label}
        message={message}
        name={subscription.plan.displayName}
        price={price}
        usage={usage}
      >
        <BillingButton>{action}</BillingButton>
      </PlanSummary>
    );
  }

  const [ended, pro] = await Promise.all([
    api.subscription.getEndedSubscription(),
    api.subscription.getProPlan(),
  ]);
  return (
    <PlanSummary
      message={
        ended?.plan && ended.endedAt
          ? `${ended.plan.displayName} ended on ${formatDate(ended.endedAt)}.`
          : "You’re on the free plan."
      }
      name="Free"
      usage={usage}
    >
      {pro && (
        <BillingButton upgradeTo={pro.name}>
          Upgrade to {pro.displayName} for{" "}
          {centsToDollars(pro.price, { decimals: 2 })} per {pro.interval}
        </BillingButton>
      )}
    </PlanSummary>
  );
}

export default withAuth(SubscriptionPage);
