"use client";

import { Button } from "@acme/ui/button";
import { toast } from "@acme/ui/toast";
import { useMutation } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import type { ComponentProps } from "react";
import { useTRPC } from "~/trpc/react";

/** This page checks with Stripe, so people see the result of what they just did. */
const RETURN_URL = "/subscription";

type BillingButtonProps = ComponentProps<typeof Button> & {
  /** The plan to subscribe to. Without one, the button opens the billing portal. */
  upgradeTo?: string;
};

/** Take someone to Stripe, to subscribe or to manage their subscription. */
export function BillingButton({ upgradeTo, ...props }: BillingButtonProps) {
  const pathname = usePathname();
  const router = useRouter();
  const trpc = useTRPC();

  const onError = (error: unknown) => {
    console.error("Failed to open Stripe", error);
    toast.add({
      description: "We couldn’t open the billing page. Please try again.",
      priority: "high",
      type: "error",
    });
  };
  const onSuccess = ({ url }: { url?: string | null }) => {
    if (url) router.push(url);
    else onError(new Error("Stripe returned no URL"));
  };
  const upgrade = useMutation(
    trpc.subscription.upgradeSubscription.mutationOptions({
      onError,
      onSuccess,
    }),
  );
  const openPortal = useMutation(
    trpc.subscription.createBillingPortal.mutationOptions({
      onError,
      onSuccess,
    }),
  );

  function handleClick() {
    if (upgradeTo)
      upgrade.mutate({
        cancelUrl: pathname,
        plan: upgradeTo,
        returnUrl: RETURN_URL,
        successUrl: RETURN_URL,
      });
    else openPortal.mutate({ returnUrl: RETURN_URL });
  }

  return (
    <Button
      disabled={upgrade.isPending || openPortal.isPending}
      onClick={handleClick}
      {...props}
    />
  );
}
