"use client";
/**
 * Half-and-half: two pizzas on one base, put together in a sheet. Mounted once in the site layout
 * (<HalfBuilderProvider> around the page, <HalfBuilder /> next to <CartSheet />) and opened from
 * anywhere: const half = useHalfBuilder(); half.enabled && half.open({ a: "pizza-roma" }).
 *
 * Top to bottom: the rule in one sentence, the pizza of two halves (tap a half to say which one
 * you are filling) with the sizes beside it, the pizzas as a grid (a tap fills the half and moves
 * on to the empty one), and at the bottom the two halves by name, how many, and the add button
 * with the price. The pizzas come from GET /api/cart/halves, asked for when the sheet opens. What the
 * builder shows as the price is the rule of pricing.ts (the dearer half); the server sets it again.
 *
 * The phone's back button closes the sheet: opening it adds a step to the history.
 */
import { motion } from "motion/react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/components/i18n";
import { DishThumb } from "@/components/site/dish-art";
import { Stepper } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { Mark } from "@/components/ui/mark";
import { Sheet } from "@/components/ui/sheet";
import { fill } from "@/lib/fill";
import { AddButton } from "./add-button";
import { useCartActions } from "./cart-ui";
import "./half-builder.css";
import { halfItem, type HalfChoice, type HalfMenu } from "./half-menu";
import { HalfPizza, type HalfSide } from "./half-pizza";

/** what the builder starts with: a pizza for the left half, one for the right, a size (a variant id of `a`) */
export type HalfInit = { a?: string; b?: string; variantId?: string };
type Api = { /** half-and-half pizzas are sold */ enabled: boolean; open: (init?: HalfInit) => void };
type Inner = { shown: boolean; init: HalfInit; /** grows with every opening */ turn: number; close: () => void };

const ApiCtx = createContext<Api>({ enabled: false, open: () => {} });
const InnerCtx = createContext<Inner | null>(null);

export function HalfBuilderProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [state, setState] = useState<{ shown: boolean; init: HalfInit; turn: number }>({ shown: false, init: {}, turn: 0 });
  const open = useCallback((init: HalfInit = {}) => setState((s) => ({ shown: true, init, turn: s.turn + 1 })), []);
  const close = useCallback(() => setState((s) => (s.shown ? { ...s, shown: false } : s)), []);
  const api = useMemo<Api>(() => ({ enabled, open }), [enabled, open]);
  const inner = useMemo<Inner>(() => ({ ...state, close }), [state, close]);
  return (
    <ApiCtx.Provider value={api}>
      <InnerCtx.Provider value={inner}>{children}</InnerCtx.Provider>
    </ApiCtx.Provider>
  );
}

/** The way into the builder. Outside the site layout it answers `enabled: false`. */
export const useHalfBuilder = () => useContext(ApiCtx);

const other = (side: HalfSide): HalfSide => (side === "left" ? "right" : "left");

