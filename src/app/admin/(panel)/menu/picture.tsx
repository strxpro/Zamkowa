"use client";
/**
 * How a dish is pictured on the site: a real photograph (it wins when there is one), or a 3D
 * picture. For a pizza the 3D picture is put together here from ingredients: pick the sauce and
 * the toppings, the preview stacks the rendered layers at once. Other dishes pick a ready render.
 */
import { getImageProps } from "next/image";
import { useRef, useState } from "react";
import { PizzaStack } from "@/components/site/dish-art";
import { Segmented } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { BASE_NAMES, MAX_TOPPINGS, PIZZA_BASES, PIZZA_TOPPINGS, TOPPING_NAMES, partSrc, pizzaStack } from "@/lib/parts";
import type { DishArt } from "@/lib/types";
import renders from "../../../../../public/media/3d/manifest.json";
import { GroupLabel } from "../form-kit";

export type Picture = { photo: string; image: string; art: DishArt | null };

/** ready 3D pictures a dish other than pizza can use (whole pizzas are listed too: a copy of a classic may keep its render) */
const READY = renders.files.map((f) => f.file).filter((f) => !f.startsWith("seq/") && !f.startsWith("parts/") && !/^(castle|hero-pizza)\./.test(f));
const readyName = (file: string) => file.replace(/\.webp$/, "").replace(/^(pizza|burger)\//, "").replace(/[-_]/g, " ");

const small = (src: string, px: number) => getImageProps({ src, alt: "", width: px * 2, height: px * 2, sizes: `${px}px` }).props;

export function PictureField({ value, onChange, pizza, uploading, disabled, onUpload }: { value: Picture; onChange: (patch: Partial<Picture>) => void; /** this dish is a pizza: offer the ingredient builder */ pizza: boolean; uploading: boolean; disabled: boolean; onUpload: (file: File | undefined) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<"photo" | "3d">(value.photo || !pizza ? "photo" : "3d");
  const [all, setAll] = useState(false);

  const art: DishArt = value.art?.kind === "pizza" ? value.art : { kind: "pizza", base: "tomato", toppings: [] };
  const tops = art.toppings ?? [];
  const stack = pizza ? pizzaStack(art) : null;
  // changing the recipe drops the ready render: from now on the picture is the stack of layers
  const setArt = (patch: Partial<DishArt>) => onChange({ art: { ...art, ...patch }, image: "" });
  const toggle = (key: string) => setArt({ toppings: tops.includes(key) ? tops.filter((k) => k !== key) : tops.length < MAX_TOPPINGS ? [...tops, key] : tops });
  const picks = pizza ? READY.filter((f) => f.startsWith("pizza/")) : READY.filter((f) => !f.startsWith("pizza/"));

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <div className="relative size-28 shrink-0 overflow-hidden rounded-3xl bg-fg/6">
          {uploading ? (
            <div className="skeleton size-full !rounded-none" />
          ) : tab === "photo" && value.photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value.photo} alt="" className="size-full object-cover" />
          ) : tab === "3d" && value.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value.image} alt="" className="size-full object-contain p-1" />
          ) : tab === "3d" && stack ? (
            <PizzaStack files={stack} sizes="112px" className="size-full p-1" eager />
          ) : (
            <span className="grid size-full place-items-center text-muted">
              <Icon name="image" size={34} />
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-col items-start gap-2">
          <GroupLabel>Jak pokazać to danie</GroupLabel>
          <Segmented
            size="sm"
            value={tab}
            onChange={setTab}
            options={[
              { value: "photo", label: "Zdjęcie" },
              { value: "3d", label: "Grafika 3D" },
            ]}
          />
          <p className="text-sm text-muted">{tab === "photo" ? "Gdy jest zdjęcie, to ono pokazuje się w menu. Grafikę 3D gość zobaczy po przełączeniu." : pizza ? "Wybierz sos i składniki — pizza złoży się sama." : "Wybierz gotową grafikę."}</p>
        </div>
      </div>

      {tab === "photo" ? (
        <div className="flex flex-wrap items-center gap-2">
          <input ref={file} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => onUpload(e.target.files?.[0])} />
          <button type="button" className="btn btn-soft btn-sm" onClick={() => file.current?.click()} disabled={disabled}>
            <Icon name="camera" size={18} /> {value.photo ? "Zmień zdjęcie" : "Dodaj zdjęcie"}
          </button>
          {value.photo && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange({ photo: "" })} disabled={disabled}>
              <Icon name="trash" size={16} /> Usuń zdjęcie
            </button>
          )}
          <p className="w-full text-sm text-muted">Z aparatu albo z galerii telefonu.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {pizza && stack && (
            <>
              <div>
                <p className="mb-2 text-sm font-semibold text-muted">Spód</p>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Spód">
                  {PIZZA_BASES.map((key) => {
                    const on = (art.base ?? "tomato") === key;
                    return (
                      <button key={key} type="button" role="radio" aria-checked={on} onClick={() => setArt({ base: key as DishArt["base"] })} className={`inline-flex min-h-11 items-center gap-2 rounded-full py-1 pl-1.5 pr-3.5 font-semibold transition-colors ${on ? "bg-accent text-on-accent" : "bg-fg/7"}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img {...small(partSrc(`base-${key}`), 32)} alt="" loading="lazy" className="size-8 object-contain" />
                        {BASE_NAMES[key] ?? key}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                {/* stays in view while the list scrolls, so every tap shows on the pizza */}
                <div className="sticky top-0 z-10 mb-2 flex items-center justify-between gap-3 bg-bg py-2">
                  <p className="text-sm font-semibold text-muted">
                    Składniki · {tops.length}/{MAX_TOPPINGS} <span className="font-normal">(układają się w kolejności wybierania)</span>
                  </p>
                  <PizzaStack files={stack} size={64} sizes="64px" className="shrink-0" eager />
                </div>
                <div className="flex flex-wrap gap-2">
                  {PIZZA_TOPPINGS.map((key) => {
                    const at = tops.indexOf(key);
                    const on = at >= 0;
                    return (
                      <button key={key} type="button" aria-pressed={on} onClick={() => toggle(key)} disabled={!on && tops.length >= MAX_TOPPINGS} className={`inline-flex min-h-11 items-center gap-1.5 rounded-full py-1 pl-1.5 pr-3.5 font-semibold transition-colors disabled:opacity-40 ${on ? "bg-accent text-on-accent" : "bg-fg/7"}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img {...small(partSrc(`top-${key}`), 32)} alt="" loading="lazy" className={`size-8 rounded-full object-cover ${on ? "bg-on-accent/20" : "bg-fg/8"}`} />
                        {TOPPING_NAMES[key] ?? key.replace(/_/g, " ")}
                        {on && <span className="tnum grid size-5 place-items-center rounded-full bg-on-accent text-xs text-accent">{at + 1}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {picks.length > 0 && (
            <div>
              <button type="button" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-muted hover:text-fg" onClick={() => setAll((v) => !v)} aria-expanded={all || !pizza}>
                <Icon name="chevronDown" size={16} className={`transition-transform ${all || !pizza ? "rotate-180" : ""}`} />
                {pizza ? "Albo gotowa grafika jednej z naszych pizz" : "Gotowe grafiki"}
              </button>
              {(all || !pizza) && (
                <div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-6">
                  {picks.map((f) => {
                    const src = `/media/3d/${f}`;
                    const on = value.image === src;
                    return (
                      <button key={f} type="button" aria-pressed={on} title={readyName(f)} onClick={() => onChange({ image: on ? "" : src })} className={`aspect-square rounded-2xl p-1 transition-colors ${on ? "bg-accent/15 shadow-[inset_0_0_0_2px_var(--accent)]" : "bg-fg/6"}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img {...small(src, 64)} alt={readyName(f)} loading="lazy" className="size-full object-contain" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
