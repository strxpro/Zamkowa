"use client";
/**
 * The switch of the options sheet (options.tsx), in a module of its own so the basket's add
 * (cart-ui.tsx → useAddToCart) can ask it without importing the sheet.
 */
import { createContext, useContext } from "react";
import type { MenuItem } from "@/lib/types";

export type OptionsOpen = {
  item: MenuItem;
  /** the size that was tapped */ variantId?: string;
  qty?: number;
};
export type OptionsApi = {
  /** the toppings, the sides and every dish with a choice (the site layout passes them) */
  items: MenuItem[];
  /** a tap on "add" for this dish opens the sheet instead of adding at once */
  asks: (item: MenuItem) => boolean;
  open: (o: OptionsOpen) => void;
};

export const OptionsCtx = createContext<OptionsApi>({
  items: [],
  asks: () => false,
  open: () => {},
});
export const useOptions = () => useContext(OptionsCtx);
