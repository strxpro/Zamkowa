import { Bricolage_Grotesque, Instrument_Sans } from "next/font/google";

/**
 * Headlines: a heavy grotesque with ink traps and a hand-cut feel, set in sentence case. One variable
 * file: the weight is 800 everywhere and the optical size is held at its largest value whatever the
 * size on screen (see globals.css `.display`), so a letter is always the same width in em, which
 * lib/fit.ts counts on. The face has no italic: emphasis is a colour, never a slant.
 */
export const display = Bricolage_Grotesque({
  subsets: ["latin", "latin-ext"],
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
