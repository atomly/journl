import { syncUserSubscriptions } from "@acme/auth";
import { Card, CardContent } from "@acme/ui/card";
import { CreditCard, Shield } from "lucide-react";
import { redirect } from "next/navigation";
import { withAuth } from "~/app/_guards/page-guards";
import { getUser } from "~/auth/server";
import { api } from "~/trpc/server";
import { describeSubscription } from "./_components/describe-subscription";
import { SubscriptionView } from "./_components/subscription-view";

export const dynamic = "force-dynamic";

async function SubscriptionPage() {
  const { id } = await getUser();
  // Also covers coming back from Stripe before its webhook arrives. If Stripe
  // can't be reached, show what we stored last.
  await syncUserSubscriptions(id).catch((error) => {
    console.error("Failed to sync subscriptions with Stripe", error);
  });
  const subscription = await api.subscription.getSubscription();

  if (!subscription) {
    redirect("/journal");
  }

  const { date, detail, heading, status } = describeSubscription(subscription);

  return (
    <div data-workspace-section className="pt-8 pb-24 text-card-foreground">
      <div className="space-y-8">
        <h1 className="text-balance font-semibold text-3xl tracking-tight md:text-[40px]">
          Plan Summary
        </h1>

        {/* Main Plan Card */}
        <SubscriptionView subscription={subscription} />

        {/* Additional Info Cards */}
        <div className="grid gap-6 md:grid-cols-2">
          <Card className="rounded-xl bg-secondary/50 shadow-none">
            <CardContent>
              <div className="mb-4 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                  <CreditCard className="size-5" />
                </div>
                <h3 className="font-semibold">{heading}</h3>
              </div>
              <p className="mb-1 font-bold text-2xl text-foreground">
                {date ?? "Unavailable"}
              </p>
              <p className="text-muted-foreground text-sm">{detail}</p>
            </CardContent>
          </Card>

          <Card className="rounded-xl bg-secondary/50 shadow-none">
            <CardContent>
              <div className="mb-4 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                  <Shield className="size-5" />
                </div>
                <h3 className="font-semibold">Account Status</h3>
              </div>
              <p className="mb-1 font-bold text-2xl text-foreground">
                {status}
              </p>
              {status === "Ending" && date && (
                <p className="text-muted-foreground text-sm">
                  Your subscription ends on {date}.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default withAuth(SubscriptionPage);
