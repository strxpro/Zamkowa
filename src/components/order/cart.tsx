"use client";
/**
 * The basket. Lives in the browser (localStorage) so it survives a reload and a language switch.
 * Lines only carry ids: names and prices always come from the current menu, so a price changed
 * by the owner a minute ago is the price the guest pays.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { COUNT_COOKIE } from "./cart-view";
import { halfPair, lineKey, normExtras } from "./pricing";

/**
 * `halfId`: a half-and-half pizza, the pizza on the other half (`itemId` is the smaller id of the two, see lineKey).
 * `choice`: the picked choice (a sauce: which one); `extras`: toppings on it, "itemId:choiceId" (pricing.ts).
 */
export type CartLine = { key: string; itemId: string; variantId?: string; halfId?: string; choice?: string; extras?: string[]; qty: number; note?: string };
/** what the options sheet adds on top of a dish and its size */
export type LineOptions = { choice?: string; extras?: string[] };

type Cart = {
  lines: CartLine[];
  /** number of pieces in the basket */
  count: number;
  /** false until the saved basket has been read (avoid flashing "empty") */
  ready: boolean;
  add: (itemId: string, variantId?: string, qty?: number, halfId?: string, options?: LineOptions) => void;
  setQty: (key: string, qty: number) => void;
  setNote: (key: string, note: string) => void;
  remove: (key: string) => void;
  clear: () => void;
  /** pieces of one menu item (all variants; half-and-half pizzas are lines of their own) — for the counter on a menu card */
  qtyOf: (itemId: string) => number;
  /** pieces of one dish in one size, whatever was picked on it (a pizza with and without toppings) */
  qtyOfSize: (itemId: string, variantId?: string) => number;
  /** one piece fewer of that dish in that size: from the line added last */
  dropOne: (itemId: string, variantId?: string) => void;
};

const KEY = "zk_cart";
const Ctx = createContext<Cart | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]") as CartLine[];
      if (Array.isArray(saved)) setLines(saved.filter((l) => l && typeof l.itemId === "string" && l.qty > 0));
    } catch {}
    setReady(true);
    // the same basket in two tabs
    const sync = (e: StorageEvent) => {
      if (e.key !== KEY) return;
      try {
        setLines(JSON.parse(e.newValue ?? "[]") as CartLine[]);
      } catch {}
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(KEY, JSON.stringify(lines));
    document.cookie = `${COUNT_COOKIE}=${lines.reduce((n, l) => n + l.qty, 0)}; path=/; max-age=2592000; samesite=lax`;
  }, [lines, ready]);

  const add = useCallback((itemId: string, variantId?: string, qty = 1, halfId?: string, options?: LineOptions) => {
    // the same pizza on both halves is just that pizza; the pair is kept in one order
    const [first, second] = halfId && halfId !== itemId ? halfPair(itemId, halfId) : [itemId, undefined];
    const extras = normExtras(options?.extras);
    const choice = options?.choice || undefined;
    const key = lineKey(first, variantId, second, choice, extras);
    setLines((list) =>
      list.some((l) => l.key === key)
        ? list.map((l) => (l.key === key ? { ...l, qty: Math.min(30, l.qty + qty) } : l))
        : [...list, { key, itemId: first, variantId, ...(second ? { halfId: second } : {}), ...(choice ? { choice } : {}), ...(extras.length ? { extras } : {}), qty }],
    );
  }, []);
  const setQty = useCallback((key: string, qty: number) => setLines((list) => (qty <= 0 ? list.filter((l) => l.key !== key) : list.map((l) => (l.key === key ? { ...l, qty: Math.min(30, qty) } : l)))), []);
  const setNote = useCallback((key: string, note: string) => setLines((list) => list.map((l) => (l.key === key ? { ...l, note: note.slice(0, 140) || undefined } : l))), []);
  const remove = useCallback((key: string) => setLines((list) => list.filter((l) => l.key !== key)), []);
  const clear = useCallback(() => setLines([]), []);
  const dropOne = useCallback(
    (itemId: string, variantId?: string) =>
      setLines((list) => {
        const at = list.findLastIndex((l) => l.itemId === itemId && l.variantId === variantId && !l.halfId);
        if (at < 0) return list;
        return list[at].qty > 1 ? list.map((l, i) => (i === at ? { ...l, qty: l.qty - 1 } : l)) : list.filter((_, i) => i !== at);
      }),
    [],
  );

  const value = useMemo<Cart>(
    () => ({
      lines,
      count: lines.reduce((n, l) => n + l.qty, 0),
      ready,
      add,
      setQty,
      setNote,
      remove,
      clear,
      qtyOf: (itemId) => lines.reduce((n, l) => (l.itemId === itemId && !l.halfId ? n + l.qty : n), 0),
      qtyOfSize: (itemId, variantId) => lines.reduce((n, l) => (l.itemId === itemId && l.variantId === variantId && !l.halfId ? n + l.qty : n), 0),
      dropOne,
    }),
    [lines, ready, add, setQty, setNote, remove, clear, dropOne],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart(): Cart {
  const v = useContext(Ctx);
  if (!v) throw new Error("useCart needs <CartProvider> above it");
  return v;
}
