import { beforeEach, expect, test, vi } from "vitest";
import { getBillingOffer } from "./get-billing-offer";

const api = vi.hoisted(() => ({
  getProPlan: vi.fn(),
  getSubscription: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("~/trpc/server", () => ({ api: { subscription: api } }));

const subscription = {
  cancelAt: null,
  cancelAtPeriodEnd: false,
  periodEnd: new Date("2099-01-01T00:00:00.000Z"),
  plan: {
    displayName: "Pro",
    price: { recurring: { interval: "month" }, unitAmount: 499 },
  },
  status: "active",
};

beforeEach(() => {
  api.getProPlan.mockResolvedValue({ name: "pro" });
  api.getSubscription.mockResolvedValue(subscription);
});

test("an account without a plan is offered the upgrade", async () => {
  api.getSubscription.mockResolvedValue(null);
  expect(await getBillingOffer()).toEqual({
    label: "Upgrade",
    upgradeTo: "pro",
  });
});

test("a subscriber sees nothing, unless a payment needs them", async () => {
  expect(await getBillingOffer()).toBeUndefined();
  api.getSubscription.mockResolvedValue({
    ...subscription,
    status: "past_due",
  });
  expect(await getBillingOffer()).toEqual({ label: "Billing" });
});

test("a page still opens when the offer can't be read", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  api.getSubscription.mockRejectedValue(new Error("Busy"));
  expect(await getBillingOffer()).toBeUndefined();
  expect(log).toHaveBeenCalledOnce();
  log.mockRestore();
});
