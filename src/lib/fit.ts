/**
 * Width of a line of display type in em, from the real advances of the headline face (Bricolage
 * Grotesque as `.display` sets it: weight 800, optical size 96; measured once in the browser with
 * letter-spacing 0). It lets a headline be sized so that its widest line fills the column: on the
 * server, before a font has loaded, for any text the owner types. Kerning is not counted, so a line
 * comes out a hair narrower than this says. Measure again when `.display` changes.
 */
const KEYS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .,:;!?'’-–&łŁ";
// hundredths of an em, in the order of KEYS
const WIDTH = [
  54, 58, 54, 58, 54, 38, 55, 56, 23, 25, 54, 23, 86, 56, 57, 58, 57, 40, 52, 37, 56, 54, 80, 55, 54, 49, 67, 61, 63, 62, 54, 51, 65, 64, 24, 32, 62, 46, 82, 69, 66, 59,
  66, 62, 59, 53, 63, 64, 93, 63, 60, 56, 60, 31, 56, 58, 61, 57, 59, 51, 61, 60, 20, 24, 19, 25, 24, 27, 41, 19, 20, 31, 50, 70, 30, 48,
];
const AT = new Map([...KEYS].map((ch, i) => [ch, i]));

/** accents do not change an advance: ą is as wide as a; a no-break space is a space (ł has its own width) */
const bare = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\u00a0/g, " ");

/** `tracking` is the letter-spacing the line is set with, in em */
export function lineEm(text: string, tracking = -0.018): number {
  let sum = 0;
  let n = 0;
  for (const ch of bare(text)) {
    const i = AT.get(ch);
    sum += i === undefined ? 56 : WIDTH[i];
    n++;
  }
  return sum / 100 + tracking * n;
}
