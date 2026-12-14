"use client";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "@/components/i18n";
import { AddButton } from "@/components/order/add-button";
import { useHalfBuilder } from "@/components/order/half-builder";
import { OptionsForm } from "@/components/order/options";
import { useOptions } from "@/components/order/options-ctx";
import { canHalve } from "@/components/order/pricing";
import { DishThumb } from "@/components/site/dish-art";
import { DishApart, DishHop, PizzaApart } from "@/components/site/explode";
import { Segmented, Stepper } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { useMorph, useOverlay } from "@/components/ui/morph";
import { fill } from "@/lib/fill";
import { packagingOf, sizeLabel, sizeText } from "@/lib/menu";
import { dishLayers, pizzaLayers } from "@/lib/parts";
import { isCutout } from "@/lib/photos";
import type { MenuItem } from "@/lib/types";

export type Zoomed = { item: MenuItem; /** the small picture that was tapped */ from: HTMLElement | null };

const SIZES = "(max-width: 640px) 74vw, 320px";

/** A picture of the thumbnail that was tapped, as it is shown there. It is loaded already, so it can be drawn at once. */
type Still = { src: string; fit: CSSProperties["objectFit"]; radius: string };
function stills(from: HTMLElement | null): Still[] {
  if (!from) return [];
  return Array.from(from.querySelectorAll("img"))
    .filter((im) => im.complete && im.naturalWidth > 0)
    .map((im) => {
      const cs = getComputedStyle(im);
      return { src: im.currentSrc || im.src, fit: cs.objectFit as CSSProperties["objectFit"], radius: cs.borderRadius };
    });
}

/**
 * One dish, big: its picture flies out of the list into the middle of the screen (and back),
 * under it what is in it, the sizes and "add to order". When a dish has both a photograph and
 * a 3D picture, a switch shows either.
 *
 * Every size has its own − / + ("2 large and 1 small" is one tap on the main button, which says
 * how many pieces and what they cost together); the first size starts at one. A pizza also offers
 * the way to a half-and-half with another one (components/order/half-builder.tsx).
 *
 * The 3D picture answers a tap (components/site/explode.tsx): a pizza is drawn from its separate
 * layers and comes apart into them, once by itself after the sheet has opened and then on every
 * tap; so does any other dish that was rendered in parts (a burger, a plate of pasta, a glass);
 * a dish that is one render is picked up and put back. A photograph does nothing. The
 * picture flies in as the thumbnail's own picture and changes into the big one when that is
 * decoded (and back when the sheet closes), so nothing is blank or pops on the way.
 */
