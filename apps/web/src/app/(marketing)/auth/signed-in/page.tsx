import { withAuth } from "~/app/_guards/page-guards";
import { CloseSignInWindow } from "~/components/auth/close-sign-in-window";

/** The end of signing in from a separate window. It normally closes itself. */
function SignedInPage() {
  return (
    <main className="grid min-h-svh place-content-center gap-2 p-6 text-center">
      <CloseSignInWindow />
      <h1 className="font-semibold text-xl">You’re signed in</h1>
      <p className="text-muted-foreground">
        Close this window and go back to your notes.
      </p>
    </main>
  );
}

export default withAuth(SignedInPage);
