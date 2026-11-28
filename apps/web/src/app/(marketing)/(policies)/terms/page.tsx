import type { Metadata } from "next";

export const metadata: Metadata = { title: "Terms of Service | Journl" };

export default function TermsOfServicePage() {
  return (
    <>
      <h1>Terms of Service</h1>
      <p>
        Journl provides a workspace for writing, organizing, and finding your
        notes. Access is currently by invitation.
      </p>
      <section>
        <h2>Your account and content</h2>
        <p>
          Keep your sign-in credentials secure. You retain ownership of the
          content you add. You give Journl permission to store and process it to
          provide the features you use. Only upload or share content you have
          the right to use.
        </p>
      </section>
      <section>
        <h2>Acceptable use</h2>
        <p>
          Use Journl lawfully. Do not access someone else’s account or content
          without permission, distribute malicious software, or disrupt the
          service.
        </p>
      </section>
      <section>
        <h2>Subscriptions and cancellation</h2>
        <p>
          Checkout shows the price and billing interval before purchase. Paid
          subscriptions renew at the interval shown at checkout until canceled.
          Open Plan Summary and select Manage Subscription to update payment
          details or cancel through Stripe. If cancellation is scheduled for the
          end of the billing period, paid access continues until the date shown
          in Plan Summary.
        </p>
      </section>
      <section>
        <h2>Refunds</h2>
        <p>
          If you have a billing dispute or want to request a refund, contact
          Journl at the email below. Any applicable statutory refund rights
          continue to apply.
        </p>
      </section>
      <section>
        <h2>Assistant responses</h2>
        <p>
          Assistant responses can be incomplete or incorrect. Review them before
          relying on them or applying suggested edits to your notebook.
        </p>
      </section>
    </>
  );
}
