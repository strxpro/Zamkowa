import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { safeEqual } from "@/lib/pos";
import { Screen } from "./screen";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ekran obsługi · Zamkowa", robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#1b191c" };

/**
 * The staff screen: a tablet on the wall or a phone in the apron. Works without any till.
 * The token in the URL (panel → Integracje → "Ekran dla obsługi") is the only key: wrong one → 404.
 */
export default async function ScreenPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const expected = (await db.settings()).integrations.screenToken;
  if (!expected || !token || !safeEqual(token, expected)) notFound();
  return <Screen token={token} />;
}
