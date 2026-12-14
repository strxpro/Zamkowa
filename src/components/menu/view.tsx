"use client";
import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { useI18n } from "@/components/i18n";
import { AddButton } from "@/components/order/add-button";
import { useAddToCart } from "@/components/order/cart-ui";
import { useOptions } from "@/components/order/options-ctx";
import { isExtra } from "@/components/order/pricing";
import { HalfTeaser } from "@/components/order/half-teaser";
import { DishThumb } from "@/components/site/dish-art";
import { Icon } from "@/components/ui/icon";
import { lineEm } from "@/lib/fit";
import { priceOf, sizeLabel } from "@/lib/menu";
import type { MenuItem } from "@/lib/types";
import { CatBar, CatGrid, CatPic, useActiveCat, type Cat } from "./cat-bar";
import { DishZoom, type Zoomed } from "./dish-zoom";

export type MenuGroup = { id: string; name: string; note?: string; /** picture of the category */ src?: string; items: MenuItem[] };

const ease = [0.16, 1, 0.3, 1] as const;

/** the widest word of a heading in em: the heading is sized so that this word fits beside the picture */
const wordEm = (name: string) => Math.max(...name.split(/[ \n\t]+/).map((w) => lineEm(w, 0) * 1.04)).toFixed(3);
/** lower-case, no diacritics, plain spaces: "Sałatka" matches "salatka", and a tied "z burratą" matches as typed */
const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l")
    .replace(/\s+/g, " ");

/** Dishes you can order and that have a picture are shown as tiles, two in a row; drinks and extras as a list. */
const asTiles = (g: MenuGroup) => g.items.every((i) => i.orderable) && g.items.some((i) => i.image || i.photo);

type Add = (item: MenuItem, variantId?: string, qty?: number) => void;
type Zoom = (item: MenuItem, from: HTMLElement | null) => void;

/**
 * The menu laid out on a gingham tablecloth: paper cards, one per category. Nothing scrolls
 * sideways: categories are a grid at the top and one sticky pill that opens the same grid.
 * A dish picture grows into the details when tapped (see DishZoom).
 */
