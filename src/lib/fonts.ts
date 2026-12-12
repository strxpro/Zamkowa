import { Fraunces, Instrument_Sans } from "next/font/google";

/** Display face: a soft, slightly old-world variable serif. The SOFT and WONK axes are animated (see globals.css `.display`). */
export const fraunces = Fraunces({
  subsets: ["latin", "latin-ext"],
  axes: ["SOFT", "WONK", "opsz"],
  style: ["normal", "italic"],
  variable: "--font-fraunces",
  display: "swap",
});

/** Text and UI. */
export const instrument = Instrument_Sans({
  subsets: ["latin", "latin-ext"],
  variable: "--font-instrument",
  display: "swap",
});
