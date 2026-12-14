"use client";
import { createContext, useContext } from "react";

/**
 * What the rest of the site may ask of the mascot. The provider (components/mascot/) fills it in;
 * without one every call does nothing, so a form can call it whether the mascot is on the page or not.
 */
export type MascotApi = {
  /**
   * A field the guest has to fill was left empty or is wrong. The mascot pops up next to `el`
   * (or in the middle of the screen) and says so with a joke; `what` is the field's own label,
   * already in the guest's language ("Telefon", "Adres").
   */
  forgot: (what: string, el?: HTMLElement | null) => void;
};

const quiet: MascotApi = { forgot: () => {} };

export const MascotContext = createContext<MascotApi>(quiet);

export const useMascot = () => useContext(MascotContext);
