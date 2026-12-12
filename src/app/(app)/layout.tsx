import type { Metadata, Viewport } from "next";
import "../globals.css";
import { ToastProvider } from "@/components/ui/toast";
import { fraunces, instrument } from "@/lib/fonts";
import { SITE_URL } from "@/lib/site";

/** Root layout of the app-like pages: /track, /driver, /t (tips), /r (booking link), /screen. */
export const metadata: Metadata = { metadataBase: new URL(SITE_URL), title: "Zamkowa", robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#f6efe2" };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pl" className={`${fraunces.variable} ${instrument.variable}`}>
      <body data-theme="paper" className="min-h-dvh">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
