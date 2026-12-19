import { findCustomersToSync, syncCustomerSubscriptions } from "@acme/auth";

/**
 * Check every open subscription with Stripe once a day. Stripe stops sending a
 * webhook after three days, and a missed one would otherwise never be noticed.
 */
export async function runSubscriptionSync() {
  "use workflow";

  const customerIds = await findCustomers();
  let failed = 0;
  for (const customerId of customerIds) {
    // One customer must not stop the others. Tomorrow's run tries again.
    try {
      await syncCustomer(customerId);
    } catch {
      failed++;
    }
  }
  return { checked: customerIds.length, failed };
}

async function findCustomers() {
  "use step";
  return await findCustomersToSync();
}

async function syncCustomer(customerId: string) {
  "use step";
  await syncCustomerSubscriptions(customerId);
}