export function DishZoom({ zoomed, onClose, onAdd }: { zoomed: Zoomed | null; onClose: () => void; onAdd: (item: MenuItem, variantId: string | undefined, qty: number) => void }) {
  const { d, t, money, locale } = useI18n();
  const m = d.menu;
  const item = zoomed?.item ?? null;
  const half = useHalfBuilder();
  const options = useOptions();
  /** pieces per size (variant id; "" for a dish that comes in one size) */
  const [qtys, setQtys] = useState<Record<string, number>>({});
  const [view, setView] = useState<"auto" | "render">("auto");
  const [leaving, setLeaving] = useState(false);
  const { target, back } = useMorph<HTMLDivElement>(!!item, zoomed?.from ?? null);
  const layers = useMemo(() => pizzaLayers(item?.art), [item]);
  const parts = useMemo(() => dishLayers(item), [item]);
  const cover = useMemo(() => stills(zoomed?.from ?? null), [zoomed]);
  /** the picture (dish and view) whose own files are decoded; a 3D file that did not load */
  const [shown, setShown] = useState<string | null>(null);
  const [broken, setBroken] = useState<string | null>(null);

  useEffect(() => {
    setShown(null);
    if (!item) return;
    setQtys({ [item.variants?.[0]?.id ?? ""]: 1 });
    setView("auto");
    setLeaving(false);
  }, [item]);

  const close = useCallback(async () => {
    setLeaving(true);
    await back();
    onClose();
  }, [back, onClose]);
  useOverlay(!!item, close);

  if (typeof document === "undefined") return null;
  const can = !!item && item.available && item.orderable;
  // what is chosen: a line per size with at least one piece
  const sized = !!item?.variants?.length;
  const chosen = !item ? [] : sized ? item.variants!.flatMap((v) => ((qtys[v.id] ?? 0) > 0 ? [{ id: v.id as string | undefined, qty: qtys[v.id], price: v.price }] : [])) : [{ id: undefined as string | undefined, qty: qtys[""] ?? 1, price: item.price }];
  const pieces = chosen.reduce((n, c) => n + c.qty, 0);
  const sum = chosen.reduce((n, c) => n + c.price * c.qty, 0);
  // the packaging of what is chosen; with nothing chosen yet, of one piece
  const pack = !item ? 0 : pieces ? chosen.reduce((n, c) => n + packagingOf(item, c.id) * c.qty, 0) : packagingOf(item);
  const setQty = (id: string, v: number) => setQtys((q) => ({ ...q, [id]: v }));
  const halves = can && half.enabled && canHalve(item);
  // a pizza asks its size and toppings, a sauce which one: the same form as the options sheet stands here in place of the sizes
  const asks = can && options.asks(item);
  const both = !!item?.photo && (!!item.image || !!layers);
  // what the sheet shows: a pizza from its layers, a 3D render that comes apart into its parts, one 3D render, or a plain picture (a photograph, a drawing)
  const pic = !item || (view === "auto" && item.photo) ? "plain" : layers && layers.length > 1 ? "apart" : item.image && isCutout(item.image) && broken !== item.image ? (parts ? "parts" : "hop") : "plain";
  const key = item ? `${item.id}:${view}` : "";
  const halfButton = halves ? (
    <button
      type="button"
      onClick={async () => {
        // the dish flies back to the list first: only one layer is open at a time
        await close();
        half.open({ a: item.id, variantId: item.variants?.[0]?.id });
      }}
      className="-ml-1 mt-2 inline-flex min-h-11 items-center gap-2 rounded-full px-1 text-left font-semibold leading-tight text-accent"
    >
      <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full border-2 border-current text-[0.8rem] leading-none">
        ½
      </span>
      {d.order.half.withOther}
    </button>
  ) : null;
  const covered = leaving || shown !== key;

  return createPortal(
    <AnimatePresence>
      {item && (
        <div className="fixed inset-0 z-[100]" role="dialog" aria-modal="true" aria-label={t(item.name)} data-lenis-prevent>
          <motion.button type="button" aria-label={d.common.cta.close} className="absolute inset-0 cursor-default bg-ink/93" initial={{ opacity: 0 }} animate={{ opacity: leaving ? 0 : 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} onClick={close} />
          <div className="absolute inset-0 overflow-y-auto overflow-x-hidden overscroll-contain">
            <div className="pointer-events-none mx-auto flex min-h-full w-full max-w-xl flex-col justify-end px-0 pt-[calc(env(safe-area-inset-top,0px)+3.5rem)] sm:justify-center sm:px-6 sm:pb-8">
              <div ref={target} className="pointer-events-auto relative z-10 mx-auto -mb-[5.5rem] aspect-square w-[min(74vw,34svh,20rem)] will-change-transform">
                {pic === "apart" && layers ? (
                  <PizzaApart key={key} layers={layers} sizes={SIZES} frozen={leaving} onReady={() => setShown(key)} />
                ) : pic === "parts" && parts ? (
                  <DishApart key={key} parts={parts} sizes={SIZES} frozen={leaving} onReady={() => setShown(key)} onFail={() => setBroken(item.image ?? null)} />
                ) : pic === "hop" && item.image ? (
                  <DishHop key={key} src={item.image} sizes={SIZES} frozen={leaving} onReady={() => setShown(key)} onFail={() => setBroken(item.image ?? null)} />
                ) : (
                  <DishThumb key={view} item={item} view={view} eager sizes={SIZES} className="h-full w-full drop-shadow-[10px_22px_20px_rgb(10_5_5/0.5)]" />
                )}
                {pic !== "plain" && cover.length > 0 && (
                  <span aria-hidden className={`pointer-events-none absolute inset-0 transition-opacity ${covered ? "duration-150" : "opacity-0 duration-200"}`}>
                    {cover.map((c) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={c.src} src={c.src} alt="" decoding="sync" draggable={false} className="absolute inset-0 h-full w-full" style={{ objectFit: c.fit, borderRadius: c.radius }} />
                    ))}
                  </span>
                )}
              </div>
              <motion.div data-theme="paper" className="wall nest pointer-events-auto relative rounded-t-[var(--r-out)] px-5 [--inset:1.25rem] [--r-out:var(--r-xl)] sm:[--inset:2rem] pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] pt-[6.5rem] text-fg sm:rounded-[var(--r-out)] sm:px-8 sm:pb-8" initial={{ opacity: 0, y: 60 }} animate={{ opacity: leaving ? 0 : 1, y: leaving ? 30 : 0 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 300, damping: 32 }}>
                {both && (
                  <div className="mb-4 flex justify-center">
                    <Segmented value={view} onChange={setView} options={[{ value: "auto", label: m.photo }, { value: "render", label: m.render }]} />
                  </div>
                )}
                <h2 className="display t-2">{t(item.name)}</h2>
                {item.tags?.length ? (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {item.tags.map((tag) => (
                      <span key={tag} className="chip">
                        {d.common.tags[tag]}
                      </span>
                    ))}
                  </div>
                ) : null}
                {t(item.description) && <p className="mt-3 text-lg">{t(item.description)}</p>}

                {asks ? (
                  <>
                    <p className="mt-4 text-muted">{pack > 0 ? fill(m.packaging, { amount: money(pack) }) : ""}</p>
                    <p className="mt-1.5 text-muted">{m.allergens}</p>
                    <div className="mt-5">
                      <OptionsForm key={item.id} item={item} picture={false} stick="zoom" onDone={() => void close()} aside={halfButton} />
                    </div>
                  </>
                ) : item.variants && item.variants.length > 0 ? (
                  <fieldset className="mt-5">
                    <legend className="eyebrow text-muted">{m.size}</legend>
                    <div className="mt-3 grid gap-2">
                      {item.variants.map((v) => {
                        const n = qtys[v.id] ?? 0;
                        const size = sizeLabel(item, v, locale) ?? "";
                        const name = `${t(item.name)} ${size}`;
                        return (
                          <div key={v.id} className={`flex min-h-16 items-center justify-between gap-3 rounded-[var(--r-in)] py-1.5 pl-4 pr-2 transition-[background-color,box-shadow] duration-200 ${n > 0 ? "bg-accent/10 shadow-[inset_0_0_0_2px_var(--accent)]" : "shadow-[inset_0_0_0_1.5px_var(--line)]"}`}>
                            <p className="min-w-0 font-semibold leading-tight">
                              <span className="block [overflow-wrap:anywhere]">{size}</span>
                              <span className="tnum block font-medium text-muted">{money(v.price)}</span>
                            </p>
                            {can && <Stepper value={n} onChange={(q) => setQty(v.id, q)} min={0} max={20} labels={{ less: `${d.order.basket.less}: ${name}`, more: `${d.order.basket.more}: ${name}` }} />}
                          </div>
                        );
                      })}
                    </div>
                    {halfButton}
                  </fieldset>
                ) : (
                  <p className="display tnum mt-4 text-[2rem]">
                    {money(item.price)} {item.size && <span className="font-sans text-base font-medium text-muted">· {sizeText(item.size, locale)}</span>}
                  </p>
                )}

                {!asks && (
                  <>
                    <p className="mt-4 text-muted">{!item.available ? d.common.unavailable : !item.orderable ? m.onSite : pack > 0 ? fill(m.packaging, { amount: money(pack) }) : ""}</p>
                    <p className="mt-1.5 text-muted">{m.allergens}</p>
                  </>
                )}

                {can && !asks && (
                  // a dish in one size: the number stands beside the button, which names the price (and keeps the width of a
                  // three-digit one); where its words do not fit beside the number, the button takes a row of its own
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                    {!sized && <Stepper value={qtys[""] ?? 1} onChange={(q) => setQty("", q)} min={1} max={20} labels={{ less: `${d.order.basket.less}: ${t(item.name)}`, more: `${d.order.basket.more}: ${t(item.name)}` }} />}
                    {/* one tap adds every chosen size; the button says "Dodano" for a moment, then the dish flies back to its place */}
                    <AddButton
                      look="cta"
                      whole
                      itemId={item.id}
                      name={t(item.name)}
                      disabled={pieces === 0}
                      text={pieces === 0 ? m.addNone : fill(sized && pieces > 1 ? m.addMany : m.addFor, { n: pieces, amount: money(sum) })}
                      widest={sized ? undefined : fill(m.addFor, { amount: money(88800) })}
                      onAdd={() => chosen.forEach((c) => onAdd(item, c.id, c.qty))}
                      onDone={() => void close()}
                      className={sized ? "max-w-full" : "min-w-max !px-5"}
                    />
                  </div>
                )}
              </motion.div>
            </div>
          </div>
          <motion.button type="button" onClick={close} aria-label={d.common.cta.close} className="absolute right-4 top-[calc(env(safe-area-inset-top,0px)+0.75rem)] z-20 grid size-11 place-items-center rounded-full bg-paper text-ink shadow-lg" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: leaving ? 0 : 1, scale: 1 }} exit={{ opacity: 0 }}>
            <Icon name="x" size={20} />
          </motion.button>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
