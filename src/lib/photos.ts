/**
 * Stock photographs of the home page gallery. They are illustrative (Pexels licence, see
 * public/media/photo/README.md); swap the files to use the restaurant's own.
 */
/** Pictures are cached for a day by their address: raise this when a file is replaced under the same name. */
const REV = 2;
const pic = (name: string) => `/media/photo/${name}.webp?v=${REV}`;

/**
 * The same for the 3D renders (public/media/3d): raise it after rendering a dish again under its old name
 * (the whole picture and its parts must change together, or a dish comes apart into pieces it does not have).
 */
const RENDER_REV = 2;
/** The address a 3D render is asked for: its path with the version. Anything else is returned as it is. */
export const render = (src: string) => (src.startsWith("/media/3d/") && !src.includes("?") ? `${src}?v=${RENDER_REV}` : src);

/** A cut-out (transparent background) is shown whole; any other photo fills its box. */
export const isCutout = (src: string) => src.includes("/cut/") || src.startsWith("/media/3d/");

/** Food and room photographs for the home page gallery, in hanging order. */
export const GALLERY = [
  { src: pic("oven"), ratio: "3/2" },
  { src: pic("margheritas"), ratio: "3/4" },
  { src: "/media/interior/01.webp", ratio: "4/3" },
  { src: pic("pizza-close"), ratio: "3/2" },
  { src: "/media/interior/04.webp", ratio: "4/3" },
  { src: pic("dough"), ratio: "2/3" },
  { src: pic("oven-pizzas"), ratio: "3/2" },
  { src: "/media/interior/06.webp", ratio: "4/3" },
  { src: pic("pasta-fork"), ratio: "3/2" },
  { src: "/media/interior/02.webp", ratio: "4/3" },
  { src: pic("table-top"), ratio: "3/2" },
  { src: "/media/interior/07.webp", ratio: "4/3" },
] as const;