export function HalfBuilder() {
  const inner = useContext(InnerCtx);
  const { d, money, locale } = useI18n();
  const h = d.order.half;
  const { add } = useCartActions();
  const shown = inner?.shown ?? false;
  const turn = inner?.turn ?? 0;
  const init = inner?.init;
  const hide = inner?.close;

  const [menu, setMenu] = useState<HalfMenu | null>(null);
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(0);
  const [pick, setPick] = useState<{ left?: string; right?: string }>({});
  const [side, setSide] = useState<HalfSide>("left");
  const [size, setSize] = useState<string>("");
  const [qty, setQty] = useState(1);
  /** the size asked for when the sheet was opened: applied once the pizzas are known */
  const wanted = useRef<{ a?: string; variantId?: string } | null>(null);

  // every opening starts from what it was opened with
  useEffect(() => {
    if (!turn || !init) return;
    setPick({ left: init.a, right: init.b && init.b !== init.a ? init.b : undefined });
    setSide(init.a && !init.b ? "right" : "left");
    setQty(1);
    wanted.current = { a: init.a, variantId: init.variantId };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn]);

  // today's pizzas and prices, asked for with every opening; the last answer stays on screen meanwhile
  useEffect(() => {
    if (!turn) return;
    const ctrl = new AbortController();
    setFailed(false);
    fetch(`/api/cart/halves?locale=${locale}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? (r.json() as Promise<HalfMenu>) : Promise.reject(new Error(String(r.status)))))
      .then(setMenu)
      .catch(() => {
        if (!ctrl.signal.aborted) setFailed(true);
      });
    return () => ctrl.abort();
  }, [turn, locale, again]);

  const sizes = menu?.sizes;
  const byId = useMemo(() => new Map((menu?.pizzas ?? []).map((p) => [p.id, p])), [menu]);
  // the size: the one the sheet was opened with, else the one already chosen, else the smallest
  useEffect(() => {
    if (!sizes?.length) return;
    const ask = wanted.current;
    wanted.current = null;
    const asked = ask?.a && ask.variantId ? Object.entries(byId.get(ask.a)?.sizes ?? {}).find(([, s]) => s.variantId === ask.variantId)?.[0] : undefined;
    setSize((now) => (asked && sizes.some((s) => s.key === asked) ? asked : sizes.some((s) => s.key === now) ? now : sizes[0].key));
  }, [sizes, byId, turn]);

  const usable = useCallback((p: HalfChoice | undefined): p is HalfChoice => !!p && p.available && !!p.sizes[size], [size]);
  const left = pick.left ? byId.get(pick.left) : undefined;
  const right = pick.right ? byId.get(pick.right) : undefined;
  // a half that cannot be had (sold out, not in this size) is empty again
  const l = usable(left) ? left : undefined;
  const r = usable(right) ? right : undefined;
  const sizeNow = sizes?.find((s) => s.key === size);
  const item = menu?.enabled ? halfItem(l, r, sizeNow) : null;

  const choose = (p: HalfChoice) => {
    const there = side === "left" ? l : r;
    const across = side === "left" ? r : l;
    if (p.id === across?.id) return;
    // a second tap on the same pizza takes it off again
    setPick((now) => ({ ...now, [side]: there?.id === p.id ? undefined : p.id }));
    if (!across && there?.id !== p.id) setSide(other(side));
  };

  /* ── the back button closes the sheet ── */
  const close = useCallback(() => {
    if (typeof window !== "undefined" && (window.history.state as { zkHalf?: boolean } | null)?.zkHalf) window.history.back();
    else hide?.();
  }, [hide]);
  useEffect(() => {
    if (!shown || !hide) return;
    window.history.pushState({ ...(window.history.state as object | null), zkHalf: true }, "");
    const onPop = () => hide();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [shown, hide]);

  if (!inner) return null;
  const ready = !!menu && menu.enabled && !!sizes?.length;
  const names: Record<HalfSide, string> = { left: h.left, right: h.right };
  const slot = (s: HalfSide, p: HalfChoice | undefined) => (
    <button key={s} type="button" className="half-slot" aria-pressed={side === s} aria-label={`${names[s]}${p ? `: ${p.name}` : ""}`} onClick={() => setSide(s)}>
      {p ? (
        <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">½&nbsp;{p.name}</span>
      ) : (
        <>
          <Icon name="plus" size={18} className="shrink-0 text-accent" />
          <span className="min-w-0 text-muted">{names[s]}</span>
        </>
      )}
    </button>
  );

  return (
    <Sheet
      open={shown}
      onClose={close}
      title={h.title}
      footer={
        ready ? (
          <div>
            <div className="grid grid-cols-2 gap-2">
              {slot("left", l)}
              {slot("right", r)}
            </div>
            {/* the number stands beside the button, so the button names only the price; it keeps the width of a
                three-digit price and never cuts its words: where they do not fit beside the number, it takes a row of its own */}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <Stepper value={qty} onChange={setQty} min={1} max={20} labels={{ less: d.order.basket.less, more: d.order.basket.more }} />
              <AddButton look="cta" itemId={item?.itemId ?? ""} variantId={item?.variantId} halfId={item?.halfId} name={item ? `${item.name} ${item.label ?? ""}` : h.title} disabled={!item} text={item ? fill(d.menu.addFor, { amount: money(item.unitPrice * qty) }) : h.choose} widest={fill(d.menu.addFor, { amount: money(88800) })} onAdd={() => item && add(item, qty)} onDone={close} className="min-w-max !px-5" />
            </div>
          </div>
        ) : undefined
      }
    >
      {failed && !menu ? (
        <div className="grid place-items-center px-2 py-7 text-center" role="alert">
          <div className="w-24">
            <Mark mood="oops" />
          </div>
          <p className="lead mt-4 max-w-[26ch] text-balance">{h.loadFail}</p>
          <button type="button" onClick={() => setAgain((n) => n + 1)} className="btn btn-soft mt-5">
            <Icon name="refresh" size={18} /> {d.common.cta.tryAgain}
          </button>
        </div>
      ) : !menu ? (
        <div aria-hidden className="grid justify-items-center gap-4 py-4">
          <span className="skeleton aspect-square w-[min(48vw,14rem,28svh)] !rounded-full" />
          <span className="skeleton h-24 w-full" />
        </div>
      ) : !ready ? (
        <div className="grid place-items-center px-2 py-7 text-center">
          <div className="w-24">
            <Mark mood="sleep" />
          </div>
          <p className="lead mt-4 max-w-[26ch] text-balance">{h.off}</p>
        </div>
      ) : (
        <>
          <p className="text-muted">{h.rule}</p>
          <div className="half-top">
            <HalfPizza left={l?.thumb} right={r?.thumb} active={side} onPick={setSide} labels={{ left: `${h.left}${l ? `: ${l.name}` : ""}`, right: `${h.right}${r ? `: ${r.name}` : ""}` }} sizes="(max-width: 640px) 48vw, 224px" eager className="w-[min(48vw,14rem,28svh)] shrink-0" />
            {/* the sizes stand beside the pizza, one under the other: the list below keeps its room */}
            {sizes.length > 1 && (
              <div role="radiogroup" aria-label={d.menu.size} className="grid min-w-0 flex-1 gap-2">
                {sizes.map((s) => {
                  const on = s.key === size;
                  return (
                    <button key={s.key} type="button" role="radio" aria-checked={on} onClick={() => setSize(s.key)} className={`relative min-h-12 rounded-full px-3 font-semibold transition-colors duration-200 ${on ? "text-on-accent" : "text-fg/75 shadow-[inset_0_0_0_1.5px_var(--line)]"}`}>
                      {on && <motion.span layoutId="half-size" className="absolute inset-0 rounded-full bg-accent" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                      <span className="relative whitespace-nowrap">{s.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <ul className="grid grid-cols-2 gap-1.5 pt-1 min-[390px]:grid-cols-3 sm:grid-cols-4">
            {menu.pizzas.map((p) => {
              const here = (side === "left" ? l : r)?.id === p.id;
              const across = (side === "left" ? r : l)?.id === p.id;
              const price = p.sizes[size]?.price;
              const off = !usable(p);
              return (
                <li key={p.id}>
                  <button type="button" className="half-tile" disabled={off || across} aria-pressed={here} aria-label={`${p.name}${price !== undefined ? `, ${money(price)}` : ""}${across ? `, ${h.taken}` : off ? `, ${d.common.unavailable}` : ""}`} onClick={() => choose(p)}>
                    <span aria-hidden className="block aspect-square w-[66%] max-w-[5.5rem]">
                      <DishThumb item={p.thumb} view="render" sizes="104px" className="h-full w-full" />
                    </span>
                    <span className="font-semibold leading-[1.15] tracking-[-0.02em] [overflow-wrap:anywhere]">{p.name}</span>
                    {price !== undefined && <span className="tnum text-muted">{money(price)}</span>}
                    {across && (
                      <span aria-hidden className="half-tile-mark">
                        ½
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Sheet>
  );
}
