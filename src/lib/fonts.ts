import { Fraunces, Instrument_Sans } from "next/font/google";

/**
 * Headlines: a soft old-style serif, set in sentence case. One variable family does all of it:
 * the optical-size axis sharpens the big titles and calms the small ones on its own, and the
 * italic is the one accent word of a headline (see globals.css `.display`). The SOFT and WONK
 * axes are left out on purpose: each adds a third to the download.
 */
export const display = Fraunces({
  subsets: ["latin", "latin-ext"],
  style: ["normal", "italic"],
  axes: ["opsz"],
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
