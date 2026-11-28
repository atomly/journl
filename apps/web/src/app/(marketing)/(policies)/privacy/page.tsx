import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy Policy | Journl" };

export default function PrivacyPolicyPage() {
  return (
    <>
      <h1>Privacy Policy</h1>
      <p>
        This policy explains how Journl handles information when you sign in,
        use your notebook, or subscribe.
      </p>
      <section>
        <h2>Account and sign-in</h2>
        <p>
          We use your account name, email address, profile image, and session
          information to identify your account and keep you signed in. If you
          sign in with Google or GitHub, we receive account identifiers and
          basic profile information from that provider to create or link your
          Journl account and authenticate you on future visits.
        </p>
      </section>
      <section>
        <h2>Notebook and assistant</h2>
        <p>
          Journl stores the pages, entries, and references you save so you can
          open them again. Journl sends text from notes and search queries to
          OpenAI to create embeddings for search. When you use the assistant,
          Journl sends your prompt, relevant conversation history, and relevant
          notebook excerpts to OpenAI to generate a response.
        </p>
      </section>
      <section>
        <h2>Payments</h2>
        <p>
          Stripe processes subscription payments and manages billing details.
          Journl receives customer and subscription identifiers and billing
          status so it can manage plan access.
        </p>
      </section>
      <section>
        <h2>Cookies and local storage</h2>
        <p>
          Journl uses cookies for sign-in sessions and workspace preferences. It
          uses browser storage for preferences such as your color theme.
        </p>
      </section>
      <section>
        <h2>Retention</h2>
        <p>
          Journl does not use one fixed retention period for account data. How
          long records are kept depends on what they are needed for, such as
          providing the service, keeping billing records, or meeting legal
          obligations.
        </p>
      </section>
      <section>
        <h2>Deleting content and requesting account changes</h2>
        <p>
          You can delete pages and entries in Journl. Deleting a notebook item
          and canceling a subscription are separate actions from deleting your
          account. Use the email below to request access to, correction of, or
          deletion of your account data.
        </p>
      </section>
    </>
  );
}
