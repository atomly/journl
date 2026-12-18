import { describeSubscription } from "~/app/(app)/subscription/_components/describe-subscription";
import { api } from "~/trpc/server";
import { BillingButton } from "../../_components/billing-button";

/** Offer the one billing action that matters now. Most subscribers see nothing. */
export async function HeaderSubscriptionButton() {
  const subscription = await api.subscription.getSubscription();

  if (subscription) {
    const { action, needsAttention } = describeSubscription(subscription);
    if (!needsAttention) return null;
    return <HeaderButton long={action} short="Billing" />;
  }

  const plan = await api.subscription.getProPlan();
  if (!plan) {
    console.error("No pro plan found");
    return null;
  }
  return (
    <HeaderButton
      long={`Upgrade to ${plan.displayName}`}
      short="Upgrade"
      upgradeTo={plan.name}
    />
  );
}

function HeaderButton({
  long,
  short,
  upgradeTo,
}: {
  long: string;
  short: string;
  upgradeTo?: string;
}) {
  return (
    <BillingButton
      data-slot="header-subscription-button"
      className="rounded-md border"
      size="sm"
      upgradeTo={upgradeTo}
      variant="background"
    >
      <span className="inline @[320px]:hidden">{short}</span>
      <span className="@[320px]:inline hidden">{long}</span>
    </BillingButton>
  );
}
