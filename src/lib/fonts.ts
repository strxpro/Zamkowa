import { Bricolage_Grotesque, Instrument_Sans, Pacifico } from "next/font/google";

/**
 * Headlines: a heavy variable grotesque. Its width axis is what "paints" the big titles on the
 * wall (condensed capitals) and what swells when a headline is hovered (see globals.css `.display`).
 */
export const display = Bricolage_Grotesque({
  subsets: ["latin", "latin-ext"],
  axes: ["opsz", "wdth"],
  variable: "--font-display-face",
  display: "swap",
});

/** The neon hand: one word per headline, echoing the script of the logo. */
export const script = Pacifico({
  subsets: ["latin", "latin-ext"],
  weight: "400",
  variable: "--font-script-face",
  display: "swap",
});

/** Text and UI. */
export const instrument = Instrument_Sans({
  subsets: ["latin", "latin-ext"],
  variable: "--font-instrument",
  display: "swap",
});

/** class names for <html>: makes the three font variables available to the stylesheet */
export const fontVars = `${display.variable} ${script.variable} ${instrument.variable}`;
