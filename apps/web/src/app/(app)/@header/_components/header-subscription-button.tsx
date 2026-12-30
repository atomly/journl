import { cn } from "@acme/ui/utils";
import { BillingButton } from "../../_components/billing-button";
import { getBillingOffer } from "./get-billing-offer";

/**
 * Offer the one billing action that matters now. Most subscribers see nothing.
 * A phone has room for a payment that needs someone, but not for an offer. The
 * account menu has the plans there.
 */
export async function HeaderSubscriptionButton() {
  const offer = await getBillingOffer();
  return (
    offer && (
      <BillingButton
        data-slot="header-subscription-button"
        className={cn(
          "rounded-md border",
          offer.upgradeTo && "max-[700px]:hidden",
        )}
        size="sm"
        upgradeTo={offer.upgradeTo}
        variant="background"
      >
        {offer.label}
      </BillingButton>
    )
  );
}
