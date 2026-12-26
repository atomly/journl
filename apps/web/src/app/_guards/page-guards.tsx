import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getSession } from "~/auth/server";
import { RedirectToSignIn } from "./redirect-to-sign-in";

type PageComponent<Props> = (props: Props) => Promise<ReactNode> | ReactNode;

/** Only signed-in people see the page. Signing in returns to it. */
export function withAuth<Props>(component: PageComponent<Props>) {
  return async (props: Props) => {
    const session = await getSession();
    if (!session?.user) return <RedirectToSignIn />;
    return await component(props);
  };
}

/** Signed-in people go to their notes, or to `redirectTo`. */
export function withoutAuth<Props>(
  component: PageComponent<Props>,
  { redirectTo = "/w" }: { redirectTo?: string } = {},
) {
  return async (props: Props) => {
    const session = await getSession();
    if (session?.user) redirect(redirectTo);
    return await component(props);
  };
}
