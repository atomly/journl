"use client";

import { getSafeRedirectTo } from "@better-auth-ui/core";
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
import { useSignOut } from "~/components/editor/editor-writes";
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
  const signOut = useSignOut();
  const router = useRouter();
  return (
    <NextLink
      {...props}
      onNavigate={(event) => {
        if (props.href !== SIGN_OUT_PATH) return;
        event.preventDefault();
        void signOut(SIGN_OUT_PATH, {
          open: () => router.push(SIGN_OUT_PATH),
        });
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
  const signOut = useSignOut();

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
            // The destination can come from the address, so keep it on this site.
            const path = getSafeRedirectTo(to, window.location.origin);
            const open = () =>
              replace ? router.replace(path) : router.push(path);
            if (path === SIGN_OUT_PATH) void signOut(path, { open });
            // Load sign-in in full, to drop the private caches.
            else if (path.startsWith("/auth/sign-"))
              replace
                ? window.location.replace(path)
                : window.location.assign(path);
            else open();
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
