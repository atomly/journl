"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import NextLink from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  useContext,
  useState,
} from "react";
import { authClient } from "~/auth/client";
import { AuthProvider } from "~/components/auth/auth-provider";
import { useUnsavedWrites } from "~/components/editor/editor-writes";
import { themePlugin } from "~/lib/auth/theme-plugin";
import { createQueryClient } from "~/trpc/query-client";

type AuthProviderProps = {
  children: ReactNode;
  passwordSignIn?: boolean;
};

let browserQueryClient: ReturnType<typeof createQueryClient> | undefined;

function getQueryClient() {
  if (typeof window === "undefined") {
    return createQueryClient();
  }

  browserQueryClient ??= createQueryClient();
  return browserQueryClient;
}

const PasswordSignInContext = createContext(false);

const SIGN_OUT_PATH = "/auth/sign-out";

/** The theme setter comes from a hook, so one plugin serves every render. */
const plugins = [themePlugin()];

function AuthLink(props: ComponentProps<typeof NextLink>) {
  const hasUnsavedWrites = useUnsavedWrites();
  return (
    <NextLink
      {...props}
      onNavigate={(event) => {
        if (props.href !== SIGN_OUT_PATH || !hasUnsavedWrites()) return;
        // Signing out would drop these edits. Loading the page makes the
        // browser ask first.
        event.preventDefault();
        window.location.assign(SIGN_OUT_PATH);
      }}
    />
  );
}

export function BetterAuthProvider({
  children,
  passwordSignIn,
}: AuthProviderProps) {
  const inheritedPasswordSignIn = useContext(PasswordSignInContext);
  const allowPasswordSignIn = passwordSignIn ?? inheritedPasswordSignIn;
  const pathname = usePathname();
  const router = useRouter();
  const [queryClient] = useState(getQueryClient);
  const hasUnsavedWrites = useUnsavedWrites();

  // Avatars are embedded in user.image; replacements leave no stored file.
  return (
    <QueryClientProvider client={queryClient}>
      <PasswordSignInContext value={allowPasswordSignIn}>
        <AuthProvider
          authClient={authClient}
          plugins={plugins}
          avatar={{ enabled: true, extension: "webp", size: 256 }}
          basePaths={{ auth: "/auth", settings: "/account" }}
          emailAndPassword={{
            enabled: allowPasswordSignIn && pathname === "/auth/sign-in",
            forgotPassword: false,
          }}
          localization={{
            auth: {
              continueWith: "Continue with {{provider}}",
              signIn: "Sign in",
              signUp: "Sign up",
            },
          }}
          navigate={({ to, replace }) => {
            if (to === SIGN_OUT_PATH && hasUnsavedWrites()) {
              // The browser asks before it drops them, as in `AuthLink`.
              window.location.assign(to);
              return;
            }
            replace ? router.replace(to) : router.push(to);
          }}
          redirectTo="/journal"
          socialProviders={["google", "github"]}
          socialSignInMode="redirect"
          viewPaths={{ settings: { account: "settings" } }}
          Link={AuthLink}
          queryClient={queryClient}
        >
          {children}
        </AuthProvider>
      </PasswordSignInContext>
    </QueryClientProvider>
  );
}
