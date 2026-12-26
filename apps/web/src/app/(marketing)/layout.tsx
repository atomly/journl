import { ThemeProvider } from "next-themes";
import { ErrorToaster } from "~/components/auth/error-toaster";
import { TRPCReactProvider } from "~/trpc/react";
import "./styles.css";

function MarketingLayout({ children }: LayoutProps<"/">) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <TRPCReactProvider>
        {children}
        <ErrorToaster />
      </TRPCReactProvider>
    </ThemeProvider>
  );
}

export default MarketingLayout;
