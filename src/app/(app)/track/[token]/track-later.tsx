"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/components/i18n";
import { Dots } from "@/components/ui/controls";
import { LostLink } from "../../lost-link";
import { Tracker, type View } from "./tracker";

/** waits between the tries: the first at once, then a little longer each time */
const TRIES = [0, 700, 1600, 3200];

/**
 * The tracking page when the server that rendered it does not know the order (a deployment without
 * a shared database keeps each server function's data apart): the order is asked for the way the
 * tracker polls it, and only when that also fails does the guest see the broken-link screen.
 */
export function TrackLater({ token, phone }: { token: string; phone: string }) {
  const { d, locale } = useI18n();
  const [found, setFound] = useState<View | "lost" | null>(null);

  useEffect(() => {
    let off = false;
    (async () => {
      for (const wait of TRIES) {
        if (wait) await new Promise((r) => setTimeout(r, wait));
        if (off) return;
        try {
          const res = await fetch(`/api/track/${encodeURIComponent(token)}`, { cache: "no-store" });
          if (res.ok) {
            const view = (await res.json()) as View;
            if (!off) setFound(view);
            return;
          }
        } catch {
          // offline for a moment: the next try
        }
      }
      if (!off) setFound("lost");
    })();
    return () => {
      off = true;
    };
  }, [token]);

  if (found === "lost") return <LostLink d={d} locale={locale} phone={phone} />;
  if (found) return <Tracker token={token} initial={found} />;
  return (
    <main data-theme="cream" className="grid h-svh place-items-center bg-bg text-fg" aria-busy="true">
      <Dots />
    </main>
  );
}
