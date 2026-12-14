"use client";
/**
 * The basket as the whole site sees it: priced, and one tap away. Mounted once in the site layout
 * (inside <CartProvider>), next to <CartSheet>.
 *
 * The saved basket holds ids and quantities only, so the names, prices, pictures and suggestions
 * come from POST /api/cart: asked again a moment after the basket changes. While an answer is on
 * its way nothing waits for it: a quantity is recounted with the unit prices already known, and a
 * dish added from a page is shown with what that page knows about it until the server has spoken.
 * The server's answer always wins.
 *
 * The ordering page has the menu and the quote itself: it hands them over with useLocalCart() and
 * no request is made there.
 */
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/components/i18n";
import type { MenuItem } from "@/lib/types";
import { useCart, type CartLine } from "./cart";
import { cartItem, EMPTY_VIEW, type CartItem, type CartView } from "./cart-view";
import { useOptions } from "./options-ctx";
import type { OrderType, Quote } from "./pricing";

/** What a page with its own numbers gives the basket sheet (the ordering page). */
export type LocalCart = {
  view: CartView;
  /** the whole bill: the sheet shows it instead of the short sums */
  quote: Quote;
  type: OrderType;
  located: boolean;
  /** nothing can be ordered right now: no suggestions */
  locked: boolean;
  toCheckout: () => void;
  toMenu: () => void;
};

type State = {
  open: boolean;
  view: CartView;
  /** keys of basket lines nobody has priced yet: drawn as skeleton rows */
  pending: string[];
  /** the request failed while some lines have no price */
  failed: boolean;
  /** the dishes with their packaging, the sum the sheet's way to the till names; null until every line has a price */
  amount: number | null;
  local: LocalCart | null;
};
type Actions = {
  show: () => void;
  hide: () => void;
  /** put a thing into the basket and show it at once with what is known about it */
  add: (item: CartItem, qty?: number) => void;
  retry: () => void;
  setLocal: (local: LocalCart | null) => void;
};

const StateCtx = createContext<State | null>(null);
const ActionsCtx = createContext<Actions | null>(null);

/** The basket's lines with the newest prices we have: the server's, else the page's that added them. */
function priced(lines: CartLine[], server: CartView | null, hints: Map<string, CartItem>): { view: CartView; pending: string[] } {
  const view: CartView = { lines: [], gone: [], subtotal: 0, packagingFee: 0, suggestions: [] };
  const pending: string[] = [];
  for (const l of lines) {
    const gone = server?.gone.find((g) => g.key === l.key);
    if (gone) {
      view.gone.push(gone);
      continue;
    }
    const known: CartItem | undefined = server?.lines.find((x) => x.key === l.key) ?? hints.get(l.key) ?? server?.suggestions.find((x) => x.key === l.key);
    if (!known) {
      pending.push(l.key);
      continue;
    }
    view.lines.push({ ...known, qty: l.qty });
    view.subtotal += known.unitPrice * l.qty;
    view.packagingFee += known.packaging * l.qty;
  }
  const taken = new Set(lines.map((l) => l.itemId));
  view.suggestions = (server?.suggestions ?? []).filter((s) => !taken.has(s.itemId));
  return { view, pending };
}

