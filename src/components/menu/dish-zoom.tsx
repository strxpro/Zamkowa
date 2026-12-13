"use client";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "@/components/i18n";
import { AddButton } from "@/components/order/add-button";
import { DishThumb } from "@/components/site/dish-art";
import { DishApart, DishHop, PizzaApart } from "@/components/site/explode";
import { Segmented, Stepper } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { useMorph, useOverlay } from "@/components/ui/morph";
import { fill } from "@/lib/fill";
import { packagingOf, priceOf } from "@/lib/menu";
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
 * The 3D picture answers a tap (components/site/explode.tsx): a pizza is drawn from its separate
 * layers and comes apart into them, once by itself after the sheet has opened and then on every
 * tap; so does any other dish that was rendered in parts (a burger, a plate of pasta, a glass);
 * a dish that is one render is picked up and put back. A photograph does nothing. The
 * picture flies in as the thumbnail's own picture and changes into the big one when that is
 * decoded (and back when the sheet closes), so nothing is blank or pops on the way.
 */
export function DishZoom({ zoomed, onClose, onAdd }: { zoomed: Zoomed | null; onClose: () => void; onAdd: (item: MenuItem, variantId: string | undefined, qty: number) => void }) {
  const { d, t, money } = useI18n();
  const m = d.menu;
  const item = zoomed?.item ?? null;
  const [variant, setVariant] = useState<string | undefined>();
  const [qty, setQty] = useState(1);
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
    setVariant(item.variants?.[0]?.id);
    setQty(1);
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
  const pack = item ? packagingOf(item, variant) : 0;
  const both = !!item?.photo && (!!item.image || !!layers);
  // what the sheet shows: a pizza from its layers, a 3D render that comes apart into its parts, one 3D render, or a plain picture (a photograph, a drawing)
  const pic = !item || (view === "auto" && item.photo) ? "plain" : layers && layers.length > 1 ? "apart" : item.image && isCutout(item.image) && broken !== item.image ? (parts ? "parts" : "hop") : "plain";
  const key = item ? `${item.id}:${view}` : "";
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
              <motion.div data-theme="paper" className="wall pointer-events-auto relative rounded-t-[2rem] px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] pt-[6.5rem] text-fg sm:rounded-[2rem] sm:px-8 sm:pb-8" initial={{ opacity: 0, y: 60 }} animate={{ opacity: leaving ? 0 : 1, y: leaving ? 30 : 0 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 300, damping: 32 }}>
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

                {item.variants && item.variants.length > 0 ? (
                  <fieldset className="mt-5">
                    <legend className="eyebrow text-muted">{m.size}</legend>
                    <div className="mt-3 grid gap-2">
                      {item.variants.map((v) => {
                        const on = v.id === variant;
                        return (
                          <label key={v.id} className={`flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-2xl px-4 transition-[background-color,box-shadow] duration-200 ${on ? "bg-accent/10 shadow-[inset_0_0_0_2px_var(--accent)]" : "shadow-[inset_0_0_0_1.5px_var(--line)]"}`}>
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
                  <p className="display tnum mt-4 text-[2rem]">
                    {money(item.price)} {item.size && <span className="font-sans text-base font-medium text-muted">· {item.size}</span>}
                  </p>
                )}

                <p className="mt-4 text-sm text-muted">{!item.available ? d.common.unavailable : !item.orderable ? m.onSite : pack > 0 ? fill(m.packaging, { amount: money(pack) }) : ""}</p>
                <p className="mt-1.5 text-sm text-muted">{m.allergens}</p>

                {can && (
                  <div className="mt-5 flex items-center gap-3">
                    <Stepper value={qty} onChange={setQty} min={1} max={20} />
                    {/* the button says "Dodano" for a moment, then the dish flies back to its place */}
                    <AddButton look="cta" itemId={item.id} variantId={variant} name={t(item.name)} text={fill(m.addFor, { amount: money(priceOf(item, variant) * qty) })} onAdd={() => onAdd(item, variant, qty)} onDone={() => void close()} />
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
