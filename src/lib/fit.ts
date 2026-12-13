/**
 * Width of a line of display type in em, from the real advances of the headline face (Fraunces as
 * `.display` sets it: weight 640, italic 600, optical size 60, SOFT 100; measured once in the
 * browser). It lets a headline be sized so that its widest line fills the column: on the server,
 * before a font has loaded, for any text the owner types. Measure again when `.display` changes.
 */
const KEYS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .,:;!?'’-–&";
// hundredths of an em, in the order of KEYS
const ROMAN = [
  54, 59, 50, 60, 51, 39, 55, 61, 31, 30, 60, 31, 92, 62, 57, 60, 58, 46, 47, 38, 60, 55, 83, 55, 55, 49, 74, 70, 69, 79, 65, 61, 75, 83, 40, 51, 78, 62, 93, 77, 78, 69, 78, 74,
  60, 69, 75, 73, 107, 73, 69, 63, 67, 46, 61, 56, 62, 58, 61, 53, 61, 62, 20, 27, 28, 27, 28, 31, 54, 18, 24, 38, 52, 74,
];
const ITALIC = [
  55, 53, 45, 55, 49, 34, 52, 56, 31, 30, 56, 31, 84, 58, 53, 54, 52, 48, 43, 37, 57, 52, 77, 58, 52, 50, 67, 66, 65, 74, 63, 58, 72, 79, 39, 38, 73, 57, 87, 72, 75, 64, 75, 70,
  58, 64, 71, 66, 100, 67, 61, 62, 66, 44, 59, 54, 60, 55, 61, 53, 58, 60, 19, 26, 27, 31, 31, 32, 50, 18, 20, 38, 52, 71,
];
const AT = new Map([...KEYS].map((ch, i) => [ch, i]));

/** accents do not change an advance: ą is as wide as a; a no-break space is a space */
const bare = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l").replace(/Ł/g, "L").replace(/\u00a0/g, " ");

/** `tracking` is the letter-spacing the line is set with, in em (the italic accent has its own) */
export function lineEm(text: string, italic = false, tracking = italic ? -0.025 : -0.03): number {
  const table = italic ? ITALIC : ROMAN;
  let sum = 0;
  let n = 0;
  for (const ch of bare(text)) {
    const i = AT.get(ch);
    sum += i === undefined ? 50 : table[i];
    n++;
  }
  return sum / 100 + tracking * n;
}