export function MenuView({ groups, pickId }: { groups: MenuGroup[]; pickId?: string }) {
  const { d, t } = useI18n();
  const m = d.menu;
  const [q, setQ] = useState("");
  const [zoomed, setZoomed] = useState<Zoomed | null>(null);

  const all = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const cats: Cat[] = useMemo(() => groups.map((g) => ({ id: g.id, name: g.name, count: g.items.length, src: g.src })), [groups]);
  const found = useMemo(() => {
    const needle = plain(q.trim());
    if (needle.length < 2) return null;
    return all.filter((i) => plain(`${t(i.name)} ${t(i.description)}`).includes(needle));
  }, [q, all, t]);
  const { active, jump } = useActiveCat(
    groups.map((g) => g.id),
    undefined,
    !!found,
  );

  // no toast: the button that was tapped says "Dodano" itself (components/order/add-button.tsx)
  const add: Add = useAddToCart();
  const zoom: Zoom = (item, from) => setZoomed({ item, from });

  return (
    <div className="gingham pb-28 md:pb-32">
      <div className="page-top wrap">
        <header data-theme="paper" className="menu-card relative overflow-hidden bg-bg p-6 text-fg md:p-10">
          <div aria-hidden className="turn-slow pointer-events-none absolute -right-16 -top-16 size-48 md:-right-10 md:-top-14 md:size-72">
            <CatPic src={groups[0]?.src} size={288} />
          </div>
          <h1 className="display t-hero relative">{m.title}</h1>
          <p className="lead relative mt-3 max-w-[20ch] text-muted sm:max-w-[34ch]">{m.lead}</p>
          <label className="relative mt-6 block max-w-xl">
            <span className="sr-only">{m.search}</span>
            <Icon name="search" size={20} className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-muted" />
            <input type="search" inputMode="search" enterKeyHint="search" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} placeholder={m.search} className="input !min-h-14 !rounded-full !bg-card !pl-13 !pr-12 text-lg [&::-webkit-search-cancel-button]:hidden" />
            {q && (
              <button type="button" onClick={() => setQ("")} aria-label={m.clear} className="absolute right-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-fg/8">
                <Icon name="x" size={18} />
              </button>
            )}
          </label>
        </header>
      </div>

      {found ? (
        <div className="wrap pt-5">
          <div data-theme="paper" className="menu-card bg-bg px-4 py-6 text-fg md:p-10">
            <p className="eyebrow text-muted">
              {m.results} · {found.length}
            </p>
            {found.length ? (
              <ul className="mt-2 grid divide-y divide-line md:grid-cols-2 md:gap-x-10 md:divide-y-0">
                {found.map((item) => (
                  <Line key={item.id} item={item} pick={item.id === pickId} onAdd={add} onZoom={zoom} />
                ))}
              </ul>
            ) : (
              <p className="lead mt-6 text-muted">{m.none}</p>
            )}
          </div>
        </div>
      ) : (
        <div className="wrap pt-5 lg:grid lg:grid-cols-[16rem_1fr] lg:items-start lg:gap-8">
          {/* phones: every category at a glance, then the pill that follows you down the page */}
          <nav aria-label={m.categories} data-theme="paper" className="menu-card bg-bg p-3 text-fg lg:sticky lg:top-[calc(var(--header-h)+1.75rem)] lg:max-h-[calc(100svh-var(--header-h)-2.75rem)] lg:overflow-y-auto">
            <CatGrid cats={cats} active={active} onPick={jump} dense className="!pb-0 lg:!grid-cols-1" />
          </nav>

          <div>
            <CatBar cats={cats} active={active} onPick={jump} className="mt-4 lg:hidden" />
            {groups.map((g) => (
              <section key={g.id} id={g.id} aria-labelledby={`${g.id}-h`} className="scroll-mt-[calc(var(--header-h)+4.75rem)] pt-5 first:pt-4 lg:scroll-mt-[calc(var(--header-h)+1rem)] lg:pt-8 lg:first:pt-0">
                <div data-theme="paper" className="menu-card bg-bg px-3 pb-5 pt-6 text-fg md:p-10">
                  <header className="menu-head flex items-center justify-between gap-4 px-1 md:px-0">
                    <div className="min-w-0">
                      <h2 id={`${g.id}-h`} className="display t-1 menu-h" style={{ "--fit": wordEm(g.name) } as React.CSSProperties}>
                        {g.name}
                      </h2>
                      {g.note && <p className="mt-2 max-w-[44ch] text-muted">{g.note}</p>}
                      {!g.note && g.items.every((i) => !i.orderable) && <p className="chip mt-3">{m.onSite}</p>}
                    </div>
                    {/* a card of tiles opens with its first dish, big; a card of lines gets the small picture of its category */}
                    {!(asTiles(g) && g.items.length > 3) && (
                      <motion.div aria-hidden className="shrink-0" initial={{ rotate: -50, scale: 0.6, opacity: 0 }} whileInView={{ rotate: 0, scale: 1, opacity: 1 }} viewport={{ once: true }} transition={{ type: "spring", stiffness: 120, damping: 14 }}>
                        <CatPic src={g.src} size={84} />
                      </motion.div>
                    )}
                  </header>
                  {/* the pizza card also offers a pizza of two halves (shows nothing when that is switched off) */}
                  {g.id === "pizza" && <HalfTeaser items={g.items} look="card" className="mt-5" />}
                  {asTiles(g) ? (
                    <ul className="mt-6 grid grid-cols-2 gap-x-2.5 gap-y-9 max-[349px]:grid-cols-1 md:grid-cols-3 md:gap-x-6 xl:grid-cols-4">
                      {g.items.map((item, i) => (
                        <Tile key={item.id} item={item} i={i} big={i === 0 && g.items.length > 3} pick={item.id === pickId} onAdd={add} onZoom={zoom} />
                      ))}
                    </ul>
                  ) : (
                    <ul className="mt-3 grid divide-y divide-line md:grid-cols-2 md:gap-x-10 md:divide-y-0">
                      {g.items.map((item) => (
                        <Line key={item.id} item={item} pick={item.id === pickId} onAdd={add} onZoom={zoom} quiet={g.items.every((i) => !i.orderable)} />
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            ))}
          </div>
        </div>
      )}

      <div className="wrap mt-6">
        <p data-theme="paper" className="menu-card flex items-start gap-3 bg-bg p-5 text-muted">
          <Icon name="info" size={20} className="mt-0.5 shrink-0" />
          <span>
            {m.allergens} {m.stock}
          </span>
        </p>
      </div>

      <DishZoom zoomed={zoomed} onClose={() => setZoomed(null)} onAdd={add} />
    </div>
  );
}

/**
 * A dish as a tile: the picture (tap → details), the name, what is in it, and a price button per size.
 * The first dish of a long card is `big`: two columns wide, its plate lying half on the card and half
 * on the tablecloth, the name as big as its column allows, so every category opens with one thing
 * the eye can hold on to while the page scrolls.
 */
function Tile({ item, i, pick, big = false, onAdd, onZoom }: { item: MenuItem; i: number; pick: boolean; big?: boolean; onAdd: Add; onZoom: Zoom }) {
  const { d, t } = useI18n();
  const desc = t(item.description);
  return (
    <motion.li
      id={item.id}
      className={`flex scroll-mt-44 flex-col rounded-2xl target:shadow-[0_0_0_2px_var(--accent)] ${big ? "min-[350px]:col-span-2 min-[350px]:grid min-[350px]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] min-[350px]:items-center min-[350px]:gap-x-3 md:gap-x-6" : ""} ${item.available ? "" : "opacity-55"}`}
      initial={{ opacity: 0, y: 22 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -4% 0px" }}
      transition={{ duration: 0.5, ease, delay: (i % 2) * 0.05 }}
    >
      <button type="button" onClick={(e) => onZoom(item, e.currentTarget.querySelector<HTMLElement>("[data-pic]"))} aria-label={`${d.menu.details}: ${t(item.name)}`} className={`${item.art?.kind === "pizza" ? "dish-shadow" : "dish-shadow dish-shadow-stand"} mx-auto block aspect-square transition-transform duration-300 ease-[var(--ease-expo)] active:scale-95 md:hover:scale-105 ${big ? "w-[92%] min-[350px]:-ml-[16%] min-[350px]:w-[116%] min-[350px]:max-w-none md:-ml-[12%] md:w-[112%]" : "w-[92%]"}`}>
        <span data-pic className="block h-full w-full">
          <DishThumb item={item} sizes={big ? "(max-width: 767px) 54vw, 420px" : "(max-width: 767px) 42vw, 240px"} className="h-full w-full" />
        </span>
      </button>
      <div className={`flex min-w-0 flex-1 flex-col ${big ? "fit-box" : ""}`}>
        <h3 className={`display mt-2 ${big ? "fit-word !leading-none min-[350px]:mt-0 md:[--fit-max:3.6rem]" : "text-[1.3rem] leading-[1.05] md:text-[1.5rem]"}`} style={big ? ({ "--fit": wordEm(t(item.name)) } as React.CSSProperties) : undefined}>
          {t(item.name)}
        </h3>
        {(pick || item.tags?.length) && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {pick && <span className="chip chip-accent">{d.menu.today}</span>}
            {item.tags?.map((tag) => (
              <span key={tag} className="chip">
                {d.common.tags[tag]}
              </span>
            ))}
          </div>
        )}
        {desc && <p className={`mt-1.5 leading-snug text-muted ${big ? "line-clamp-4 md:text-lg" : "line-clamp-3"}`}>{desc}</p>}
        {!big && (
          <div className="mt-auto flex flex-col gap-1.5 pt-3">
            <Prices item={item} onAdd={onAdd} full />
          </div>
        )}
      </div>
      {/* the big dish keeps its prices under the picture, each as wide as a price of the tiles below */}
      {big && (
        <div className="flex flex-col gap-1.5 pt-3 min-[350px]:col-span-2 min-[350px]:grid min-[350px]:grid-cols-2 min-[350px]:gap-x-2.5 md:gap-x-6">
          <Prices item={item} onAdd={onAdd} full />
        </div>
      )}
    </motion.li>
  );
}

/**
 * A dish (or a drink) as one line of the card: small picture when there is one, name, price.
 * Things served on site only read like a printed menu (name on the left, price on the right);
 * `quiet` leaves out "on site only" when the whole card already says so.
 */
function Line({ item, pick, onAdd, onZoom, quiet = false }: { item: MenuItem; pick: boolean; onAdd: Add; onZoom: Zoom; quiet?: boolean }) {
  const { d, t, money, locale } = useI18n();
  const desc = t(item.description);
  const pic = !!(item.image || item.photo);
  // served on site only, or a topping (picked on the pizza itself): the price is printed, not a button
  const topping = isExtra(item);
  const printed = item.available && (!item.orderable || topping);
  return (
    <li id={item.id} className={`scroll-mt-44 py-3.5 target:rounded-2xl target:px-3 target:shadow-[0_0_0_2px_var(--accent)] ${item.available ? "" : "opacity-55"}`}>
      <div className="flex items-start gap-3.5">
        {pic && (
          <button type="button" onClick={(e) => onZoom(item, e.currentTarget.querySelector<HTMLElement>("[data-pic]"))} aria-label={`${d.menu.details}: ${t(item.name)}`} className="size-14 shrink-0 transition-transform duration-300 active:scale-90">
            <span data-pic className="block h-full w-full">
              <DishThumb item={item} sizes="56px" className="h-full w-full" />
            </span>
          </button>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-4">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="text-[1.12rem] font-semibold leading-snug">{t(item.name)}</h3>
              {pick && <span className="chip chip-accent">{d.menu.today}</span>}
              {item.tags?.map((tag) => (
                <span key={tag} className="chip">
                  {d.common.tags[tag]}
                </span>
              ))}
            </div>
            {printed && (
              <p className="tnum shrink-0 text-right font-semibold leading-snug">
                {(item.variants?.length ? item.variants : [undefined]).map((v) => {
                  const label = sizeLabel(item, v, locale);
                  return (
                    <span key={v?.id ?? "one"} className="block whitespace-nowrap">
                      {label && <span className="font-medium text-muted">{label} · </span>}
                      {money(priceOf(item, v?.id))}
                    </span>
                  );
                })}
              </p>
            )}
          </div>
          {desc && <p className="mt-0.5 leading-snug text-muted">{desc}</p>}
          {printed ? (
            topping ? <p className="mt-0.5 font-medium">{d.order.options.onPizza}</p> : !quiet && <p className="mt-0.5 text-muted">{d.menu.onSite}</p>
          ) : (
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <Prices item={item} onAdd={onAdd} />
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

/** The price of each size as a button that drops the dish into the basket. */
function Prices({ item, onAdd, full = false }: { item: MenuItem; onAdd: Add; full?: boolean }) {
  const { d, t, money, locale } = useI18n();
  const options = useOptions();
  const asks = options.asks(item);
  if (!item.available) return <span className="chip justify-self-start">{d.common.unavailable}</span>;
  return (
    <>
      {(item.variants?.length ? item.variants : [undefined]).map((v) => {
        const label = sizeLabel(item, v, locale);
        return <AddButton key={v?.id ?? "one"} look="price" asks={asks} full={full} itemId={item.id} variantId={v?.id} name={`${t(item.name)}${label ? ` ${label}` : ""}`} label={label} price={money(priceOf(item, v?.id))} onAdd={() => onAdd(item, v?.id)} />;
      })}
    </>
  );
}
