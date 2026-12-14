"use client";
/**
 * "Dostarczone — daj znać, jak smakowało": a card that comes down from under the lintel when the
 * order remembered in this browser (active-order.tsx) arrives while the guest is on another page of
 * the site. It leads to the tracking page, where the tip for the driver and the stars are; tapping it
 * or closing it means it was seen. Not a toast in a corner: it hangs where the eye already is.
 * Mounted once in the site layout.
 */
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import Link from "next/link";
import { useI18n } from "@/components/i18n";
import { markSeen, trackHref, useActiveOrder } from "@/components/order/active-order";
import { Icon } from "@/components/ui/icon";
import { Mark } from "@/components/ui/mark";

export function DeliveredNotice() {
  const order = useActiveOrder();
  const { d, locale } = useI18n();
  const L = d.track.landed;
  const fresh = order?.kind === "rate" && order.fresh ? order : null;
  const pickup = fresh?.type === "pickup";

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {fresh && (
          <motion.aside
            key={fresh.code}
            data-theme="paper"
            className="landed"
            role="status"
            initial={{ y: "-140%", opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "-140%", opacity: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 24, mass: 0.9 }}
          >
            <Mark mood="happy" className="landed-mark" />
            <Link href={trackHref(fresh.token, locale)} onClick={() => markSeen(fresh.code)} className="landed-body">
              <span className="landed-title">{pickup ? L.pickedUp : L.delivered}</span>
              <span className="landed-text">
                {pickup ? L.textPickup : L.text} <Icon name="arrow" size={16} className="landed-go" />
              </span>
            </Link>
            <button type="button" className="landed-close" aria-label={L.close} onClick={() => markSeen(fresh.code)}>
              <Icon name="x" size={19} />
            </button>
          </motion.aside>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
