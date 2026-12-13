"use client";
/**
 * The way into the half-and-half builder from a list of pizzas: a pizza of two real halves, the
 * name, one sentence. `card` stands at the start of the pizza card of the menu, `row` at the start
 * of the pizzas on the ordering list. Shows nothing while half-and-half is switched off or fewer
 * than two pizzas can be a half.
 */
import { useMemo } from "react";
import { useI18n } from "@/components/i18n";
import { Icon } from "@/components/ui/icon";
import type { MenuItem } from "@/lib/types";
import { useHalfBuilder } from "./half-builder";
import { halvable } from "./half-menu";
import { HalfPizza } from "./half-pizza";

export function HalfTeaser({ items, look, className = "" }: { /** the pizzas of the list */ items: MenuItem[]; look: "card" | "row"; className?: string }) {
  const { d } = useI18n();
  const h = d.order.half;
  const half = useHalfBuilder();
  // two pizzas that do not look alike: the first one and one a few places down the list
  const pair = useMemo(() => {
    const pizzas = halvable(items);
    return pizzas.length >= 2 ? ([pizzas[0], pizzas[Math.min(3, pizzas.length - 1)]] as const) : null;
  }, [items]);
  if (!half.enabled || !pair) return null;
  const card = look === "card";
  return (
    <button type="button" onClick={() => half.open()} className={`group flex w-full items-center text-left transition-transform duration-300 ease-[var(--ease-expo)] active:scale-[0.98] ${card ? "gap-3 rounded-2xl bg-accent/8 p-3 pr-4 shadow-[inset_0_0_0_1.5px_var(--line)] min-[380px]:gap-4 md:gap-6 md:p-4 md:pr-6" : "gap-3.5 border-b border-line py-4"} ${className}`}>
      <HalfPizza left={pair[0]} right={pair[1]} sizes={card ? "(max-width: 767px) 96px, 128px" : "56px"} className={`shrink-0 ${card ? "w-20 min-[380px]:w-24 md:w-32" : "w-14"}`} />
      <span className="min-w-0 flex-1">
        <span className={card ? "display t-3 block" : "block text-[1.08rem] font-semibold leading-snug"}>{h.title}</span>
        <span className={`block leading-snug text-muted ${card ? "mt-1" : "mt-0.5"}`}>{h.teaser}</span>
      </span>
      <span aria-hidden className={`grid size-11 shrink-0 place-items-center rounded-full bg-accent text-on-accent transition-transform duration-300 ease-[var(--ease-expo)] group-hover:translate-x-1 ${card ? "max-[379px]:hidden" : ""}`}>
        <Icon name="arrow" size={18} />
      </span>
    </button>
  );
}
