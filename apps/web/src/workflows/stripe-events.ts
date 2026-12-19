import { handleStripeWebhookEvent } from "@acme/auth";
import type Stripe from "stripe";
import { FatalError } from "workflow";
import { start } from "workflow/api";
import { z } from "zod/v4";

const zStripeEvent = z
  .object({
    created: z.number().int(),
    id: z.string().min(1),
    type: z.string().min(1),
  })
  .loose();

export async function enqueueStripeEvent(event: Stripe.Event) {
  zStripeEvent.parse(event);

  await start(processStripeEvent, [event]);
}

export async function processStripeEvent(event: Stripe.Event): Promise<void> {
  "use workflow";

  await validateStripeEvent(event);
  await processStripeEventStep(event);
}

async function validateStripeEvent(event: Stripe.Event): Promise<void> {
  "use step";

  try {
    zStripeEvent.parse(event);
  } catch (error) {
    throw new FatalError(
      error instanceof Error
        ? error.message
        : "Invalid Stripe workflow event payload",
    );
  }
}

async function processStripeEventStep(event: Stripe.Event): Promise<void> {
  "use step";

  await handleStripeWebhookEvent(event);
}
processStripeEventStep.maxRetries = 5;
