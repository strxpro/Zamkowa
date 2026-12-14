import { Anton, Instrument_Sans } from "next/font/google";

/**
 * Headlines: Anton (SIL Open Font License), a tall, heavy, narrow poster grotesque, always set in
 * capitals (see globals.css `.display`): the lettering of a pizzeria's board and of the signs in the
 * room itself. One weight, no italic: emphasis is a colour, never a slant. lib/fit.ts knows the
 * width of every capital, so a headline can be sized to fill its column before the font has loaded.
 */
export const display = Anton({
  weight: "400",
  subsets: ["latin", "latin-ext"],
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
