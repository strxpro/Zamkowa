"use client";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { useCart } from "@/components/order/cart";
import { DishArt, DishThumb } from "@/components/site/dish-art";
import { Stepper } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { fill } from "@/lib/fill";
import { packagingOf, priceOf } from "@/lib/menu";
import type { MenuItem } from "@/lib/types";

export type MenuGroup = { id: string; name: string; note?: string; accent: string; items: MenuItem[] };

const ease = [0.16, 1, 0.3, 1] as const;
/** lower-case, no diacritics: "Sałatka" matches "salatka" */
const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ł/g, "l");

export function MenuView({ groups, pickId }: { groups: MenuGroup[]; pickId?: string }) {
  const { d, t, money, href } = useI18n();
  const m = d.menu;
  const cart = useCart();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(groups[0]?.id ?? "");
  const [open, setOpen] = useState<MenuItem | null>(null);
  const rail = useRef<HTMLDivElement>(null);

  const all = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const found = useMemo(() => {
    const needle = plain(q.trim());
    if (needle.length < 2) return null;
    return all.filter((i) => plain(`${t(i.name)} ${t(i.description)}`).includes(needle));
  }, [q, all, t]);

  // which category is on screen → highlight its chip and keep that chip in view
  useEffect(() => {
    if (found) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id);
      },
      { rootMargin: "-25% 0px -65% 0px" },
    );
    for (const g of groups) {
      const el = document.getElementById(g.id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [groups, found]);
  useEffect(() => {
    const box = rail.current;
    const chip = box?.querySelector<HTMLElement>(`[data-chip="${active}"]`);
    if (!box || !chip) return;
    box.scrollTo({ left: chip.offsetLeft - (box.clientWidth - chip.offsetWidth) / 2, behavior: "smooth" });
  }, [active]);

  const add = (item: MenuItem, variantId?: string, qty = 1) => {
    cart.add(item.id, variantId, qty);
    const v = item.variants?.find((x) => x.id === variantId);
    toast(fill(m.added, { name: `${t(item.name)}${v ? ` · ${t(v.label)}` : ""}` }), { icon: "check" });
  };
  const qtyOf = (itemId: string, variantId?: string) => cart.lines.find((l) => l.itemId === itemId && (l.variantId ?? "") === (variantId ?? ""))?.qty ?? 0;
  const total = cart.lines.reduce((sum, l) => {
    const item = all.find((i) => i.id === l.itemId);
    return item ? sum + priceOf(item, l.variantId) * l.qty : sum;
  }, 0);

  const sample = all.find((i) => i.id === pickId && i.art?.kind === "pizza") ?? all.find((i) => i.art?.kind === "pizza" && i.featured) ?? all[0];

  const row = (item: MenuItem, i: number) => (
    <motion.li key={item.id} id={item.id} className="group/item scroll-mt-40" initial={{ opacity: 0, y: 28 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "0px 0px -6% 0px" }} transition={{ duration: 0.7, ease, delay: (i % 2) * 0.06 }}>
      <div className={`grid grid-cols-[auto_1fr] gap-x-4 rounded-[1.5rem] py-5 md:gap-x-5 md:p-4 [li:target>&]:bg-accent/8 [li:target>&]:px-3 [li:target>&]:shadow-[inset_0_0_0_2px_var(--accent)] ${item.available ? "" : "opacity-55"}`}>
        <button type="button" onClick={() => setOpen(item)} aria-label={`${m.details}: ${t(item.name)}`} className="h-20 w-20 shrink-0 self-start transition-transform duration-700 ease-[var(--ease-expo)] active:scale-95 md:h-28 md:w-28 md:group-hover/item:rotate-12 md:group-hover/item:scale-110">
          <DishThumb item={item} sizes="112px" className="h-full w-full drop-shadow-[0_12px_14px_rgb(26_19_23/0.22)]" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h3 className="display text-[1.5rem] leading-[1.05] md:text-[1.75rem]">
              <button type="button" onClick={() => setOpen(item)} className="text-left">
                {t(item.name)}
              </button>
            </h3>
            {item.id === pickId && <span className="chip chip-accent">{m.today}</span>}
            {item.tags?.map((tag) => (
              <span key={tag} className="chip">
                {d.common.tags[tag]}
              </span>
            ))}
          </div>
          {t(item.description) && <p className="mt-1.5 text-muted">{t(item.description)}</p>}
        </div>
        {/* prices sit under the whole row on phones (two sizes fit side by side), next to the text on wide screens */}
        <div className="col-span-2 mt-3.5 flex flex-wrap items-center gap-2 md:col-span-1 md:col-start-2 md:mt-3">
            {!item.available ? (
              <span className="chip">{d.common.unavailable}</span>
            ) : (
              (item.variants?.length ? item.variants : [undefined]).map((v) => {
                const n = qtyOf(item.id, v?.id);
                const label = v ? t(v.label) : item.size;
                return item.orderable ? (
                  <button key={v?.id ?? "one"} type="button" onClick={() => add(item, v?.id)} className={`relative inline-flex min-h-11 items-center gap-2 rounded-full pl-4 pr-1.5 text-[0.95rem] font-semibold transition-[background-color,color,transform] duration-300 active:scale-95 ${n ? "bg-accent text-on-accent" : "bg-fg/7 hover:bg-fg/12"}`}>
                    {label && <span className="font-medium opacity-75">{label}</span>}
                    <span className="tnum">{money(priceOf(item, v?.id))}</span>
                    <span className={`grid h-8 w-8 place-items-center rounded-full ${n ? "bg-on-accent/20" : "bg-accent text-on-accent"}`}>
                      <AnimatePresence mode="popLayout" initial={false}>
                        {n ? (
                          <motion.span key={n} className="tnum text-sm" initial={{ scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.3, opacity: 0 }} transition={{ type: "spring", stiffness: 500, damping: 24 }}>
                            {n}
                          </motion.span>
                        ) : (
                          <motion.span key="plus" initial={{ scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.3, opacity: 0 }}>
                            <Icon name="plus" size={16} />
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </span>
                  </button>
                ) : (
                  <span key={v?.id ?? "one"} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line px-4 text-[0.95rem] font-semibold">
                    {label && <span className="font-medium text-muted">{label}</span>}
                    <span className="tnum">{money(priceOf(item, v?.id))}</span>
                  </span>
                );
              })
            )}
            {item.available && !item.orderable && <span className="text-sm text-muted">{m.onSite}</span>}
        </div>
      </div>
    </motion.li>
  );

  return (
    <>
      <section data-theme="cream" className="page-top relative overflow-hidden bg-bg pb-8 text-fg md:pb-12">
        <div className="wrap relative">
          <div aria-hidden className="turn-slow pointer-events-none absolute -right-[46vw] -top-6 h-[78vw] w-[78vw] max-w-[34rem] drop-shadow-[0_30px_40px_rgb(26_19_23/0.25)] sm:-right-24 md:right-0 md:h-[30rem] md:w-[30rem]" style={{ maxHeight: "34rem" }}>
            {sample && <DishArt item={sample} className="h-full w-full" />}
          </div>
          <p className="eyebrow relative text-accent">{m.eyebrow}</p>
          <h1 className="display t-hero relative mt-1">{m.title}</h1>
          <p className="lead relative mt-4 max-w-[18ch] text-muted sm:max-w-[30ch]">{m.lead}</p>
          <label className="relative mt-8 block max-w-xl">
            <span className="sr-only">{m.search}</span>
            <Icon name="search" size={20} className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-muted" />
            <input type="search" inputMode="search" enterKeyHint="search" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} placeholder={m.search} className="input !min-h-14 !rounded-full !bg-card !pl-13 !pr-12 text-lg [&::-webkit-search-cancel-button]:hidden" />
            {q && (
              <button type="button" onClick={() => setQ("")} aria-label={m.clear} className="absolute right-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-fg/8">
                <Icon name="x" size={18} />
              </button>
            )}
          </label>
        </div>
      </section>

      {/* category chips: stick under the header, the highlight slides between them */}
      <nav data-theme="cream" aria-label={d.common.nav.menu} className={`sticky top-[var(--header-h)] z-30 bg-bg/90 text-fg shadow-[0_1px_0_var(--line)] backdrop-blur-xl ${found ? "hidden" : ""}`}>
        <div ref={rail} className="no-scrollbar wrap flex gap-1.5 overflow-x-auto py-2.5">
          {groups.map((g) => (
            <a key={g.id} href={`#${g.id}`} data-chip={g.id} onClick={() => setActive(g.id)} className={`relative shrink-0 rounded-full px-4 py-2.5 text-[0.98rem] font-semibold transition-colors duration-300 ${active === g.id ? "text-on-accent" : "text-fg/75 hover:text-fg"}`}>
              {active === g.id && <motion.span layoutId="menu-chip" className="absolute inset-0 rounded-full bg-accent" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
              <span className="relative">{g.name}</span>
            </a>
          ))}
        </div>
      </nav>

      <div data-theme="paper" className="min-h-[60svh] bg-bg pb-24 text-fg md:pb-32">
        {found ? (
          <div className="wrap pt-8">
            <p className="eyebrow text-muted">
              {m.results} · {found.length}
            </p>
            {found.length ? (
              <ul className="mt-2 grid divide-y divide-line md:grid-cols-2 md:gap-x-10 md:divide-y-0">{found.map(row)}</ul>
            ) : (
              <p className="lead mt-6 text-muted">{m.none}</p>
            )}
          </div>
        ) : (
          groups.map((g, gi) => (
            <section key={g.id} id={g.id} className="wrap scroll-mt-[calc(var(--header-h)+3.5rem)] pt-10 md:pt-16">
              <motion.header data-theme={g.accent} className="relative flex min-h-36 items-end overflow-hidden rounded-[2rem] bg-bg p-6 text-fg md:min-h-52 md:p-10" initial={{ clipPath: "inset(0 0 100% 0 round 2rem)" }} whileInView={{ clipPath: "inset(0 0 0% 0 round 2rem)" }} viewport={{ once: true, margin: "0px 0px -10% 0px" }} transition={{ duration: 0.9, ease }}>
                <div className="relative z-10 max-w-[68%] md:max-w-[75%]">
                  <p className="tnum text-sm font-semibold opacity-70">
                    {String(gi + 1).padStart(2, "0")} / {String(groups.length).padStart(2, "0")}
                  </p>
                  <h2 className="display t-1 mt-1">{g.name}</h2>
                  {g.note && <p className="mt-2 max-w-[44ch] text-[0.98rem] opacity-80">{g.note}</p>}
                </div>
                {g.items[0] && (
                  <div aria-hidden className="pointer-events-none absolute -bottom-10 -right-8 h-40 w-40 rotate-12 drop-shadow-[0_18px_22px_rgb(0_0_0/0.3)] md:-bottom-16 md:right-6 md:h-64 md:w-64">
                    <DishArt item={g.items.find((i) => i.featured) ?? g.items[0]} className="h-full w-full" />
                  </div>
                )}
              </motion.header>
              <ul className="mt-2 grid divide-y divide-line md:mt-6 md:grid-cols-2 md:gap-x-10 md:divide-y-0">{g.items.map(row)}</ul>
            </section>
          ))
        )}
        <p className="wrap mt-12 flex items-start gap-3 text-muted">
          <Icon name="info" size={20} className="mt-0.5 shrink-0" />
          {m.allergens}
        </p>
      </div>

      {/* basket shortcut for wide screens (phones have the dock) */}
      <AnimatePresence>
        {cart.ready && cart.count > 0 && (
          <motion.div className="fixed bottom-6 right-6 z-40 hidden md:block" initial={{ y: 90, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 90, opacity: 0 }} transition={{ type: "spring", stiffness: 300, damping: 26 }}>
            <Link href={href("/zamow")} data-theme="ink" className="flex items-center gap-4 rounded-full bg-bg py-2.5 pl-6 pr-2.5 text-fg shadow-[0_24px_50px_-18px_rgb(0_0_0/0.6)]">
              <span className="flex items-center gap-2.5 font-semibold">
                <Icon name="bag" size={20} />
                {m.basket} · {fill(m.pieces, { n: cart.count })}
              </span>
              <span className="tnum font-semibold text-accent">{money(total)}</span>
              <span className="btn btn-sm">
                {m.toOrder}
                <Icon name="arrow" size={18} />
              </span>
            </Link>
          </motion.div>
        )}
      </AnimatePresence>

      <ItemSheet item={open} onClose={() => setOpen(null)} onAdd={add} />
    </>
  );
}

/** Details of one dish: big picture, what is in it, size, how many. */
function ItemSheet({ item, onClose, onAdd }: { item: MenuItem | null; onClose: () => void; onAdd: (item: MenuItem, variantId: string | undefined, qty: number) => void }) {
  const { d, t, money } = useI18n();
  const m = d.menu;
  const [variant, setVariant] = useState<string | undefined>();
  const [qty, setQty] = useState(1);
  // keep showing the last dish while the sheet slides away
  const [shown, setShown] = useState<MenuItem | null>(item);
  useEffect(() => {
    if (!item) return;
    setShown(item);
    setVariant(item.variants?.[0]?.id);
    setQty(1);
  }, [item]);
  const it = item ?? shown;
  if (!it) return null;
  const can = it.available && it.orderable;
  const pack = packagingOf(it, variant);

  return (
    <Sheet
      open={!!item}
      onClose={onClose}
      title={t(it.name)}
      footer={
        can ? (
          <div className="flex items-center gap-3">
            <Stepper value={qty} onChange={setQty} min={1} max={20} />
            <button
              type="button"
              className="btn btn-lg flex-1"
              onClick={() => {
                onAdd(it, variant, qty);
                onClose();
              }}
            >
              {fill(m.addFor, { amount: money(priceOf(it, variant) * qty) })}
            </button>
          </div>
        ) : undefined
      }
    >
      <div data-theme="cream" className="relative mx-auto mt-1 grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-[999px_999px_1.5rem_1.5rem] bg-bg">
        <motion.div key={it.id} className="h-[78%] w-[78%]" initial={{ scale: 0.5, rotate: -40, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 120, damping: 14 }}>
          <DishThumb item={it} className="h-full w-full drop-shadow-[0_24px_28px_rgb(26_19_23/0.3)]" eager />
        </motion.div>
      </div>
      {it.tags?.length ? (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {it.tags.map((tag) => (
            <span key={tag} className="chip">
              {d.common.tags[tag]}
            </span>
          ))}
        </div>
      ) : null}
      {t(it.description) && <p className="mt-4 text-lg">{t(it.description)}</p>}

      {it.variants && it.variants.length > 0 ? (
        <fieldset className="mt-6">
          <legend className="eyebrow text-muted">{m.size}</legend>
          <div className="mt-3 grid gap-2">
            {it.variants.map((v) => {
              const on = v.id === variant;
              return (
                <label key={v.id} className={`flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-2xl px-4 transition-[background-color,box-shadow] duration-300 ${on ? "bg-accent/10 shadow-[inset_0_0_0_2px_var(--accent)]" : "shadow-[inset_0_0_0_1.5px_var(--line)]"}`}>
                  <span className="flex items-center gap-3 font-semibold">
                    <input type="radio" name="variant" className="sr-only" checked={on} onChange={() => setVariant(v.id)} />
                    <span className={`grid h-5 w-5 place-items-center rounded-full border-2 ${on ? "border-accent" : "border-muted/50"}`}>{on && <motion.span layoutId="variant-dot" className="h-2.5 w-2.5 rounded-full bg-accent" />}</span>
                    {t(v.label)}
                  </span>
                  <span className="tnum font-semibold">{money(v.price)}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : (
        <p className="display tnum mt-5 text-[2rem]">
          {money(it.price)} {it.size && <span className="font-sans text-base font-medium text-muted">· {it.size}</span>}
        </p>
      )}

      <p className="mt-5 text-sm text-muted">
        {!it.available ? d.common.unavailable : !it.orderable ? m.onSite : pack > 0 ? fill(m.packaging, { amount: money(pack) }) : ""}
      </p>
      <p className="mt-2 text-sm text-muted">{m.allergens}</p>
    </Sheet>
  );
}
