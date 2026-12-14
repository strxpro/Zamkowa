import type { SVGProps } from "react";

/** One stroke icon set for the whole app (24 × 24, round caps). <Icon name="phone" /> */
const paths = {
  phone: "M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2Z",
  pin: "M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21Zm0-9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-14v5l3.5 2",
  cart: "M3 4h2.5l2.2 11h10.3l2-8H7M9.5 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm8 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z",
  bag: "M5 8h14l-1 12H6L5 8Zm4 0V6a3 3 0 0 1 6 0v2",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  x: "M6 6l12 12M18 6 6 18",
  check: "M4.5 12.5l5 5 10-11",
  arrow: "M5 12h14m-6-6 6 6-6 6",
  arrowLeft: "M19 12H5m6 6-6-6 6-6",
  arrowUpRight: "M7 17 17 7M8 7h9v9",
  chevron: "M9 6l6 6-6 6",
  chevronDown: "M6 9l6 6 6-6",
  star: "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9 6.8 19.6l1-5.8L3.5 9.7l5.9-.8L12 3.5Z",
  menu: "M4 7h16M4 12h16M4 17h10",
  calendar: "M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Zm0 3h16M8 3v4m8-4v4",
  users: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6 9a6 6 0 0 1 12 0m1-9.5a3 3 0 1 0 0-6m5 15.5a5 5 0 0 0-4-4.9",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0",
  scooter: "M5 17.5a2.5 2.5 0 1 0 0-.01ZM19 17.5a2.5 2.5 0 1 0 0-.01ZM7.5 17.5h6l2-9h-3m3 0 3.5 9M8 12H4",
  car: "M5 16.5H3v-3.4l2.4-1.1 2.1-4.5h7.3l3.7 4.5 2.5.9v3.6h-2M9 16.5h6M7 18.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm10 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM6 11.9h12.3M11.4 7.5v4.4",
  card: "M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm0 3h18M7 15h4",
  cash: "M3 7h18v10H3V7Zm9 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM6 10v4m12-4v4",
  chat: "M4 5h16v11H9l-5 4V5Z",
  send: "M12 19V5m-6.5 6.5L12 5l6.5 6.5",
  /** a speech bubble with merlons on top: the chat launcher */
  chatKeep: "M4 21V5h3.5v3h3V5h3v3h3V5H20v12H9l-5 4Z",
  mail: "M3 6h18v12H3V6Zm0 1 9 6.5L21 7",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-9-9h18M12 3c2.5 2.6 3.8 5.6 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z",
  bell: "M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Zm4 4.5h4",
  settings: "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm0-12.5v2.5m0 13V21m9-9h-2.5m-13 0H3m15.4-6.4-1.8 1.8M7.4 16.6l-1.8 1.8m12.8 0-1.8-1.8M7.4 7.4 5.6 5.6",
  trash: "M5 7h14M10 7V4h4v3m-7.5 0 .8 13h9.4l.8-13",
  edit: "M4 20h4L19 9l-4-4L4 16v4Zm10-14 4 4",
  image: "M4 5h16v14H4V5Zm0 11 4.5-4.5 3.5 3.5 3-3L20 16M9 9.5a1 1 0 1 0 0-.01Z",
  mic: "M12 15a3.5 3.5 0 0 0 3.5-3.5v-5a3.5 3.5 0 1 0-7 0v5A3.5 3.5 0 0 0 12 15Zm-6.5-3.5a6.5 6.5 0 0 0 13 0M12 18v3",
  nfc: "M6 8a8 8 0 0 1 0 8m4-11a12 12 0 0 1 0 14M14 2.5a16 16 0 0 1 0 19",
  qr: "M4 4h6v6H4V4Zm10 0h6v6h-6V4ZM4 14h6v6H4v-6Zm10 0h2v2h-2v-2Zm4 0h2v2h-2v-2Zm-4 4h2v2h-2v-2Zm4 0h2v2h-2v-2Z",
  home: "M4 11 12 4l8 7v9h-5v-6H9v6H4v-9Z",
  grid: "M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7Z",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  heart: "M12 20s-7.5-4.6-7.5-10A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 7.5 3c0 5.4-7.5 10-7.5 10Z",
  fire: "M12 21a6 6 0 0 0 6-6c0-3.5-2.5-5-3-8-2 1-3 3-3 4.5C10.5 10 10 8 10 6.5 7.5 8.5 6 11.5 6 15a6 6 0 0 0 6 6Z",
  leaf: "M5 19c0-8 5-13 14-14 0 9-4 14-12 14H5Zm0 0 7-7",
  navigation: "M4 11 20 4l-7 16-2.5-6.5L4 11Z",
  play: "M7 5v14l12-7L7 5Z",
  pause: "M8 5v14m8-14v14",
  refresh: "M4 12a8 8 0 0 1 13.7-5.7L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.7L4 15.5M4 20v-4.5h4.5",
  eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Zm9.5 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  eyeOff: "M4 4l16 16M9.9 5.8A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.7 3.5M6.3 7.8A17 17 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 3.8-.8",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-10v6m0-9.5v.01",
  alert: "M12 4 2.5 20h19L12 4Zm0 6v5m0 2.5v.01",
  copy: "M9 9h11v11H9V9Zm-5 6V4h11",
  external: "M14 4h6v6m0-6-9 9M10 6H5v13h13v-5",
  logout: "M10 4H5v16h5m4-12 4 4-4 4m4-4H9",
  wallet: "M4 7a2 2 0 0 1 2-2h11v4M4 7v10a2 2 0 0 0 2 2h14V9H6a2 2 0 0 1-2-2Zm12 7h.01",
  chart: "M4 20V4m0 16h16M8 16v-5m4 5V8m4 8v-3",
  plug: "M9 3v5m6-5v5M7 8h10v3a5 5 0 0 1-10 0V8Zm5 8v5",
  table: "M4 8h16M6 8v11m12-11v11M3 5h18v3H3V5Z",
  utensils: "M7 3v7a2 2 0 0 0 4 0V3M9 12v9m7-18c-1.7 1-2.5 3-2.5 5.5V13H16m0-10v18",
  sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Zm7 12 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z",
  gift: "M4 10h16v10H4V10Zm-1-4h18v4H3V6Zm9 0v14M12 6S10.5 3 8.5 3a2 2 0 0 0 0 3.5M12 6s1.5-3 3.5-3a2 2 0 0 1 0 3.5",
  facebook: "M14 8.5V7c0-1 .5-1.5 1.5-1.5H17V2.5h-2.5C11.5 2.5 10 4.2 10 7v1.5H7.5V12H10v9.5h4V12h2.5l.5-3.5H14Z",
  instagram: "M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4Zm5 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm5-9.5v.01",
  telegram: "M21 4 2.5 11l5.5 2 2 6 3-3.5 4.5 3.5L21 4ZM8 13l9-6-6.5 7.5",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 4.5 4.5",
  grip: "M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01",
  sort: "M8 5v14m0 0-3-3m3 3 3-3m5 3V5m0 0-3 3m3-3 3 3",
  camera: "M4 8h3l1.5-2.5h7L17 8h3v11H4V8Zm8 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  download: "M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19h14",
  monitor: "M3 5h18v11H3V5Zm6 15h6m-3-4v4",
  lock: "M6 11h12v9H6v-9Zm2.5 0V8a3.5 3.5 0 0 1 7 0v3",
  expand: "M14 4h6v6m0-6-6.5 6.5M10 20H4v-6m0 6 6.5-6.5",
  shrink: "M20 10h-6V4m0 6 6.5-6.5M4 14h6v6m0-6-6.5 6.5",
  rotate: "M19.5 12a7.5 7.5 0 1 1-2.6-5.7M19.5 4.5v4.2h-4.2",
  layers: "M12 3.5 3.5 8l8.5 4.5L20.5 8 12 3.5ZM3.5 12l8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5",
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 22, strokeWidth = 1.8, ...rest }: { name: IconName; size?: number; strokeWidth?: number } & Omit<SVGProps<SVGSVGElement>, "name">) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...rest}>
      <path d={paths[name]} />
    </svg>
  );
}

/** The four-colour Google "G" (the review button). */
export function GoogleG({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.5 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z" />
      <path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 0 1 9.7 24c0-1.6.3-3.2.8-4.7l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}
