"use client";

import { Button } from "@acme/ui/button";
import { toast } from "@acme/ui/toast";
import { useMutation } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import type { ProPlan, Subscription } from "~/trpc";
import { useTRPC } from "~/trpc/react";

const CANCEL_URL = "/journal";
const SUCCESS_URL = "/journal";

type HeaderSubscriptionButtonProps = {
  subscription: Subscription;
  plan: Exclude<ProPlan, null>;
};

export function HeaderSubscriptionButton({
  subscription,
  plan,
}: HeaderSubscriptionButtonProps) {
  const pathname = usePathname();
  const trpc = useTRPC();
  const router = useRouter();
  const { mutateAsync: upgradeSubscription, isPending: isUpgrading } =
    useMutation(
      trpc.subscription.upgradeSubscription.mutationOptions({
        onError: (error) => {
          console.error("Subscription upgrade error:", error);
          // Handle specific error cases if needed
          toast.add({
            description: "Failed to upgrade subscription",
            priority: "high",
            type: "error",
          });
        },
      }),
    );
  const { mutate: openBillingPortal, isPending: isOpeningBillingPortal } =
    useMutation(
      trpc.subscription.createBillingPortal.mutationOptions({
        onError: (error) => {
          toast.add({
            description: error.message || "Failed to open billing portal",
            priority: "high",
            type: "error",
          });
        },
        onSuccess: (res) => {
          router.push(res.url);
        },
      }),
    );

  async function handleClick() {
    if (subscription) {
      return openBillingPortal({
        returnUrl: pathname,
      });
    }

    const res = await upgradeSubscription({
      cancelUrl: CANCEL_URL,
      plan: plan.name,
      returnUrl: pathname,
      successUrl: SUCCESS_URL,
    });

    if (res.url) {
      router.push(res.url);
    } else {
      toast.add({
        description: "Failed to create checkout session",
        priority: "high",
        type: "error",
      });
    }
  }

  return (
    <Button
      data-slot="header-subscription-button"
      onClick={handleClick}
      disabled={isUpgrading || isOpeningBillingPortal}
      size="sm"
      className="rounded-md border"
      variant="background"
    >
      {subscription ? (
        <>
          <span className="inline @[320px]:hidden">Billing</span>
          <span className="@[320px]:inline hidden">Manage subscription</span>
        </>
      ) : (
        <>
          <span className="inline @[280px]:hidden">Upgrade</span>
          <span className="@[280px]:inline hidden">
            Upgrade to {plan.displayName}
          </span>
        </>
      )}
    </Button>
  );
}
