"use client";
/**
 * One screen for a payment that has not gone through (yet): the mark, the words, the next step.
 * The bank still confirming ("pending") is asked about every few seconds and turns into the
 * tracking page the moment the money is there; a payment the guest stepped back from can be
 * tried again or switched to the door; one that is too late leads back to the menu.
 */
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { fill } from "@/components/order/text";
import { Logo } from "@/components/site/logo";
import { Dots } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { Mark } from "@/components/ui/mark";
import { lineEm } from "@/lib/fit";
import { useToast } from "@/components/ui/toast";
import type { PaymentMethod } from "@/lib/types";
import { telHref } from "@/lib/util";

export type PayView = "pending" | "slow" | "cancelled" | "waiting" | "failed" | "expired";
type State = "paid" | "unpaid" | "expired" | "offline";

const MOOD = { pending: "dizzy", slow: "sleep", cancelled: "idle", waiting: "idle", failed: "oops", expired: "sleep" } as const;
/** how long "pending" asks quickly before it says the bank is slow */
const QUICK_MS = 60_000;

export function PayScreen({
  token,
  code,
  total,
  type,
  initial,
  atDoor,
  phone,
  keep,
}: {
  token: string;
  code: string;
  total: number;
  type: "delivery" | "pickup";
  initial: PayView;
  /** the ways to pay at the door the restaurant takes today */
  atDoor: Exclude<PaymentMethod, "online">[];
  phone: string;
  /** "lang=en" when the link carried a language: kept on the way to tracking */
  keep: string;
}) {
  const { d, money, href } = useI18n();
  const P = d.order.payPage;
  const router = useRouter();
  const toast = useToast();
  const [view, setView] = useState<PayView>(initial);
  const [busy, setBusy] = useState<"pay" | "cash" | "card_on_delivery" | "check" | null>(null);
  const amount = money(total);
  const track = useCallback((paid: boolean) => router.replace(`/track/${token}${paid ? "?paid=1" : ""}${keep ? `${paid ? "&" : "?"}${keep}` : ""}`), [router, token, keep]);

  /* ── where the payment stands, asked again while the page is open ── */
  const ask = useCallback(async (): Promise<State | null> => {
    try {
      const res = await fetch(`/api/orders/pay?token=${encodeURIComponent(token)}`, { cache: "no-store" });
      if (!res.ok) return null;
      return ((await res.json()) as { state?: State }).state ?? null;
    } catch {
      return null;
    }
  }, [token]);
  const settle = useCallback(
    (state: State | null) => {
      if (state === "paid") track(true);
      else if (state === "offline") track(false);
      else if (state === "expired") setView("expired");
      return state;
    },
    [track],
  );
  const started = useRef(0);
  useEffect(() => {
    if (view === "expired") return;
    if (!started.current) started.current = Date.now();
    let timer = 0;
    let alive = true;
    const loop = async () => {
      if (document.visibilityState === "visible") {
        const state = settle(await ask());
        if (!alive || state === "paid" || state === "offline" || state === "expired") return;
        if (view === "pending" && Date.now() - started.current > QUICK_MS) setView("slow");
      }
      if (alive) timer = window.setTimeout(loop, view === "pending" ? 2500 : 10_000);
    };
    timer = window.setTimeout(loop, view === "pending" ? 1500 : 10_000);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [view, ask, settle]);

  /* ── the guest's choices ── */
  const payAgain = async () => {
    if (busy) return;
    setBusy("pay");
    try {
      const res = await fetch("/api/orders/pay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      const json = (await res.json().catch(() => ({}))) as { url?: string; paid?: boolean; code?: string };
      if (json.url) {
        // the button stays busy until the bank's page takes over
        window.location.assign(json.url);
        return;
      }
      if (json.paid) return track(true);
      setView(json.code === "expired" ? "expired" : "failed");
    } catch {
      setView("failed");
    }
    setBusy(null);
  };
  const payAtDoor = async (method: Exclude<PaymentMethod, "online">) => {
    if (busy) return;
    setBusy(method);
    try {
      const res = await fetch("/api/orders/pay-at-door", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, method }) });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; paid?: boolean; code?: string };
      if (json.ok) {
        if (!json.paid) toast(P.switched, { icon: method === "cash" ? "cash" : "card" });
        return track(Boolean(json.paid));
      }
      if (json.code === "expired") setView("expired");
      else toast(d.order.errors[json.code === "bad_payment" ? "bad_payment" : "server"], { tone: "bad" });
    } catch {
      toast(d.order.errors.server, { tone: "bad" });
    }
    setBusy(null);
  };
  const checkNow = async () => {
    if (busy) return;
    setBusy("check");
    const state = settle(await ask());
    if (state === "unpaid") toast(P.slow.text, { tone: "info", icon: "clock" });
    setBusy(null);
  };

  const words = P[view];
  const doorWords = (m: Exclude<PaymentMethod, "online">) => (m === "cash" ? (type === "delivery" ? P.cashDelivery : P.cashPickup) : type === "delivery" ? P.cardDelivery : P.cardPickup);
  const call = (
    <a href={telHref(phone)} className="btn btn-lg btn-ghost btn-block">
      <Icon name="phone" size={20} /> {P.call}
    </a>
  );

  return (
    <MotionConfig reducedMotion="user">
      <main data-theme={view === "expired" ? "paper" : "cream"} className="flex min-h-svh flex-col bg-bg text-fg transition-colors duration-500">
        <header className="wrap-narrow flex items-center justify-between gap-4 pt-[calc(env(safe-area-inset-top,0px)+1.25rem)]">
          <Link href={href("/")} aria-label={d.common.nav.home} className="inline-block">
            <Logo className="h-11 w-auto" />
          </Link>
          <p className="eyebrow tnum text-right text-muted">{fill(P.code, { code })}</p>
        </header>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={view} className="wrap-narrow flex flex-1 flex-col pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] pt-6" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
            <div className="flex flex-1 flex-col justify-center py-6" role={view === "pending" ? "status" : undefined} aria-live="polite">
              <div className="w-16">
                <Mark mood={MOOD[view]} className="!mx-0" />
              </div>
              {/* the sum in question, as wide as the column: drawn in outline while nothing has been charged */}
              <p className={`display tnum mt-6 !leading-[0.9] ${view === "pending" || view === "slow" ? "text-accent" : "type-outline"}`} style={{ fontSize: `min(8rem, calc((100vw - 2 * var(--pad)) / ${(lineEm(amount) * 1.04).toFixed(3)}))` }}>
                <span className="sr-only">{P.amount}: </span>
                {amount}
              </p>
              <h1 className="display t-2 mt-5 text-balance">{words.title}</h1>
              <p className="lead mt-4 max-w-[34ch] text-muted">{words.text}</p>
              {view === "pending" && (
                <p className="mt-6 text-accent" aria-hidden>
                  <Dots />
                </p>
              )}
            </div>

            <div className="flex flex-col gap-3">
              {(view === "cancelled" || view === "waiting" || view === "failed") && (
                <>
                  <button type="button" onClick={payAgain} disabled={busy !== null} className="btn btn-lg btn-block">
                    {busy === "pay" ? <Dots /> : <><Icon name="card" size={20} /> {fill(P.retry, { amount })}</>}
                  </button>
                  {atDoor.map((m) => (
                    <button key={m} type="button" onClick={() => payAtDoor(m)} disabled={busy !== null} className="btn btn-lg btn-soft btn-block">
                      {busy === m ? <Dots /> : <><Icon name={m === "cash" ? "cash" : "card"} size={20} /> {doorWords(m)}</>}
                    </button>
                  ))}
                  {atDoor.length === 0 && call}
                </>
              )}
              {view === "slow" && (
                <>
                  <button type="button" onClick={checkNow} disabled={busy !== null} className="btn btn-lg btn-block">
                    {busy === "check" ? <Dots /> : <><Icon name="refresh" size={20} /> {P.check}</>}
                  </button>
                  {call}
                </>
              )}
              {view === "expired" && (
                <>
                  <Link href={href("/zamow")} className="btn btn-lg btn-block">
                    {P.again} <Icon name="arrow" size={20} />
                  </Link>
                  {call}
                </>
              )}
            </div>
          </motion.div>
        </AnimatePresence>
      </main>
    </MotionConfig>
  );
}
