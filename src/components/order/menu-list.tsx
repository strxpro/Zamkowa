"use client";
/**
 * The menu as an ordering list: one sticky category pill (it opens all categories as a grid),
 * compact rows, sizes as buttons. A size button and its quantity stepper are one pill
 * (add-button.tsx, the "stepper" look).
 */
import { LayoutGroup } from "motion/react";
import { useI18n } from "@/components/i18n";
import { CatBar, useActiveCat, type Cat } from "@/components/menu/cat-bar";
import { sizeLabel } from "@/lib/menu";
import type { MenuItem, MenuVariant } from "@/lib/types";
import { AddButton } from "./add-button";
import { LineThumb } from "./basket";
import { useAddToCart } from "./cart-ui";
import { HalfTeaser } from "./half-teaser";
import { useOptions } from "./options-ctx";
import { isExtra } from "./pricing";

export type MenuGroup = { id: string; name: string; items: MenuItem[] };

const anchor = (id: string) => `kat-${id}`;

export function MenuList({ groups, locked }: { groups: MenuGroup[]; /** nothing can be ordered right now (paused) */ locked?: boolean }) {
  const { d } = useI18n();
  const { active, jump } = useActiveCat(
    groups.map((g) => g.id),
    anchor,
  );
  // a category is pictured by its stock cut-out, else by one of its dishes
  const cats: Cat[] = groups.map((g) => ({ id: g.id, name: g.name, count: g.items.length, src: g.items.find((i) => i.image)?.image }));

  return (
    <div>
      <CatBar cats={cats} active={active} onPick={jump} />

      {groups.map((g) => (
        <section key={g.id} id={anchor(g.id)} className="scroll-mt-[calc(var(--header-h)+4.25rem)] pt-9 first:pt-7" aria-labelledby={`${anchor(g.id)}-h`}>
          <h3 id={`${anchor(g.id)}-h`} className="display t-3">
            {g.name}
          </h3>
          {/* a pizza of two halves is ordered from here too */}
          {g.id === "pizza" && !locked && <HalfTeaser items={g.items} look="row" className="mt-2" />}
          <ul className={g.id === "pizza" && !locked ? "" : "mt-2"}>
            {g.items.map((item) => (
              <Row key={item.id} item={item} locked={locked} />
            ))}
          </ul>
        </section>
      ))}
      <p className="mt-8 text-sm text-muted">{d.order.menu.onlyHere}</p>
    </div>
  );
}

function Row({ item, locked }: { item: MenuItem; locked?: boolean }) {
  const { d, t } = useI18n();
  // a topping is picked on the pizza itself (the options sheet): here it only shows what it costs
  const topping = isExtra(item);
  const off = !item.available;
  const desc = t(item.description);
  const variants: (MenuVariant | undefined)[] = item.variants?.length ? item.variants : [undefined];
  return (
    <li className={`grid grid-cols-[3.5rem_1fr] gap-x-3.5 border-b border-line py-4 last:border-0 ${off ? "opacity-55" : ""}`}>
      <div className={`size-14 ${off ? "grayscale" : ""}`}>
        <LineThumb thumb={item} size={56} />
      </div>
      <div className="min-w-0">
        <p className="text-[1.08rem] font-semibold leading-snug">{t(item.name)}</p>
        {desc && <p className="mt-0.5 line-clamp-2 text-[0.95rem] leading-snug text-muted">{desc}</p>}
        {topping && <p className="mt-0.5 font-medium">{d.order.options.onPizza}</p>}
      </div>
      <div className="col-span-2 mt-3 flex flex-wrap items-center gap-2 sm:col-span-1 sm:col-start-2">
        {off ? (
          <span className="chip">{d.common.unavailable}</span>
        ) : (
          <LayoutGroup id={item.id}>
            {variants.map((v) => (
              <AddPill key={v?.id ?? "one"} item={item} variant={v} locked={locked || topping} />
            ))}
          </LayoutGroup>
        )}
      </div>
    </li>
  );
}

/** "ø 30 cm · 32 zł (+)" → "(−) 2 (+) ø 30 cm · 32 zł": the shared add button in its stepper look. */
function AddPill({ item, variant, locked }: { item: MenuItem; variant?: MenuVariant; locked?: boolean }) {
  const { t, money, locale } = useI18n();
  const add = useAddToCart();
  const options = useOptions();
  const label = sizeLabel(item, variant, locale);
  const price = variant?.price ?? item.price;

  if (locked)
    return (
      <span className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line px-4 font-semibold">
        {label && <span className="font-medium text-muted">{label}</span>}
        <span className="tnum">{money(price)}</span>
      </span>
    );

  return <AddButton look="stepper" asks={options.asks(item)} itemId={item.id} variantId={variant?.id} name={`${t(item.name)}${label ? ` ${label}` : ""}`} label={label} price={money(price)} onAdd={() => add(item, variant?.id)} />;
}
