import { withoutAuth } from "~/app/_guards/page-guards";
import { AuthPageShell } from "~/components/auth/auth-page-shell";
import { AuthView } from "~/components/auth/auth-view";
import { parseInviteCodeString } from "~/components/auth/invite-code";
import { SIGNED_IN_PATH } from "~/components/auth/sign-in-window";
import { requireSignUpInvite } from "~/lib/auth/require-sign-up-invite";

async function AuthPage({
  params,
  searchParams,
}: {
  params: Promise<{ pathname: string }>;
  searchParams: Promise<{
    invite?: string | string[];
    redirectTo?: string | string[];
  }>;
}) {
  const { pathname } = await params;
  const { invite } = await searchParams;
  const inviteCode = await requireSignUpInvite(
    pathname,
    parseInviteCodeString(invite),
  );

  return (
    <AuthPageShell>
      <AuthView pathname={pathname} inviteCode={inviteCode} />
    </AuthPageShell>
  );
}

const SignedOutAuthPage = withoutAuth(AuthPage, {
  redirectTo: "/account/settings",
});

export default async function AuthRoute(props: Parameters<typeof AuthPage>[0]) {
  // The shipped UserButton reaches this view while the user is still signed in.
  if ((await props.params).pathname === "sign-out")
    return (
      <main className="grid min-h-svh place-items-center">
        <AuthView pathname="sign-out" />
      </main>
    );
  // The sign-in window also replaces a session of the wrong account.
  if ((await props.searchParams).redirectTo === SIGNED_IN_PATH)
    return <AuthPage {...props} />;
  return <SignedOutAuthPage {...props} />;
}
