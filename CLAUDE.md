# Zamkowa — restaurant site + ordering, reservations, tips, Telegram assistant

Restauracja Zamkowa, ul. Zamkowa 5, Skoczów (pizza, pasta, burgers). One Next.js app: public site in
pl / en / it, online ordering with live driver tracking, table booking on a floor plan, reviews, QR/NFC
tip cards, an admin panel that feels like a phone app, a Telegram voice assistant, POS / screens hooks.

## Stack and commands

- Next.js 16 App Router (`src/proxy.ts` is the middleware; `params` / `searchParams` are Promises),
  React 19, Tailwind 4 (`src/app/globals.css`), `motion` (`motion/react`), GSAP, Lenis, zod 4, Leaflet, qrcode.
  Next 16 differs from older versions: check `node_modules/next/dist/docs/` before using an API you are unsure of.
- `npm run dev` → http://localhost:3200 · `npm run typecheck` · `npm run build`.
- No database setup needed: without `SUPABASE_URL` the app keeps everything in `.data/db.json`
  (seeded from `src/lib/seed/`). Admin password in dev: `demo`.

## Layout of the code

```
src/app/(site)/[locale]/…     public site (header, dock, footer come from its layout)
src/app/(app)/…               app-like pages without site chrome: /track /driver /t /r /screen
src/app/admin/(panel)/…       the panel (Polish only); shared kit: ui.tsx, ui-client.tsx, nav.ts
src/app/api/…                 JSON endpoints
src/lib/…                     data + domain logic (server-only unless stated)
src/components/ui/…           Icon, Sheet, Stars/StarInput, Stepper/Segmented/CheckMark/Dots, Toast, Mark, Accent
src/components/site/…         Logo, Header, Preloader and the public site's own pieces
```

## Data rules

- `src/lib/types.ts` is the contract for every stored shape. Read it first. Extend it only by adding
  optional fields.
- `db` (`src/lib/db.ts`): `list(name,{since})`, `get`, `find(name, test)`, `save`, `saveMany`,
  `update(name, id, fn)`, `remove`, `settings()`, `updateSettings(fn)`. Also `kv` (small key/value
  store with TTL: `kv.get/set/del/once`) and `storeUpload(file, folder)` → public URL.
- Money is an integer number of grosze. Dates `YYYY-MM-DD`, times `HH:mm` in Europe/Warsaw
  (`local()`, `instant()`, `toMin()`, `fromMin()` in `lib/util.ts`); fields ending in `At` are ISO UTC.
- Status changes go through the domain modules so e-mails, Telegram and the POS hear about them:
  `setOrderStatus` (`lib/orders.ts`), `setReservationStatus` (`lib/reservations.ts`),
  `setReviewStatus` / `replyToReview` (`lib/reviews.ts`). Creating something calls the matching
  function in `lib/hooks.ts` (`orderCreated`, `reservationCreated`, `reviewCreated`, `tipPaid`).
- A menu / hours change made by the owner (panel or Telegram) also calls `posQueue(type, data, summary)`
  (`lib/pos.ts`): it reaches the connected POS only after one more ✅.
- Never trust the browser for prices, fees or availability: recompute on the server.
- Secrets in URLs (`/track/<token>`, `/driver/<token>`, `/r/<token>`, `/screen/<token>`) are the only
  auth for those pages: look documents up with `db.find` and return 404 for a wrong token
  (`src/app/(app)/not-found.tsx` is what a wrong link shows: one sentence and a call button).
  Admin endpoints and server actions start with `await requireAdmin()` / `isAdmin()` (`lib/auth.ts`).
- Seed rows marked `demo: true` are samples; never present them as real guests' words.

## Texts and languages

- Public pages: every visible string comes from `src/lib/dict/<area>.ts` (`{ pl, en, it }` with the
  same keys; `en` and `it` are typed `typeof pl`). Client components read `const { d, t, money, href, locale } = useI18n()`;
  server components call `getDict(locale, settings.texts)`. `t(l10n)` picks a language from an `L10n`
  object (menu names, settings texts). `href("/menu")` → `/pl/menu`. `fill("do {time}", { time })`.
