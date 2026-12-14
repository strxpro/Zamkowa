"use client";
/**
 * What a dish asks before it lands in the basket. A pizza asks its size and its toppings (and
 * offers a sauce beside it), a sauce asks which one. Every "add" of such a dish anywhere on the
 * site opens this sheet (useAddToCart in cart-ui.tsx asks useOptions().asks first); the dish sheet
 * (DishZoom) shows the same form in place of its sizes.
 *
 * What to ask comes from the menu alone (lib/types.ts): `choices` of the dish (pick one), toppings
 * whose `extraFor` names the dish's category (each priced in the dish's size, see extraVariant)
 * and things whose `sideFor` does (a line of their own, in their smallest size). A topping picked
 * on a pizza drops onto the pizza in the picture: its 3D layer (lib/parts.ts) falls in fast and
 * the pizza gives a little under it. The prices shown here are the page's; the server prices the
 * line again (computeQuote).
 */
import { AnimatePresence, MotionConfig, motion, useAnimate, useReducedMotion } from "motion/react";
import { getImageProps } from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/components/i18n";
import { Stepper } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { fill } from "@/lib/fill";
import { sizeLabel } from "@/lib/menu";
import { PIZZA_TOPPINGS, partSrc, pizzaStack } from "@/lib/parts";
import type { MenuChoice, MenuItem, MenuVariant } from "@/lib/types";
import { AddButton } from "./add-button";
import { useCartActions } from "./cart-ui";
import { cartItem } from "./cart-view";
import { OptionsCtx, useOptions, type OptionsApi, type OptionsOpen } from "./options-ctx";
import "./options.css";
import { asksOptions, extraPrice, extrasOf, MAX_EXTRAS, sidesOf, splitExtra } from "./pricing";

/** Mounted once in the site layout, around the page: the sheet and the switch every add button asks. */
export function OptionsProvider({ items, children }: { items: MenuItem[]; children: ReactNode }) {
  const { t } = useI18n();
  const [shown, setShown] = useState<{ o: OptionsOpen; n: number } | null>(null);
  const [open, setOpen] = useState(false);
  const api = useMemo<OptionsApi>(
    () => ({
      items,
      asks: (item) => asksOptions(item, items),
      open: (o) => {
        setShown((s) => ({ o, n: (s?.n ?? 0) + 1 }));
        setOpen(true);
      },
    }),
    [items],
  );
  const close = useCallback(() => setOpen(false), []);
  return (
    <OptionsCtx.Provider value={api}>
      {children}
      <Sheet open={open} onClose={close} title={shown ? t(shown.o.item.name) : ""}>
        {/* a new form for every opening: what was picked last time does not stick */}
        {shown && <OptionsForm key={shown.n} item={shown.o.item} variantId={shown.o.variantId} qty={shown.o.qty} onDone={close} stick="sheet" />}
      </Sheet>
    </OptionsCtx.Provider>
  );
}

/** the bar under the form, flush with the box around it: the sheet, or the dish sheet's card */
const BAR = {
  sheet: "-mx-5 -mb-6 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:-mx-7 sm:px-7",
  zoom: "-mx-5 -mb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] px-5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:-mx-8 sm:-mb-8 sm:rounded-b-[var(--r-out)] sm:px-8 sm:pb-6",
} as const;

/** a side is offered in its smallest size (a sauce: 50 ml) */
const smallest = (item: MenuItem): MenuVariant | undefined => [...(item.variants ?? [])].sort((a, b) => a.price - b.price)[0];

/**
 * The form itself: in the sheet and in the dish sheet (`picture={false}`: that one has its own big
 * picture). `stick` keeps the button at the bottom of the screen while the toppings scroll under it,
 * flush with the padding of the box it sits in. `aside` stands under the sizes (the dish sheet puts
 * the way to a half-and-half there).
 */
