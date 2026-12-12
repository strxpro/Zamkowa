"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Segmented } from "@/components/ui/controls";

export type MailTab = "in" | "out" | "test";

/** Odebrane / Wysłane / Test — the tab lives in the URL, so a refresh or the back button keeps it. */
export function MailTabs({ tab, waiting, sent }: { tab: MailTab; waiting: number; sent: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Segmented<MailTab>
      value={tab}
      onChange={(v) => start(() => router.replace(v === "in" ? "/admin/mail" : `/admin/mail?tab=${v}`, { scroll: false }))}
      className={`w-full sm:w-auto [&>button]:flex-1 [&>button]:px-3 sm:[&>button]:px-5 ${pending ? "opacity-70" : ""}`}
      options={[
        {
          value: "in",
          label: (
            <>
              Odebrane
              {waiting > 0 && <span className="tnum grid h-5 min-w-5 place-items-center rounded-full bg-fg/15 px-1.5 text-xs font-bold">{waiting}</span>}
            </>
          ),
        },
        {
          value: "out",
          label: (
            <>
              Wysłane
              {sent > 0 && <span className="tnum text-xs font-bold opacity-70">{sent}</span>}
            </>
          ),
        },
        { value: "test", label: "Test" },
      ]}
    />
  );
}
