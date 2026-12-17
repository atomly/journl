"use client";

import { Button } from "@acme/ui/button";
import { toast } from "@acme/ui/toast";
import type { BaseUIEvent } from "@base-ui/react/types";
import { useMutation } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import type { ComponentProps } from "react";
import type { Subscription } from "~/trpc";
import { useTRPC } from "~/trpc/react";

export const SubscriptionManageButton = ({
  activeSubscription,
  children,
  onClick,
  ...buttonProps
}: {
  activeSubscription: Subscription;
} & ComponentProps<typeof Button>) => {
  const pathname = usePathname();
  const trpc = useTRPC();
  const router = useRouter();

  const { mutate: openBillingPortal, isPending } = useMutation(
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

  if (!activeSubscription) {
    return null;
  }

  const handleClick = async (
    event: BaseUIEvent<React.MouseEvent<HTMLButtonElement>>,
  ) => {
    openBillingPortal({
      returnUrl: pathname,
    });
    onClick?.(event);
  };

  return (
    <Button
      onClick={handleClick}
      size="sm"
      variant="background"
      disabled={isPending}
      {...buttonProps}
    >
      {children}
    </Button>
  );
};
