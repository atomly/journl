import type Stripe from "stripe";
import {
  handlePlanDeleteEvent,
  handlePlanUpsertEvent,
} from "./stripe/plan-handler";
import {
  handlePriceDeleteEvent,
  handlePriceUpsertEvent,
} from "./stripe/price-handler";
import { syncCustomerSubscriptions } from "./stripe/subscription-sync";

export async function handleStripeWebhookEvent(event: Stripe.Event) {
  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
      case "customer.subscription.paused":
      case "customer.subscription.resumed":
      case "invoice.paid":
      case "invoice.payment_failed":
      case "invoice.payment_action_required":
      case "invoice.marked_uncollectible": {
        const { customer } = event.data.object;
        if (customer)
          await syncCustomerSubscriptions(
            typeof customer === "string" ? customer : customer.id,
          );
        break;
      }

      case "product.created":
      case "product.updated":
        await handlePlanUpsertEvent(event);
        break;

      case "product.deleted":
        await handlePlanDeleteEvent(event);
        break;

      case "price.created":
      case "price.updated":
        await handlePriceUpsertEvent(event);
        break;

      case "price.deleted":
        await handlePriceDeleteEvent(event);
        break;
    }
  } catch (error) {
    console.error(`Error processing webhook ${event.type}:`, error);
    throw error;
  }
}
