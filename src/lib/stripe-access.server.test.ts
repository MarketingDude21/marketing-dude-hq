import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  customers: vi.fn(), subscriptions: vi.fn(), update: vi.fn(), eq: vi.fn(), neq: vi.fn(), select: vi.fn(), maybeSingle: vi.fn(), authUser: vi.fn(),
}));
vi.mock("stripe", () => {
  class FakeStripe {
    static createFetchHttpClient() { return {}; }
    customers = { list: mocks.customers };
    subscriptions = { list: mocks.subscriptions };
  }
  return { default: FakeStripe };
});
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: () => ({ update: mocks.update, select: mocks.select }), auth: { admin: { getUserById: mocks.authUser } } } }));
import { verifyStripeAccess, loadVerifiedAccountAccess } from "./stripe-access.server";

async function* values<T>(items: T[]) { yield* items; }
const row = { id: "test-agent", email: "client@example.com", subscription_status: "trial", subscription_plan: "challenge", challenge_started_at: "2020-01-01T00:00:00Z", stripe_access_managed: true };
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("STRIPE_SECRET_KEY", "test-fixture-not-a-real-key");
  const chain = { eq: mocks.eq, neq: mocks.neq, maybeSingle: mocks.maybeSingle, then: (resolve: (value: { error: null }) => unknown) => Promise.resolve({ error: null }).then(resolve) };
  mocks.update.mockReturnValue(chain); mocks.eq.mockReturnValue(chain); mocks.neq.mockReturnValue(chain);
  mocks.select.mockReturnValue(chain);
  mocks.maybeSingle.mockResolvedValue({ data: { ...row, email: "editable-profile@example.com" }, error: null });
  mocks.authUser.mockResolvedValue({ data: { user: { email: row.email, email_confirmed_at: "2026-01-01" } }, error: null });
  mocks.customers.mockImplementation(() => values([{ id: "test-customer", email: row.email }]));
  mocks.subscriptions.mockImplementation(() => values([{ status: "active" }]));
});
describe("live Stripe verification", () => {
  it("matches the confirmed sign-in email, never the editable profile email", async () => {
    expect((await loadVerifiedAccountAccess(row.id))?.locked).toBe(false);
    expect(mocks.customers).toHaveBeenCalledWith({ email: row.email, limit: 100 });
  });
  it("refuses unconfirmed sign-in email without checking Stripe", async () => {
    mocks.authUser.mockResolvedValue({ data: { user: { email: row.email, email_confirmed_at: null } }, error: null });
    await expect(loadVerifiedAccountAccess(row.id)).rejects.toThrow("Confirm your sign-in email");
    expect(mocks.customers).not.toHaveBeenCalled();
  });
  it("reads the protected account email and verifies active access", async () => {
    expect((await verifyStripeAccess(row)).locked).toBe(false);
    expect(mocks.customers).toHaveBeenCalledWith({ email: "client@example.com", limit: 100 });
    expect(mocks.subscriptions).toHaveBeenCalledWith({ customer: "test-customer", status: "all", limit: 100 });
  });
  it("refuses a failed payment and unlocks on a subsequent active check", async () => {
    mocks.subscriptions.mockReturnValueOnce(values([{ status: "past_due" }]));
    expect((await verifyStripeAccess(row)).locked).toBe(true);
    expect((await verifyStripeAccess(row)).locked).toBe(false);
  });
  it("checks other same-email customers if the first is canceled", async () => {
    mocks.customers.mockReturnValue(values([{ id: "old", email: row.email }, { id: "new", email: row.email }]));
    mocks.subscriptions.mockReturnValueOnce(values([{ status: "canceled" }])).mockReturnValueOnce(values([{ status: "active" }]));
    expect((await verifyStripeAccess(row)).locked).toBe(false);
  });
  it("never accepts a different email returned by Stripe", async () => {
    mocks.customers.mockReturnValue(values([{ id: "wrong", email: "someone-else@example.com" }]));
    expect((await verifyStripeAccess(row)).locked).toBe(true);
    expect(mocks.subscriptions).not.toHaveBeenCalled();
  });
  it("fails closed on Stripe outage without writing a permanent lock", async () => {
    mocks.customers.mockImplementation(() => { throw new Error("Service unavailable"); });
    await expect(verifyStripeAccess(row)).rejects.toThrow("Couldn't verify your Stripe subscription");
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it.each(["sweet_assist", "complimentary"])("does not call Stripe for %s accounts", async (plan) => {
    expect((await verifyStripeAccess({ ...row, subscription_plan: plan, subscription_status: "active" })).locked).toBe(false);
    expect(mocks.customers).not.toHaveBeenCalled();
  });
  it("never calls Stripe for existing exempt accounts", async () => {
    await verifyStripeAccess({ ...row, stripe_access_managed: false });
    expect(mocks.customers).not.toHaveBeenCalled();
  });
});