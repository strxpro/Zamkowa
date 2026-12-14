# Zamkowa — restaurant site + ordering, reservations, tips, Telegram assistant

Restauracja Zamkowa, ul. Zamkowa 5, Skoczów (pizza, pasta, burgers). One Next.js app: public site in
pl / en / it, online ordering with live driver tracking, table booking on a floor plan, reviews, QR/NFC
tip cards, an admin panel that feels like a phone app, a Telegram voice assistant, POS / screens hooks.

## Stack and commands

- Next.js 16 App Router (`src/proxy.ts` is the middleware; `params` / `searchParams` are Promises),
  React 19, Tailwind 4 (`src/app/globals.css`), `motion` (`motion/react`), GSAP, Lenis, zod 4, Leaflet +
  `protomaps-leaflet`, qrcode.
  Next 16 differs from older versions: check `node_modules/next/dist/docs/` before using an API you are unsure of.
- `npm run dev` → http://localhost:3200 · `npm run typecheck` · `npm run build`.
- No database setup needed: without `SUPABASE_URL` the app keeps everything in `.data/db.json`
  (seeded from `src/lib/seed/`). Admin password in dev: `demo`.

## Layout of the code

```
src/app/(site)/[locale]/…     public site (header, dock, footer come from its layout)
src/app/(app)/…               app-like pages without site chrome: /track /pay /driver /t /r /screen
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
  icon already says it. Each section has one exaggerated thing and keeps the rest quiet: the pizza of the first screen,
  the pizza of `components/home/layers.tsx` (half as wide again as a phone and cut by the screen edge; every layer
  flies in fast, hangs in slow motion, slams down), the two sentences of the story, the phone number of the contact
  block (as wide as its column: `.fit-box` > `.fit-line` with `--fit` from `lineEm()`). A rounded box inside a rounded
  box has radius = outer radius − the gap between them. Feedback happens where the finger is, not in a corner.
- Photos hang on the wall as framed pictures: `.frame` > `.frame-pic` (see `Hung` in `components/home/sections.tsx`
  and `components/home/gallery.tsx`). No arched photo masks. Things on a wall hang from a nail on cords:
  `.chalkboard` (the draw board on the home page, `components/home/board.tsx` + `board.css`, texts in `.chalk*` and
  `d.home.board`): "Nie wiesz, co wziąć?" draws one pizza that can be ordered now. Its name flickers in chalk and
  settles left to right, the pizza spins in, its sizes are `AddButton`s; filters Wszystkie / Wege / Ostre; no repeats
  until every pizza has come up. The notes in its margin come only from data (the cheapest pizza, the last order
  time, the half-and-half rule, a free-delivery zone or threshold): never a copy of the menu.
  The gallery has one big picture under `.picture-light` (the first item of `GALLERY` in `lib/photos.ts`), two beside
  it, the rest in columns. A tapped photo grows out of its frame into an endless cover flow (`Viewer` in
  `gallery.tsx` + `gallery.css`): `pos` never wraps (slot k shows photo k mod n), and each slot's place, size, turn and
  blur follow from its distance to `pos`. The blur is a tiny copy blurred once under the sharp photo, which fades as it
  moves aside: never an animated filter. Sideways drag follows the finger 1:1 with momentum and snap; a vertical pull
  is elastic and a long or fast one sends the photo back into its frame; the × is in the top-right corner; ← → Esc work
  and a tap beside the photos closes. `html[data-lite]` makes the side photos flat and drops the blur.
- The first screen (`components/home/hero.tsx` + `hero.css`) is two words, two buttons and one pizza far too big for
  the screen. Behind the top of it a band of the room itself (`ROOMS` in the home page: the restaurant's own
  visualisations of the dining room, `public/media/room/`, README beside them) cross-fades and drifts slowly while it
  is on screen; a tap shows the next one, the ticks say which is on. Below the band stands `.hero-wall`: brick painted
  in the navy of the logo (`data-theme="navy"`) with battlements on its top edge; the first word stands on the merlons,
  the second is written on the wall, so the warm pizza stands off it. The red of the logo is kept for three things
  only: the button, the full stop that ends the title (`.hero-stop`, a red brick laid as the full stop) and the price on
  the paper sticker. The pizza lies on an iron board and is two halves of two real
  pizzas (big top-down renders in `public/media/3d/hero/`, the list is `HERO` in the home page): every few seconds one
  half is swapped, and at once when it is tapped: the old one shoots out, the new one flies in, hangs a finger's width
  away and slams shut (CSS keyframes; sideways on a phone, up and down on a wide screen). Their names stand beside
  them; the sticker with the pair's price opens the half-and-half builder with exactly these two. With
  `settings.delivery.halves` off it is one whole pizza that changes. No WebGL, no long text, no tabs. The words are
  sized on the server from real letter widths: `lineEm()` in `lib/fit.ts` → `--fit` → `.hero-title` (`.menu-h` on the
  menu card and the words of the phone menu work the same way). The menu page lies on `.gingham` (red-and-white
  tablecloth) with paper `.menu-card`s; `.dish-shadow` is the cheap shadow under a dish.
- The link preview (`src/app/opengraph-image.jpg`, 1200×630) is a capture of that first screen without its controls:
  retake it when the first screen changes.
- Nothing on a public page scrolls sideways. Long lists of choices wrap or open as a grid in a `Sheet`
  (`components/menu/cat-bar.tsx`: one sticky pill that names the category on screen).
- Dish pictures (`DishThumb` in `components/site/dish-art.tsx`), in this order: `photo` (a real photograph the
  owner uploaded), `image` (a 3D render), a pizza stacked
  in the browser from rendered layers (`lib/parts.ts`, `scripts/blender/parts.py` → `public/media/3d/parts/`,
  built from `art.base` + `art.toppings`; the panel's dish editor has the builder), the vector drawing.
  A picture grows into its details with `useMorph` (`components/ui/morph.tsx`, FLIP on transform only):
  `DishZoom` for dishes (the gallery's cover flow does its own flight out of the frame). Lists (menu, order page, home) and the first screen show
  3D renders only, so every dish has the same quality; stock photographs (`public/media/photo/`, sources in its
  README) are for the gallery alone.
  Pictures are cached for a day by their address. A file replaced under the same name needs a new address: raise
  `REV` (gallery photographs) or `RENDER_REV` (everything in `public/media/3d/`) in `lib/photos.ts`. Every 3D picture
  is asked for through `render(src)` from that file, which adds the version; a new `getImageProps` / `<Image>` call
  for a render must do the same.
  In `DishZoom` every 3D dish comes apart and goes back together: once by itself when the sheet has opened, then on
  each tap (`PizzaApart` and `DishApart` in `components/site/explode.tsx`; parts from `pizzaLayers(art)` and
  `dishLayers(item)` in `lib/parts.ts`, rendered one by one by `scripts/blender/layers.py` into
  `public/media/3d/parts/<dish>/`; names in `d.menu.apart`). The motion is a speed ramp: the dish is pressed, the parts
  burst out fast, drift in slow motion while their names stand beside them, drop fast and land with a hop; a tap at
  any moment turns it around. With reduced motion a tap cross-fades to the exploded view. `DishHop` is the fallback
  when a part file is missing.
- Type (`lib/fonts.ts`): `.display` is Anton (OFL, one weight): tall condensed poster capitals, the letters painted
  on a shop sign. `.display` sets them in capitals by itself (`text-transform: uppercase`): write headlines in sentence
  case in the dictionaries, never in capitals. Sizes `.t-hero .t-1 .t-2 .t-3 .t-4`. No serif and no italic anywhere: the
  face has none, and a slanted serif word in a headline is the first thing that makes a page look generated. An
  emphasised word takes the theme's second colour instead (`.display em`, `.display-accent`: the current link of the
  phone menu; `<Accent>`, `components/ui/accent.tsx`, does it for `*words*` the owner types into a text; `plain(text)`
  strips them). A one-letter word never ends a line ("w", "z", "i"): `tie()` in `lib/fill.ts` binds it to the next word;
  `getDict` does it for the dictionary and `useI18n().t` for names from the database.
  `.display` is unlayered: to change its line-height or tracking use `!leading-[…]` / `!tracking-[…]`.
  `lineEm(text, tracking = 0.01)` in `lib/fit.ts` measures a line in em from the capital widths of exactly this face
  (it upper-cases the text first): measure them again when `.display` changes. Never use a paid face, or a copy of
  one: only faces with an open licence. `.type-outline` draws letters as outlines only
  (the quiet neighbours of one filled number or word). `.eyebrow.text-accent` starts with two bricks.
  Text is Instrument Sans. `.lead`, `.eyebrow` (spaced capitals), `.tnum`. Headings are big; body text never below 16px.
- Building blocks: `.wrap` / `.wrap-narrow`, `.btn` (+ `.btn-lg .btn-sm .btn-ghost .btn-soft .btn-ink .btn-block`),
  `.field` + `.input`, `.card`, `.chip` (+ `.chip-accent`), `.dot` / `.dot-live`, `.hairline`, `.glass` (no blur),
  `.skeleton`, `.battlement` (castle-wall edge), `.no-scrollbar`, `.safe-bottom`.
  Scrollbars are styled once in globals.css: the window's is a red brick in a plaster groove, anything that scrolls
  inside the page gets a thin one in the colour of its text (nothing to add per component).
  Plain classes in globals.css are unlayered, so a Tailwind utility that fights one needs `!` (`lg:!text-[…]`).
- Corners are one family: the radius tokens `--r-xs … --r-xl` (Tailwind `rounded-xs … rounded-3xl`) and `--r-btn`.
  Where the browser can draw it the corner is a squircle (`corner-shape`) and `--sq` grows every token so it reads the
  same size; never write a radius in px or rem in a component, use a token (in a stylesheet add
  `corner-shape: squircle` beside it). The dock alone keeps its own numbers: it morphs into a circle. A box inside a box is concentric: inner
  radius = outer radius − the gap between them. `.card` and `.nest` compute it as `--r-in` from their `--r-out` and
  `--inset` (the padding); `.btn` and `.input` take `--r-in` by themselves, anything else uses
  `rounded-[var(--r-in)]`. Buttons are rounded rectangles, not pills; a pill stays only where both the box and the
  thing in it are pills (the dock, the menu button, chips, the language switch) or a circle holds an icon
  (`rounded-full`).
- The header is a plaster lintel with hanging merlons and the logo plate (`.lintel*`, `components/site/header.tsx`),
  fixed on every page: on a phone the home page shows the open / closed status on the left (`.open-status`: a small
  brick, the word, the hour; no pulsing dots, no hanging plates) and every other page the way back there
  (`.back-pill`, "Wróć": back in history when the guest came from another page of the site, home otherwise); the
  `.menu-btn` pill is on the right. The phone menu is a wine-red brick wall let down like a portcullis
  (`.battlement-down` on its lower edge: it falls, hits, gives a little and settles); the links are words in poster
  capitals sized together so the longest fills its line, each rising from behind its baseline, fast then slow; under
  them the address, the hours, the phone, Instagram / Facebook (only the profiles filled in under Ustawienia →
  Kontakt) and the languages. While it is down `<html>` carries `data-menu`: the dock and the chat step aside.
- The first page of a visit opens behind the intro (`components/site/preloader.tsx`, `.preloader`, pure CSS): the
  logo is lettered on plaster, a course of bricks is laid under it, then the plaster rolls up into the lintel and the
  logo shrinks and flies onto the header's plate, landing exactly where the header's own logo is (`.lintel-logo`
  appears at that moment). `proxy.ts` marks the first request, the layout puts `data-intro` on `<html>`, and `--intro`
  delays the page's own entrance (`.hero-line`, `.hero-rise`, `.hero-in` add `--d` for stagger). The landing spot is
  the header's: change one, change the other (`--logo-h`, `--logo-top`). Page changes play the wall in `template.tsx`.
- One map for the whole site: `LiveMap` (`components/map/`, Leaflet, loaded without SSR). Its streets are our own
  file, `public/media/map/skoczow-1.pmtiles` (OpenStreetMap vector tiles cut for the delivery area; README beside
  it), painted by `protomaps-leaflet` in the site's colours with labels in Instrument Sans (`basemap.ts`); every
  colour is a `--map-*` property in `map.css`. No tile server, no third-party tiles. A new cut gets a new file name
  (`MAP_FILE`). The credit "© OpenStreetMap · Protomaps" stays. The view cannot leave the file's box (`MAP_BOUNDS`).
  Pins are one family: the red castle (the restaurant), the navy door (the guest), the car that turns with its heading.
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
  No emoji in the public UI. Empty, success, closed and error states use
  `<Mark mood="idle|happy|shy|oops|wave|sleep" />` (`components/ui/mark.tsx`), one icon in a ring.
- The mascot: Baszta, a small brick tower with merlons (`components/mascot/`), the site's only character, for forms
  and the footer only. `tower.tsx` is the drawing alone, driven like a Rive state machine by `mood` (idle, talk,
  happy, hurt, dizzy, offended, sleepy), `pose`, `look`, `facing`, `walk`; its parts move by CSS in `mascot.css`
  (transform / opacity; loops off for reduced motion and `html[data-lite]`). A `.riv` may replace that file; the
  behaviour stays in `mascot.tsx` and `footer-pet.tsx`. A form calls `useMascot().forgot(label, el)`
  (`mascot/context.tsx`) when a required field is empty or wrong, after focusing it: the tower pops up beside the
  field (beside the form on a wide screen, above or below it at the right edge on a phone), never on it, says a line
  from `lib/dict/mascot.ts` built from the field's own label, and leaves by itself. It can be tapped and dragged;
  teased too often (`brain.ts`, per visit in sessionStorage `zk_pet`) it turns its back, walks off and sulks for a
  while. At the end of every page (`stage.ts`: the footer reaches the screen) the dock becomes one round "back to
  top" button and a bigger Baszta rises in the footer's `[data-pet-stage]` holding a sign. The dock sets
  `html[data-dock]` while it is on screen (the chat rises above it) and hides while `html[data-menu]` is set.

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
- A dish with sizes is ordered in one go: in `DishZoom` every size has its own − / + (`Stepper`), and one button adds
  them all ("Dodaj 3 za 142 zł").
- A dish with options is never added blind: a pizza always asks for its size and toppings, a sauce for its flavour.
  The data (`lib/types.ts`): `MenuItem.choices` (pick one: the flavours of a sauce; `part` names the topping's 3D layer),
  `extraFor: [categoryId]` (a topping priced into that dish's line: the veg / cheese-or-meat / premium extras, each with
  its `choices`), `sideFor` (offered beside the dish as a line of its own: the sauce). A basket line carries `choice` and
  `extras` (`"itemId:choiceId"`, at most `MAX_EXTRAS`); `lineKey` folds them in, so the same pizza with other toppings
  is another line. `computeQuote()` checks them (`pickedOf`: an extra must be orderable, meant for that category and its
  choice must exist), prices every topping in the dish's size (`extraVariant`) and names the line
  "Margharita ø 40 cm + pieczarki, cebula"; `CartItem.detail` is what the basket prints under the name.
  `asksOptions(dish, items)` decides; `useAddToCart()` then opens the options sheet instead of adding
  (`components/order/options.tsx`: `OptionsProvider` mounted once in the site layout with the menu's option items,
  `useOptions().open({ item, variantId, qty })`), and an `AddButton` with `asks` only counts what is in the basket (its
  − takes off the last such line). The sheet: the pizza whose picked toppings drop onto it as layers, the sizes, the
  toppings as chips with "+5 zł", the sauces beside it, a quantity and one button stuck to the bottom. In `DishZoom`
  a dish with options shows the same `OptionsForm` under its big picture (`stick="zoom"`). The toppings are never
  ordered on their own: the menu prints their prices with "Wybierasz je przy pizzy." and suggestions skip them.
  The owner sets them in the panel's dish editor ("Do wyboru przy zamawianiu" with the layer on the pizza picture,
  "Dodatek do", "Proponuj obok"); a choice keeps its id once saved, because baskets and past orders refer to it.
- Half-and-half pizza: a basket line with `halfId` (the pizza on the other half). One rule everywhere
  (`components/order/pricing.ts`: `canHalve`, `sameSize`, `halfPair`, `priceLine` inside `computeQuote()`): two
  different pizzas in the same size, the price of the dearer half, the higher packaging charge. The pair is stored in
  one order (smaller id in `itemId`), so `lineKey(itemId, variantId, halfId)` is the same whichever half was picked
  first; the name is "½ A + ½ B". The guest builds it in `HalfBuilder` (`components/order/half-builder.tsx`, mounted
  once in the site layout; `useHalfBuilder().open({ a?, b?, variantId? })`; the picture is `HalfPizza`; the pizzas come
  from `GET /api/cart/halves`). Ways in: the tile above the pizzas on `/menu` and `/zamow` (`HalfTeaser`), the quiet
  button in a pizza's `DishZoom`, the sticker of the first screen. The owner switches it off in the panel
  (Ustawienia → Dostawa i odbiór: `settings.delivery.halves`, missing = on); then the server refuses such a line.
- The basket is one tap away on every public page: the dock on a phone and the header button on a wide screen turn
  into "Koszyk" with the count once something is in it (`useCartUi().show()`), and open `CartSheet`
  (`components/order/cart-sheet.tsx`, mounted once in the site layout): lines with − / + (the last piece leaves
  through a bin), a note per line, the sums, "Może coś jeszcze?" and the way to the till (`/zamow`).
  The ordering and booking pages have their own bottom bars, so the dock stays off them.
- The ordering page (`components/order/order-page.tsx`) has two orders. With something in the basket it opens as a
  checkout: "Twoje zamówienie", the basket card (lines, sums, "Może coś jeszcze?"; on a wide screen the sticky column
  on the right), the till, and only then "Całe menu". With an empty basket the menu comes first and the till last.
  The server picks the order from the cookie `zk_n` (the basket's piece count, written by `cart.tsx`; `COUNT_COOKIE`
  in `cart-view.ts`) so the first paint is already right; the client checks the real basket once and then keeps the
  order while the guest adds or removes. Below 1024px a bottom button with the bag, the count and the
  sum (`basket-dock.tsx`) unfolds the lines (− / +) and the bill, and becomes the pay button ("Zapłać 75 zł", or
  "Zamawiam · 75 zł" when paying at the door); in the checkout order it shows only while the menu under the till is
  on screen. The till is three steps, one on screen at a time (`checkout.tsx`: the
  step rail, "Krok n z 3", the step's main button stuck to the bottom): where and when → who → how to pay. A missing
  or wrong field switches to its step, centres and focuses it and calls `useMascot().forgot(label, el)`.
- The driver's tip is chosen at the till (delivery only: "Nie teraz / 5 / 10 / 15 zł", `TIP_CHOICES`): whole złoty,
  0–50 zł (`TIP_MAX`), checked again in `computeQuote()`. It is in the total and in what the driver collects, and it
  shows to the driver, in the panel, on the staff screen, in Telegram and in the order e-mail. It is the driver's,
  not the restaurant's: reports leave it out of the takings.
- Online payment ends on `/pay/<token>` (Stripe's success and cancel links come back there): paid → tracking;
  pending → it asks again every 2.5 s; cancelled or failed → pay again, or pay the driver in cash / by card (the
  kitchen hears of the order at that moment); expired (an "as soon as possible" order not paid within 60 minutes, or
  a timed order whose time has passed) → order again. The kitchen and the staff screen never see an online order
  before it is paid.
- Suggestions follow one pure rule (`components/order/suggest.ts`): at most four things that can be ordered now and
  are not in the basket, never alcohol and never a topping (`extraFor`: those are picked on the pizza): a cold drink
  when there is none, extras for a pizza, a side, then cheap add-ons. The server and the ordering page run the same
  rule. A suggestion with options opens the options sheet.

## Guest chat

- "Zapytaj nas" (`components/chat/`, mounted once in the site layout with `phone` and `mapUrl`): a round launcher in
  the bottom-right corner (a speech bubble with merlons). On a phone it opens as a sheet nearly as tall as the screen
  that follows the keyboard; from 768px a 380×560 card above the launcher. It rises above the dock while
  `html[data-dock]` is set, hides while `html[data-menu]` is, and stays off `/zamow` and `/rezerwacja` below 1024px
  (their own bottom bars). The window is above the page (z 90) and under every Sheet (z 100).
- It asks `POST /api/chat` (`lib/chat.ts`): the prompt is built from live settings and the menu, the model answers
  JSON `{ text, actions }` (`order | reserve | menu(category) | call | map | dish(id)`, dish ids checked against the
  menu). When no model answers (no key, a timeout, a broken answer) `rules()` answers from the same data in the
  guest's language, so no question is left without a reply; what it does not know it sends to the phone.
- Nothing is stored on the server: the browser keeps the conversation in `sessionStorage` (`zk_chat`) and sends the
  last 10 turns; 20 questions per visitor per 10 minutes. In development `x-chat-rules: 1` forces the rules. Texts
  in `lib/dict/chat.ts` (`ui` for the window, `answers` for the rule sentences).

## After the order

- The tracking page (`src/app/(app)/track/[token]/tracker.tsx` + `track.css`) is one screen: exactly `100svh`, the
  document never scrolls. The map fills it; the site's lintel lies on top with a "Wróć" pill on the left (back to the
  page the guest came from, or to the home page when the link was opened directly) and the order code on the right.
  On a phone the state sits in a bottom sheet (a pull or a tap opens the order's details, which scroll inside it);
  from 768px it is a panel floating on the left. The sheet takes the theme of the phase; the one exaggerated thing
  is the number of minutes. A new block there must fit the sheet: never let the page grow taller than the screen.
- Without Supabase on Vercel (`ephemeralStore` in `lib/db.ts`) every server function keeps its own copy of the data in
  its temp folder, so the page that renders `/track/<token>` may not know the order the API just took: then the page
  renders `TrackLater` (`track/[token]/track-later.tsx`), which asks `/api/track/<token>` a few times before it shows
  the broken-link screen (`LostLink`, `src/app/(app)/lost-link.tsx`, the same as the 404). It is a stopgap for a
  preview: a real site needs the database (SETUP.md), or the panel never sees the orders.
- The site remembers the order placed in this browser (`components/order/active-order.tsx`: `rememberOrder()`,
  `useActiveOrder()`; one `localStorage` key, `zk_order`; it asks `/api/track/<token>` every 15 s while the tab is
  visible). The main button of the dock and of the header follows it: the basket first, then "Śledź" with the car
  (a bag for a pickup) and the minutes while the order is alive, then "Oceń zamówienie" (to `/opinie?z=<code>`) for a
  day after it was delivered or until tapped, otherwise "Zamów". Cancelled, unknown and sample orders are forgotten.
- When the order arrives (`delivered` / `picked_up`) the tracking sheet shows `AfterCard`
  (`track/[token]/after-card.tsx`, data from `afterView()` in `lib/after.ts`, sent with `/api/track/<token>`):
  "Dostarczone. Smacznego!", a tip for the driver (a pickup: for the team) and stars with a few words. The tip goes
  through `POST /api/tips` with `order: <token>` (`startOrderTip` in `lib/tips.ts`: the whole tip is the driver's;
  Stripe comes back to `/track/<token>?tip=<id>`); when the guest already tipped at the till the card only thanks.
  The rating goes through `POST /api/reviews` with `order: <token>`: one review per order (`Review.orderId/orderCode`),
  never published for a sample order. "Zapłać teraz" there is a link to `/pay/<token>`. "Powiadom mnie" (`notify.tsx`,
  desktop only) raises a browser notification while the tab is hidden; no service worker. On any other page of the
  site `DeliveredNotice` (`components/order/delivered-notice.tsx`) hangs under the lintel once per order, for 6 h
  after the arrival.
- "Czy smakowało?" (`lib/followup.ts`): one e-mail per order that reached a guest with an e-mail, in `order.locale`,
  at `followupDue()` (`lib/followup-rule.ts`: two hours after, pulled back to 23:30, never sooner than 30 min after,
  never between midnight and 10:00); a mail more than 12 h late is dropped, a rated order is skipped;
  `order.followup` records it. It names the food the way a person would (`orderDishes`, `followupQuestion`: one dish,
  a few, "i jeszcze 6 innych pozycji") and has five stars to `/opinie?z=<code>&o=<n>&t=<token>` (`o` preselects, `t`
  ties the review to the order; the dock's and header's "Oceń zamówienie" pass `t` too). Sent by the clock
  (`/api/cron/tick`), by `/api/cron/followups` (Bearer `CRON_SECRET`) and, at most every 5 minutes, after the
  tracking and staff-screen polls (`followupsSoon`).
- `/r/<token>` (`r/[token]/manage.tsx` + `r.css`) is one screen on a phone, painted in the colour of the booking's
  state: a ticket with real notches (the hour is the big thing), calendar, call, the way here, a cancel that asks in
  place (`setReservationStatus`), and "Ten termin już minął" with a new booking once its time has run out (decided on
  the server).

## Working rules

- A size typed in Polish (`item.size`: "6 szt.", "duża", "0,5 l") is printed with `sizeLabel()` / `sizeText()`
  (`lib/menu.ts`), which say it in the guest's language.
- A client component renders the same markup with reduced motion as the server did: never branch `initial` (or
  anything else of the first render) on `useReducedMotion()`; wrap the part in `<MotionConfig reducedMotion="user">`
  so nothing travels and things only fade.
- TypeScript strict, no `any`. Server-only modules start with `import "server-only"`.
- Do not run `next dev` or `next build` (one dev server is already running on :3200). Check your work
  with `npx tsc --noEmit` and by requesting pages with `curl http://localhost:3200/…`.
- Do not add npm dependencies without need; say so in your report if you did.
- Code and comments in English; UI copy per the language rules above.
