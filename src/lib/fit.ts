/**
 * Width of a line of display type in em, from the real advances of the headline face (Fraunces at
 * its display weight, measured once in the browser). It lets a headline be sized so that its widest
 * line fills the column: on the server, before a font has loaded, for any text the owner types.
 */
const KEYS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .,:;!?'’-–&";
// hundredths of an em, in the order of KEYS
const ROMAN = [
  45, 50, 42, 50, 43, 27, 49, 51, 24, 24, 50, 26, 79, 51, 49, 52, 50, 38, 39, 30, 51, 44, 68, 45, 46, 41, 62, 64, 64, 71, 59, 54, 69, 75, 33, 38, 69, 55, 81, 67, 73, 62, 74, 66,
  56, 62, 66, 60, 91, 64, 61, 57, 61, 37, 55, 51, 56, 53, 56, 48, 54, 57, 16, 20, 20, 19, 20, 24, 50, 15, 16, 24, 46, 73,
];
const ITALIC = [
  46, 45, 38, 46, 39, 25, 43, 48, 25, 22, 47, 24, 72, 48, 44, 45, 44, 37, 35, 26, 47, 40, 64, 47, 41, 41, 56, 59, 60, 67, 58, 53, 65, 71, 34, 33, 64, 50, 78, 60, 69, 57, 69, 62,
  51, 55, 61, 54, 85, 58, 53, 55, 62, 39, 53, 50, 54, 51, 55, 43, 51, 55, 16, 18, 18, 25, 25, 28, 39, 13, 15, 26, 45, 70,
];
/** big headlines are set with this much extra word-spacing (globals.css), in em */
const WORD_SPACING = 0.07;
const AT = new Map([...KEYS].map((ch, i) => [ch, i]));

/** accents do not change an advance: ą is as wide as a; a no-break space is a space */
const bare = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l").replace(/Ł/g, "L").replace(/\u00a0/g, " ");

/** `tracking` is the letter-spacing the line is set with, in em (the italic accent has its own) */
export function lineEm(text: string, italic = false, tracking = italic ? -0.03 : -0.05): number {
  const table = italic ? ITALIC : ROMAN;
  let sum = 0;
  let n = 0;
  for (const ch of bare(text)) {
    const i = AT.get(ch);
    sum += i === undefined ? 50 : table[i];
    if (ch === " ") sum += WORD_SPACING * 100;
    n++;
  }
  return sum / 100 + tracking * n;
}
