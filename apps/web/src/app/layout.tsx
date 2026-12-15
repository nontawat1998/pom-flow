import { Notifications } from "@/components/ui/notifications";
import { ConfirmationProvider } from "@/components/ui/confirmation-provider";
import type { Metadata } from "next";
import "@fontsource/noto-sans/400.css";
import "@fontsource/noto-sans/500.css";
import "@fontsource/noto-sans/600.css";
import "@fontsource/noto-sans-thai/400.css";
import "@fontsource/noto-sans-thai/500.css";
import "@fontsource/noto-sans-thai/600.css";
import "@fontsource/noto-sans-sc/400.css";
import "@fontsource/noto-sans-sc/500.css";
import "./globals.css";
export const metadata: Metadata = {
  title: "POM Flow",
  description: "Smart Documents. Seamless Workflow.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="th">
      <body>
        <ConfirmationProvider>{children}</ConfirmationProvider>
        <Notifications />
      </body>
    </html>
  );
}
