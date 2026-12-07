import { env } from "cloudflare:workers";
import type { Metadata, Viewport } from "next";
import { EnvBadge } from "../components/EnvBadge.tsx";
import { Toaster } from "../components/Toaster.tsx";
import "./globals.css";

export const metadata: Metadata = {
  title: "motteku",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f5f5f4",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja">
      <body>
        {env.APP_ENV !== "production" && <EnvBadge name={env.APP_ENV} />}
        <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-8 px-4 pb-24 pt-8">{children}</main>
        <Toaster />
      </body>
    </html>
  );
}