- App pages outside `/[locale]` (`/track`, `/t`, …): `const locale = await appLocale(searchParams.lang, doc.locale)`
  then `getDict(locale)` and wrap client parts in `<I18nProvider locale d>`.
- The panel, the staff screen, the driver app's fallback and all Telegram messages are Polish only.
- Polish copy: natural, short, warm, no corporate tone; second person singular ("Zamów", "Twój stolik").
  English and Italian must read as written by a native, not translated word for word.

## Design system (globals.css)

The look is the restaurant's own wall: the red and navy of the logo on brick. The brick is modelled and
rendered in 3D (`scripts/blender/brick.py` → `public/media/brick/`) as a seamless tile.

- A page is a stack of `<section data-theme="…" className="section">`. Themes: `paper` (white-washed, default),
  `cream`, `sand`, `wine` (the logo red), `brick` (raw brick), `oxblood`, `navy` (the logo navy), `ink` (soot).
  The older names `saffron`, `tomato`, `forest`, `plum` still work as aliases of `sand`, `brick`, `oxblood`, `navy`.
  A theme only re-points `--bg --fg --muted --line --card --accent --on-accent --accent-2` and `--accent-text`
  (the accent as a colour of text: a tint where the logo red would be too dark or too pale for small type;
  `.text-accent` uses it); use the Tailwind names
  `bg-bg text-fg text-muted border-line bg-card bg-accent text-on-accent text-accent`.
  Never hard-code a hex colour in a component.
- Walls: inside `<body class="site">` (the public site) every `.section` is painted brick in its theme colour.
  `.wall` gives the same to any other block; `.wall-raw` is the bare red brick (`--wall-dim` 0–1 darkens it
  so text stays readable); `.brick` is soot-black brick. App pages and the panel have no `site` class and stay flat.
  The light on every wall comes from the upper left: shadows of things that hang on it fall down and to the right.
- Four rules decide a layout here: if it looks boring, change the layout (stack, overlap, let a picture run off the
  edge); if it does not stand out, exaggerate the scale; if it feels plain, add a detail that belongs to this place
  (bricks, merlons, nails and cords, chalk); if there is no focal point, give one thing contrast and keep the rest quiet.
- Plain, not decorated. No label above a headline: the headline says it. `.eyebrow` only names data (hours, zones,
  "Krok 1 z 3", the footer columns). No filler badges, no lead that repeats its headline, no label on a control whose
  icon already says it. Each section has one exaggerated thing and keeps the rest quiet: the dish of the first screen,
  the pizza of `components/home/layers.tsx` (half as wide again as a phone and cut by the screen edge; every layer
  flies in fast, hangs in slow motion, slams down), the two sentences of the story, the phone number of the contact
  block (as wide as its column: `.fit-box` > `.fit-line` with `--fit` from `lineEm()`). A rounded box inside a rounded
  box has radius = outer radius − the gap between them. Feedback happens where the finger is, not in a corner.
- Photos hang on the wall as framed pictures: `.frame` > `.frame-pic` (see `Hung` in `components/home/sections.tsx`
  and `components/home/gallery.tsx`). No arched photo masks. Things on a wall hang from a nail on cords:
  `.chalkboard` (the menu board, texts in `.chalk*`). The gallery has one big picture under `.picture-light` (the
  first item of `GALLERY` in `lib/photos.ts`), two beside it, the rest in columns.
- The first screen (`components/home/hero.tsx`) is a poster on `.hero-wall` (dark, out-of-focus brick): two words as
  wide as the column and one cut-out dish in front of their last letters, too big for the frame; then the tabs and two
  buttons. No WebGL, no long text. The words are sized on the server from real letter widths: `lineEm()` in
  `lib/fit.ts` → `--fit` → `.hero-title` (`.menu-h` on the menu card works the same way). The menu page lies on
  `.gingham` (red-and-white tablecloth) with paper `.menu-card`s; `.dish-shadow` is the cheap shadow under a dish.
