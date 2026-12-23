import { withoutAuth } from "~/app/_guards/page-guards";
import { getSession } from "~/auth/server";
import { AuthPageShell } from "~/components/auth/auth-page-shell";
import { AuthView } from "~/components/auth/auth-view";
import { parseInviteCodeString } from "~/components/auth/invite-code";
import { ForgetLocalEdits } from "~/components/editor/local-edits/forget-local-edits";
import { requireSignUpInvite } from "~/lib/auth/require-sign-up-invite";

async function AuthPage({
  params,
  searchParams,
}: {
  params: Promise<{ pathname: string }>;
  searchParams: Promise<{ invite?: string | string[] }>;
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
  if ((await props.params).pathname === "sign-out") {
    const session = await getSession();
    return (
      <main className="grid min-h-svh place-items-center">
        {session && <ForgetLocalEdits user={session.user.id} />}
        <AuthView pathname="sign-out" />
      </main>
    );
  }
  return <SignedOutAuthPage {...props} />;
}