export function CartUiProvider({ children }: { children: ReactNode }) {
  const { locale } = useI18n();
  const cart = useCart();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [server, setServer] = useState<CartView | null>(null);
  const [hints, setHints] = useState<Map<string, CartItem>>(() => new Map());
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(0);
  const [local, setLocal] = useState<LocalCart | null>(null);

  // ids and quantities only: a note typed on a line asks the server nothing
  const sig = useMemo(() => cart.lines.map((l) => `${l.key}*${l.qty}`).join("|"), [cart.lines]);
  const lines = useRef(cart.lines);
  lines.current = cart.lines;
  const hasLocal = local !== null;
  useEffect(() => {
    if (!cart.ready || hasLocal || !sig) return;
    const ctrl = new AbortController();
    const body = JSON.stringify({ locale, lines: lines.current.map((l) => ({ itemId: l.itemId, variantId: l.variantId, halfId: l.halfId, choice: l.choice, extras: l.extras, qty: l.qty })) });
    // the first answer is asked for at once; later ones wait until the tapping has stopped
    const id = setTimeout(
      () => {
        fetch("/api/cart", { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: ctrl.signal })
          .then((r) => (r.ok ? (r.json() as Promise<CartView>) : Promise.reject(new Error(String(r.status)))))
          .then((json) => {
            setServer(json);
            setFailed(false);
          })
          .catch(() => {
            if (!ctrl.signal.aborted) setFailed(true);
          });
      },
      server ? 250 : 0,
    );
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
    // `server` only chooses the delay: an answer must not ask for another one
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, locale, cart.ready, hasLocal, again]);

  // a page change closes the sheet (its "Do kasy" and "Zobacz menu" are links)
  useEffect(() => setOpen(false), [pathname]);

  const cartAdd = cart.add;
  const actions = useMemo<Actions>(
    () => ({
      show: () => {
        setOpen(true);
        setAgain((n) => n + 1); // prices may have changed since the last answer
      },
      hide: () => setOpen(false),
      add: (item, qty = 1) => {
        setHints((h) => (h.has(item.key) ? h : new Map(h).set(item.key, item)));
        cartAdd(item.itemId, item.variantId, qty, item.halfId, { choice: item.choice, extras: item.extras });
      },
      retry: () => {
        setFailed(false);
        setAgain((n) => n + 1);
      },
      setLocal,
    }),
    [cartAdd],
  );

  const state = useMemo<State>(() => {
    if (local) return { open, view: local.view, pending: [], failed: false, amount: local.view.subtotal + local.view.packagingFee, local };
    if (!cart.lines.length) return { open, view: EMPTY_VIEW, pending: [], failed: false, amount: 0, local };
    const { view, pending } = priced(cart.lines, server, hints);
    return { open, view, pending, failed: failed && pending.length > 0, amount: pending.length ? null : view.subtotal + view.packagingFee, local };
  }, [open, local, cart.lines, server, hints, failed]);

  return (
    <ActionsCtx.Provider value={actions}>
      <StateCtx.Provider value={state}>{children}</StateCtx.Provider>
    </ActionsCtx.Provider>
  );
}

/** The priced basket and the sheet's switch: for the dock, the header, the sheet. */
export function useCartUi(): State & Actions {
  const state = useContext(StateCtx);
  const actions = useContext(ActionsCtx);
  if (!state || !actions) throw new Error("useCartUi needs <CartUiProvider> above it");
  return useMemo(() => ({ ...state, ...actions }), [state, actions]);
}

/** Only the actions: they never change, so a list of add buttons does not re-render with every price. */
export function useCartActions(): Actions {
  const actions = useContext(ActionsCtx);
  if (!actions) throw new Error("useCartActions needs <CartUiProvider> above it");
  return actions;
}

/**
 * "Add this dish": what every page with a menu gives its add buttons.
 * const add = useAddToCart(); add(item, variantId, qty)
 * A dish that asks first (a pizza: size and toppings; a sauce: which one) opens the options sheet
 * with the tapped size instead; its button then says so with `asks` (add-button.tsx).
 */
export function useAddToCart(): (item: MenuItem, variantId?: string, qty?: number) => void {
  const { add } = useCartActions();
  const options = useOptions();
  const { locale } = useI18n();
  return useCallback(
    (item, variantId, qty = 1) => {
      if (options.asks(item)) options.open({ item, variantId, qty });
      else add(cartItem(item, variantId, locale), qty);
    },
    [add, locale, options],
  );
}

/** The ordering page: the basket sheet shows this page's own numbers while it is mounted. */
export function useLocalCart(local: LocalCart) {
  const { setLocal } = useCartActions();
  useEffect(() => setLocal(local), [setLocal, local]);
  useEffect(() => () => setLocal(null), [setLocal]);
}
