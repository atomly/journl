import { cn } from "@acme/ui/utils";
import { describeSubscription } from "~/app/(app)/subscription/_components/describe-subscription";
import { api } from "~/trpc/server";
import { BillingButton } from "../../_components/billing-button";

/**
 * Offer the one billing action that matters now. Most subscribers see nothing.
 * A phone has room for a payment that needs someone, but not for an offer. The
 * account menu has the plans there.
 */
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
      className="max-[700px]:hidden"
      long={`Upgrade to ${plan.displayName}`}
      short="Upgrade"
      upgradeTo={plan.name}
    />
  );
}

function HeaderButton({
  className,
  long,
  short,
  upgradeTo,
}: {
  className?: string;
  long: string;
  short: string;
  upgradeTo?: string;
}) {
  return (
    <BillingButton
      data-slot="header-subscription-button"
      className={cn("rounded-md border", className)}
      size="sm"
      upgradeTo={upgradeTo}
      variant="background"
    >
      <span className="inline @[320px]:hidden">{short}</span>
      <span className="@[320px]:inline hidden">{long}</span>
    </BillingButton>
  );
}