- The link preview (`src/app/opengraph-image.jpg`, 1200×630) is a capture of that first screen without its controls:
  retake it when the first screen changes.
- Nothing on a public page scrolls sideways. Long lists of choices wrap or open as a grid in a `Sheet`
  (`components/menu/cat-bar.tsx`: one sticky pill that names the category on screen).
- Dish pictures (`DishThumb` in `components/site/dish-art.tsx`), in this order: `photo` (a real photograph;
  stock cut-outs live in `public/media/photo/`, sources in its README; pictures are cached for a day by address,
  so raise `REV` in `lib/photos.ts` when a file is replaced under the same name), `image` (a 3D render), a pizza stacked
  in the browser from rendered layers (`lib/parts.ts`, `scripts/blender/parts.py` → `public/media/3d/parts/`,
  built from `art.base` + `art.toppings`; the panel's dish editor has the builder), the vector drawing.
  A picture grows into its details with `useMorph` (`components/ui/morph.tsx`, FLIP on transform only):
  `DishZoom` for dishes, the gallery lightbox for photos. Lists (menu, order page, home) show 3D renders only, so
  every tile has the same quality; stock photographs are for the first screen and the gallery.
  In `DishZoom` every 3D dish comes apart and goes back together: once by itself when the sheet has opened, then on
  each tap (`PizzaApart` and `DishApart` in `components/site/explode.tsx`; parts from `pizzaLayers(art)` and
  `dishLayers(item)` in `lib/parts.ts`, rendered one by one by `scripts/blender/layers.py` into
  `public/media/3d/parts/<dish>/`; names in `d.menu.apart`). The motion is a speed ramp: the dish is pressed, the parts
  burst out fast, drift in slow motion while their names stand beside them, drop fast and land with a hop; a tap at
  any moment turns it around. With reduced motion a tap cross-fades to the exploded view. `DishHop` is the fallback
  when a part file is missing.
- Type (`lib/fonts.ts`): `.display` is Fraunces, a soft serif, in sentence case (never all capitals), sizes
  `.t-hero .t-1 .t-2 .t-3 .t-4`. Headlines are roman. Italic stays in three places only: the second line of the
  first screen, the ticker band and the current link of the phone menu (`<Accent>`, `components/ui/accent.tsx`, still
  prints `*words*` in italic when the owner types them into a text; `plain(text)` strips them).
  A one-letter word never ends a line ("w", "z", "i"): `tie()` in `lib/fill.ts` binds it to the next word;
  `getDict` does it for the dictionary and `useI18n().t` for names from the database.
  `.display` is unlayered: to change its line-height or tracking use `!leading-[…]`.
  `.t-hero .t-1 .t-2` always use the face's display cut (`opsz` 144); `.type-outline` draws letters as outlines only
  (the quiet neighbours of one filled number or word). `.eyebrow.text-accent` starts with two bricks.
  Text is Instrument Sans. `.lead`, `.eyebrow` (spaced capitals), `.tnum`. Headings are big; body text never below 16px.
- Building blocks: `.wrap` / `.wrap-narrow`, `.btn` (+ `.btn-lg .btn-sm .btn-ghost .btn-soft .btn-ink .btn-block`),
  `.field` + `.input`, `.card`, `.chip` (+ `.chip-accent`), `.dot` / `.dot-live`, `.hairline`, `.glass` (no blur),
  `.skeleton`, `.battlement` (castle-wall edge), `.no-scrollbar`, `.safe-bottom`.
  Plain classes in globals.css are unlayered, so a Tailwind utility that fights one needs `!` (`lg:!text-[…]`).
- The header is a plaster lintel with hanging merlons and the logo plate (`.lintel*`, `components/site/header.tsx`),
  the same on every page: on a phone the open / closed status on the left (`.open-status`: a small brick, the
  word, the hour; no pulsing dots, no hanging plates) and the `.menu-btn` pill on the right. The phone menu is a
  wine-red wall that comes down like a curtain; its links rise from behind their baselines.
- The first page of a visit opens behind the intro (`components/site/preloader.tsx`, `.preloader`): `proxy.ts`
  marks the first request, the layout puts `data-intro` on `<html>`, and `--intro` delays the page's own entrance
  (`.hero-line`, `.hero-rise`, `.hero-in` add `--d` for stagger). Page changes play the wall in `template.tsx`.
- A time is picked in two boxes, hours | minutes, in quarter-hour steps: `TimeBoxes` (`components/ui/time-boxes.tsx`,
  texts in `lib/dict/time.ts`), used by the booking (`rezerwacja/step-when.tsx`) and the order page. The step is
  `settings.reservations.slotMin`; the server refuses a time that is not on the list it offered.
- Phone first: design at 390px wide, then widen. The main action of a screen is a full-width `.btn .btn-lg`
  within thumb reach; tap targets ≥ 44px; forms use the right `inputMode` / `autoComplete`.
- Motion: `motion/react` for UI (springs, `layout`, `AnimatePresence`), GSAP only for scroll scenes.
  Animate `transform` and `opacity` only; respect `prefers-reduced-motion`. Easing tokens `--ease-expo`, `--ease-soft`.
  It has to stay smooth on old phones: no `backdrop-filter`, no animated `filter` / `box-shadow`, loops run only
  while on screen, and `html[data-lite]` (set for weak devices in `components/site/smooth.tsx`) stops decorative loops.
- Icons: `<Icon name="…" />` (see `components/ui/icon.tsx` for the list; add a path there if one is missing).
  No emoji in the public UI. There is no mascot: empty, success, closed and error states use
  `<Mark mood="idle|happy|shy|oops|wave|sleep" />` (`components/ui/mark.tsx`), one icon in a ring.

## Live updates

No websockets: client components poll with `useLive(url, ms)` (`lib/use-live.ts`); `api(url, body)` posts JSON.
Public pages re-render after menu / table changes because `db` calls `revalidatePath` for public collections.

## Basket

- The saved basket (`components/order/cart.tsx`, `useCart()`) holds ids, sizes and quantities only. What a guest
  sees is a `CartView` (`components/order/cart-view.ts`): today's names, prices and pictures, the lines that are gone,
  the sums and the suggestions. `POST /api/cart` builds it with `computeQuote()`, the function that prices an order;
  the ordering page builds the same view from its own quote (`useLocalCart`).
- One add button for the whole site: `AddButton` (`components/order/add-button.tsx`; looks `price`, `round`, `word`,
  `cta`, `stepper`) with `onAdd` from `useAddToCart()`. The tapped button itself says "Dodano" and keeps the number of
  pieces; there is no toast for an add.
- The basket is one tap away on every public page: the dock on a phone and the header button on a wide screen turn
  into "Koszyk" with the count once something is in it (`useCartUi().show()`), and open `CartSheet`
  (`components/order/cart-sheet.tsx`, mounted once in the site layout): lines with − / + (the last piece leaves
  through a bin), a note per line, the sums, "Może coś jeszcze?" and the way to the till (`/zamow#kasa`).
  The ordering and booking pages have their own bottom bars, so the dock stays off them.
- Suggestions follow one pure rule (`components/order/suggest.ts`): at most four things that can be ordered now and
  are not in the basket, never alcohol: a cold drink when there is none, extras for a pizza, a side, then cheap
  add-ons. The server and the ordering page run the same rule.

## Working rules

- TypeScript strict, no `any`. Server-only modules start with `import "server-only"`.
- Do not run `next dev` or `next build` (one dev server is already running on :3200). Check your work
  with `npx tsc --noEmit` and by requesting pages with `curl http://localhost:3200/…`.
- Do not add npm dependencies without need; say so in your report if you did.
- Code and comments in English; UI copy per the language rules above.
