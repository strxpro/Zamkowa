import type { Metadata, Viewport } from "next";
import "../globals.css";
import { ToastProvider } from "@/components/ui/toast";
import { fraunces, instrument } from "@/lib/fonts";
import { SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Panel · Zamkowa", template: "%s · Zamkowa" },
  robots: { index: false, follow: false },
  manifest: "/admin.webmanifest",
  appleWebApp: { capable: true, title: "Zamkowa", statusBarStyle: "default" },
  icons: { apple: "/media/brand/app-180.png" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, viewportFit: "cover", themeColor: "#f6efe2" };

export default function AdminRoot({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pl" className={`${fraunces.variable} ${instrument.variable}`}>
      <body data-theme="paper" className="min-h-dvh">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
