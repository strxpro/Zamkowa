"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Anonymous page-view counter for the panel's "wejścia na stronę". Mount it once in the site
 * layout; it reports the first view and every client-side navigation to POST /api/track-view.
 * No cookies, nothing stored in the browser — the server keeps only path, language, device type,
 * country and a visitor hash that changes every day.
 */
export function AnalyticsBeacon({ locale }: { locale?: string }) {
  const pathname = usePathname();
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname || pathname === last.current) return;
    // where the guest came from matters only for the first page of the visit
    const referrer = last.current === null ? document.referrer : "";
    last.current = pathname;

    const first = pathname.split("/")[1] ?? "";
    const body = JSON.stringify({
      path: pathname,
      locale: locale || (/^(pl|en|it)$/.test(first) ? first : document.documentElement.lang.slice(0, 2) || "pl"),
      referrer,
    });
    try {
      // sendBeacon survives the tab being closed right after the page opened
      if (navigator.sendBeacon?.("/api/track-view", new Blob([body], { type: "application/json" }))) return;
    } catch {}
    fetch("/api/track-view", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  }, [pathname, locale]);

  return null;
}
