import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getSession } from "~/auth/server";

type PageGuardOptions = {
  redirectTo?: string;
};

type PageComponent<Props> = (props: Props) => Promise<ReactNode> | ReactNode;

export function withAuth<Props>(
  component: PageComponent<Props>,
  options?: PageGuardOptions,
) {
  return async (props: Props) => {
    const session = await getSession();

    if (!session?.user) {
      const path = (await headers()).get("x-journl-return-to");
      const signIn = path?.startsWith("/w/")
        ? `/auth/sign-in?redirectTo=${encodeURIComponent(path)}`
        : "/auth/sign-in";
      redirect(options?.redirectTo ?? signIn);
    }

    return await component(props);
  };
}

export function withoutAuth<Props>(
  component: PageComponent<Props>,
  options?: PageGuardOptions,
) {
  return async (props: Props) => {
    const session = await getSession();

    if (session?.user) {
      redirect(options?.redirectTo ?? "/journal");
    }

    return await component(props);
  };
}
