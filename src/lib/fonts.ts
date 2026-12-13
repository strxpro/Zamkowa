import { Fraunces, Instrument_Sans } from "next/font/google";

/**
 * Headlines: a soft old-style serif, set in sentence case, heavy and round. One variable family
 * does all of it: the SOFT axis rounds every corner and terminal, and the optical size is held at
 * a low value so the strokes stay thick and even at any size (see globals.css `.display`); the
 * italic is kept for the few places that ask for it. The WONK axis is left out: it is not used.
 */
export const display = Fraunces({
  subsets: ["latin", "latin-ext"],
  style: ["normal", "italic"],
  axes: ["opsz", "SOFT"],
  variable: "--font-display-face",
  display: "swap",
});

/** Text and UI. */
export const instrument = Instrument_Sans({
  subsets: ["latin", "latin-ext"],
  variable: "--font-instrument",
  display: "swap",
});

/** class names for <html>: makes the font variables available to the stylesheet */
export const fontVars = `${display.variable} ${instrument.variable}`;
