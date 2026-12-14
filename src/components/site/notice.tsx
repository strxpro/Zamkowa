"use client";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { useI18n } from "@/components/i18n";
import { Icon } from "@/components/ui/icon";

/**
 * The owner's message of the moment ("kuchnia dziś do 20:00", "czekamy ok. 60 min"), set in the
 * panel or dictated to the Telegram assistant. A guest who closes it does not see the same text
 * again in this visit.
 */
export function Notice({ text, tone }: { text: string; tone: "info" | "warn" }) {
  const { d } = useI18n();
  const [show, setShow] = useState(false);
  const key = `zk_notice:${text}`;
  useEffect(() => {
    setShow(sessionStorage.getItem(key) !== "1");
  }, [key]);
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          role="status"
          data-theme={tone === "warn" ? "saffron" : "plum"}
          className="fixed inset-x-3 bottom-[calc(var(--dock-h)+env(safe-area-inset-bottom,0px)+1rem)] z-30 flex items-start gap-3 rounded-[var(--r-lg)] bg-bg p-4 pr-3 text-fg shadow-[0_18px_50px_-14px_rgb(0_0_0/0.5)] md:inset-x-auto md:right-6 md:w-[26rem]"
          initial={{ y: 40, opacity: 0, scale: 0.96 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 30, opacity: 0, scale: 0.96 }}
          transition={{ type: "spring", stiffness: 320, damping: 28, delay: 0.6 }}
        >
          <Icon name={tone === "warn" ? "alert" : "bell"} size={22} className="mt-0.5 shrink-0" />
          <p className="flex-1 text-[0.98rem] font-medium leading-snug">{text}</p>
          <button
            type="button"
            aria-label={d.common.cta.close}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-fg/10"
            onClick={() => {
              sessionStorage.setItem(key, "1");
              setShow(false);
            }}
          >
            <Icon name="x" size={18} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