export function OptionsForm({
  item,
  variantId,
  qty: first = 1,
  onDone,
  stick,
  picture = true,
  aside,
}: {
  item: MenuItem;
  variantId?: string;
  qty?: number;
  onDone: () => void;
  stick?: keyof typeof BAR;
  picture?: boolean;
  aside?: ReactNode;
}) {
  const { d, t, money, locale } = useI18n();
  const o = d.order.options;
  const { items } = useOptions();
  const { add } = useCartActions();
  const menu = useMemo(() => new Map([...items, item].map((i) => [i.id, i])), [items, item]);
  const variants = item.variants ?? [];
  const [size, setSize] = useState<string | undefined>(() => (variants.find((v) => v.id === variantId) ?? variants[0])?.id);
  const variant = variants.find((v) => v.id === size);
  const [choice, setChoice] = useState<string | undefined>();
  const [extras, setExtras] = useState<string[]>([]);
  const [sides, setSides] = useState<string[]>([]);
  const [qty, setQty] = useState(Math.min(20, Math.max(1, first)));
  /** a topping tapped while the pizza is full: that chip shakes, the counter says so */
  const [nope, setNope] = useState<{ key: string; at: number } | null>(null);
  const tops = useMemo(() => extrasOf(item, items), [item, items]);
  const besides = useMemo(() => sidesOf(item, items), [item, items]);
  const pizza = picture ? pizzaStack(item.art) : null;

  const priceOf = (key: string, side: boolean) => {
    const x = menu.get(splitExtra(key)[0]);
    if (!x) return 0;
    return side ? (smallest(x)?.price ?? x.price) : extraPrice(x, item, variant);
  };
  const unit = (variant?.price ?? item.price) + extras.reduce((n, k) => n + priceOf(k, false), 0) + sides.reduce((n, k) => n + priceOf(k, true), 0);
  const missing = !!item.choices?.length && !choice;
  const full = extras.length >= MAX_EXTRAS;

  const toggle = (key: string) => {
    if (extras.includes(key)) return setExtras(extras.filter((k) => k !== key));
    if (full) return setNope({ key, at: Date.now() });
    setNope(null);
    setExtras([...extras, key]);
  };
  const toggleSide = (key: string) => setSides(sides.includes(key) ? sides.filter((k) => k !== key) : [...sides, key]);

  const commit = () => {
    add(cartItem(item, size, locale, undefined, { choice, extras, menu }), qty);
    for (const key of sides) {
      const [id, c] = splitExtra(key);
      const side = menu.get(id);
      if (side) add(cartItem(side, smallest(side)?.id, locale, undefined, { choice: c }), qty);
    }
  };

  /** the toppings that can be drawn on the pizza, in the order they were picked */
  const drawn = extras.flatMap((k) => {
    const [id, c] = splitExtra(k);
    const part = menu.get(id)?.choices?.find((ch) => ch.id === c)?.part;
    return part && PIZZA_TOPPINGS.includes(part) ? [part] : [];
  });

  const name = `${t(item.name)}${variant ? ` ${sizeLabel(item, variant, locale) ?? ""}` : ""}`.trim();
  const desc = t(item.description);
  const sizes = variants.length > 1 && (
    <fieldset>
      <legend className="eyebrow text-muted">{o.size}</legend>
      <div role="radiogroup" aria-label={o.size} className={`mt-2.5 grid gap-2 ${pizza ? "" : "grid-cols-2"}`}>
        {variants.map((v) => {
          const on = v.id === size;
          return (
            <button
              key={v.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setSize(v.id)}
              className={`relative flex min-h-14 flex-wrap items-center justify-between gap-x-3 rounded-[var(--r-md)] px-4 py-2 text-left transition-colors ${on ? "text-on-accent" : "bg-card shadow-[inset_0_0_0_1.5px_var(--line)]"}`}
            >
              {on && <motion.span layoutId={`opt-size-${item.id}`} className="absolute inset-0 rounded-[var(--r-md)] bg-accent" transition={{ type: "spring", stiffness: 460, damping: 36 }} />}
              <span className="relative font-bold leading-tight">{sizeLabel(item, v, locale)}</span>
              <span className={`tnum relative font-semibold ${on ? "" : "text-muted"}`}>{money(v.price)}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex flex-col gap-7 pt-2">
        {pizza ? (
          <div className="grid grid-cols-2 items-center gap-4">
            <Plate files={pizza} drawn={drawn} />
            <div className="flex min-w-0 flex-col gap-4">
              {desc && <p className="leading-snug text-muted">{desc}</p>}
              {sizes}
            </div>
          </div>
        ) : (
          <>
            {/* a sauce's description lists its flavours: the chips say it already */}
            {desc && picture && !item.choices?.length && <p className="leading-snug text-muted">{desc}</p>}
            {item.choices?.length ? (
              <Group title={o.choice}>
                <div role="radiogroup" aria-label={o.choice} className="flex flex-wrap gap-2">
                  {item.choices.map((c) => (
                    <Chip key={c.id} radio on={choice === c.id} onClick={() => setChoice(c.id)}>
                      {t(c.name)}
                    </Chip>
                  ))}
                </div>
              </Group>
            ) : null}
            {sizes}
          </>
        )}
        {aside && <div className="-mt-5">{aside}</div>}

        {tops.length > 0 && (
          <Group
            title={o.extras}
            big
            note={
              <span className={`tnum transition-colors ${full ? "font-semibold text-accent" : "text-muted"}`}>
                {full && nope ? o.full : `${extras.length ? `${extras.length} / ${MAX_EXTRAS}` : fill(o.extrasMax, { n: MAX_EXTRAS })}`}
              </span>
            }
          >
            <div className="flex flex-col gap-5">
              {tops.map((x) => (
                <Picks
                  key={x.id}
                  item={x}
                  price={fill(o.plus, {
                    amount: money(extraPrice(x, item, variant)),
                  })}
                  picked={extras}
                  nope={nope}
                  onToggle={toggle}
                />
              ))}
            </div>
          </Group>
        )}

        {besides.map((s) => {
          const v = smallest(s);
          const label = sizeLabel(s, v, locale);
          return (
            <Group key={s.id} big title={t(s.name)} sub={label} note={<span className="tnum text-muted">{fill(o.plus, { amount: money(v?.price ?? s.price) })}</span>}>
              <Picks item={s} picked={sides} onToggle={toggleSide} />
            </Group>
          );
        })}

        <div className={stick ? `sticky bottom-0 z-10 border-t border-line bg-bg pt-4 ${BAR[stick]}` : ""}>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Stepper
              value={qty}
              onChange={setQty}
              min={1}
              max={20}
              labels={{
                less: `${d.order.basket.less}: ${name}`,
                more: `${d.order.basket.more}: ${name}`,
              }}
            />
            <AddButton
              look="cta"
              whole
              itemId={item.id}
              variantId={size}
              name={name}
              disabled={missing}
              text={
                missing
                  ? o.pickFirst
                  : fill(qty > 1 ? d.menu.addMany : d.menu.addFor, {
                      n: qty,
                      amount: money(unit * qty),
                    })
              }
              widest={fill(d.menu.addFor, { amount: money(88800) })}
              onAdd={commit}
              onDone={onDone}
              className="min-w-max max-w-full !px-5"
            />
          </div>
        </div>
      </div>
    </MotionConfig>
  );
}

/** One question of the form: a title (with a note on the right: the price, the limit) and its answers. */
function Group({ title, sub, note, big = false, children }: { title: string; sub?: string; note?: ReactNode; big?: boolean; children: ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h3 className={big ? "display t-4" : "eyebrow text-muted"}>
          {title}
          {sub && <span className="font-sans text-base font-medium normal-case tracking-normal text-muted"> · {sub}</span>}
        </h3>
        {note}
      </div>
      {children}
    </section>
  );
}

/** The choices of one topping or side as chips; a topping without choices is one chip with its own name. */
function Picks({
  item,
  price,
  picked,
  nope,
  onToggle,
}: {
  item: MenuItem;
  /** the topping's price on this pizza, beside its name */ price?: string;
  picked: string[];
  nope?: { key: string; at: number } | null;
  onToggle: (key: string) => void;
}) {
  const { d, t } = useI18n();
  const choices: (MenuChoice | null)[] = item.choices?.length ? item.choices : [null];
  const off = !item.available;
  return (
    <div>
      {price && (
        <p className="mb-2 flex items-baseline justify-between gap-3 font-semibold">
          <span className="min-w-0">{t(item.name)}</span>
          <span className="tnum shrink-0 text-muted">{off ? d.order.options.off : price}</span>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {choices.map((c) => {
          const key = c ? `${item.id}:${c.id}` : item.id;
          const shake = nope?.key === key ? nope.at : undefined;
          return (
            <Chip key={`${key}-${shake ?? ""}`} on={picked.includes(key)} off={off} nope={shake !== undefined} onClick={() => onToggle(key)}>
              {c ? t(c.name) : t(item.name)}
            </Chip>
          );
        })}
      </div>
    </div>
  );
}

function Chip({
  on,
  radio = false,
  off = false,
  nope = false,
  onClick,
  children,
}: {
  on: boolean;
  radio?: boolean;
  off?: boolean;
  /** tapped while nothing more fits: it shakes its head */ nope?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role={radio ? "radio" : "checkbox"}
      aria-checked={on}
      aria-disabled={off || undefined}
      onClick={off ? undefined : onClick}
      className={`opt-chip ${nope ? "opt-nope" : ""} ${on ? "bg-accent text-on-accent" : "bg-fg/7 hover:bg-fg/12"} ${off ? "cursor-not-allowed opacity-45" : ""}`}
    >
      {on && <Icon name="check" size={15} strokeWidth={2.6} className="shrink-0" />}
      {children}
    </button>
  );
}

/**
 * The pizza, put together from its 3D layers, with the picked toppings on top. A topping falls in
 * from above, fast, and the pizza gives a little when it lands; one that is already on the pizza
 * is laid a second time turned a little, so there is visibly more of it.
 */
function Plate({ files, drawn }: { files: string[]; drawn: string[] }) {
  const [scope, animate] = useAnimate<HTMLSpanElement>();
  const reduce = useReducedMotion();
  const count = useRef(drawn.length);
  useEffect(() => {
    const more = drawn.length > count.current;
    count.current = drawn.length;
    if (more && !reduce && scope.current) void animate(scope.current, { scale: [1, 0.955, 1.012, 1] }, { duration: 0.42, delay: 0.16, ease: [0.22, 1, 0.36, 1] });
  }, [drawn.length, reduce, animate, scope]);
  const own = new Set(files);
  return (
    <div className="dish-shadow aspect-square w-full">
      <span ref={scope} aria-hidden className="relative block aspect-square">
        {files.map((f) => (
          <Layer key={f} file={f} />
        ))}
        <AnimatePresence initial={false}>
          {drawn.map((part) => (
            <motion.span
              key={part}
              className="absolute inset-0"
              initial={{ opacity: 0, y: "-16%", scale: 1.2 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: "-6%", scale: 1.06 }}
              transition={{
                type: "spring",
                stiffness: 560,
                damping: 30,
                mass: 0.7,
              }}
            >
              <Layer file={`top-${part}`} turn={own.has(`top-${part}`)} />
            </motion.span>
          ))}
        </AnimatePresence>
      </span>
    </div>
  );
}

function Layer({ file, turn = false }: { file: string; turn?: boolean }) {
  const { props } = getImageProps({
    src: partSrc(file),
    alt: "",
    width: 900,
    height: 900,
    sizes: "(max-width: 640px) 46vw, 270px",
  });
  // eslint-disable-next-line @next/next/no-img-element
  return (
    <img
      src={props.src}
      srcSet={props.srcSet}
      sizes={props.sizes}
      alt=""
      decoding="async"
      draggable={false}
      className={`absolute inset-0 h-full w-full object-contain ${turn ? "rotate-[47deg]" : ""}`}
    />
  );
}
