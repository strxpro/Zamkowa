/**
 * Width of a line of display type in em, from the real advances of the headline face (Anton, set in
 * capitals as `.display` does; measured once in the browser with letter-spacing 0). It lets a
 * headline be sized so that its widest line fills the column: on the server, before a font has
 * loaded, for any text the owner types. Kerning is not counted, so a line comes out a hair narrower
 * than this says. Measure again when `.display` changes.
 */
const KEYS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .,:;!?'’-–&Ł½/+";
// hundredths of an em, in the order of KEYS
const WIDTH = [
  49, 48, 47, 49, 41, 40, 48, 50, 23, 47, 47, 40, 75, 50, 49, 47, 49, 48, 46, 40, 47, 47, 71, 48, 45, 41, 49, 33, 49, 49, 49, 49, 49, 49, 49, 49, 23, 23, 24, 24, 25, 23,
  49, 21, 23, 31, 31, 52, 42, 73, 41, 36,
];
const AT = new Map([...KEYS].map((ch, i) => [ch, i]));

/**
 * The line as it is set: in capitals. Accents do not change an advance (Ą is as wide as A);
 * a no-break space is a space; Ł has its own width.
 */
const bare = (text: string) => text.toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ /g, " ");

/** `tracking` is the letter-spacing the line is set with, in em */
export function lineEm(text: string, tracking = 0.01): number {
  let sum = 0;
  let n = 0;
  for (const ch of bare(text)) {
    const i = AT.get(ch);
    sum += i === undefined ? 48 : WIDTH[i];
    n++;
  }
  return sum / 100 + tracking * n;
}
