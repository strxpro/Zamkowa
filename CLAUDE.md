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
src/components/ui/…           Icon, Sheet, Stars/StarInput, Stepper/Segmented/CheckMark/Dots, Toast
src/components/site/…         Logo, Mascot and the public site's own pieces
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
  auth for those pages: look documents up with `db.find` and return 404 for a wrong token.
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
  A theme only re-points `--bg --fg --muted --line --card --accent --on-accent --accent-2`;
  use the Tailwind names `bg-bg text-fg text-muted border-line bg-card bg-accent text-on-accent text-accent`.
  Never hard-code a hex colour in a component.
- Walls: inside `<body class="site">` (the public site) every `.section` is painted brick in its theme colour.
  `.wall` gives the same to any other block; `.wall-raw` is the bare red brick (`--wall-dim` 0–1 darkens it
  so text stays readable); `.brick` is soot-black brick. App pages and the panel have no `site` class and stay flat.
  The light on every wall comes from the upper left: shadows of things that hang on it fall down and to the right.
- Photos hang on the wall as framed pictures: `.frame` > `.frame-pic` (see `Hung` in `components/home/sections.tsx`
  and `components/home/gallery.tsx`). No arched photo masks. Things on a wall hang from a nail on cords:
  `.chalkboard` (the menu board, texts in `.chalk*`), `.open-sign` (open / closed door plate in the header).
- The first screen (`components/home/hero.tsx`) is `.hero-wall` (dark, out-of-focus brick) with one cut-out dish
  photo and two buttons: no WebGL, no long text. The menu page lies on `.gingham` (red-and-white tablecloth) with
  paper `.menu-card`s; `.dish-shadow` is the cheap shadow under a dish.
- Nothing on a public page scrolls sideways. Long lists of choices wrap or open as a grid in a `Sheet`
  (`components/menu/cat-bar.tsx`: one sticky pill that names the category on screen).
- Dish pictures (`DishThumb` in `components/site/dish-art.tsx`), in this order: `photo` (a real photograph;
  stock cut-outs live in `public/media/photo/`, sources in its README), `image` (a 3D render), a pizza stacked
  in the browser from rendered layers (`lib/parts.ts`, `scripts/blender/parts.py` → `public/media/3d/parts/`,
  built from `art.base` + `art.toppings`; the panel's dish editor has the builder), the vector drawing.
  A picture grows into its details with `useMorph` (`components/ui/morph.tsx`, FLIP on transform only):
  `DishZoom` for dishes, the gallery lightbox for photos.
- Type (`lib/fonts.ts`): `.display` (Bricolage Grotesque, condensed) with sizes `.t-hero .t-1 .t-2 .t-3 .t-4`;
  on the public site `.t-hero` / `.t-1` (and `.sign` anywhere) are painted capitals. One accent word may be
  set in the logo's script: `<em>` inside `.display`, or `.script` (+ `.neon-text-red` on dark walls).
  `.lead`, `.eyebrow`, `.tnum`. Headings are big; body text never below 16px.
- Building blocks: `.wrap` / `.wrap-narrow`, `.btn` (+ `.btn-lg .btn-sm .btn-ghost .btn-soft .btn-ink .btn-block`),
  `.field` + `.input`, `.card`, `.chip` (+ `.chip-accent`), `.dot` / `.dot-live`, `.hairline`, `.glass` (no blur),
  `.skeleton`, `.battlement` (castle-wall edge), `.no-scrollbar`, `.safe-bottom`.
  Plain classes in globals.css are unlayered, so a Tailwind utility that fights one needs `!` (`lg:!text-[…]`).
- The header is a plaster lintel with hanging merlons and the logo plate (`.lintel*`, `components/site/header.tsx`),
  the same on every page.
- Phone first: design at 390px wide, then widen. The main action of a screen is a full-width `.btn .btn-lg`
  within thumb reach; tap targets ≥ 44px; forms use the right `inputMode` / `autoComplete`.
- Motion: `motion/react` for UI (springs, `layout`, `AnimatePresence`), GSAP only for scroll scenes.
  Animate `transform` and `opacity` only; respect `prefers-reduced-motion`. Easing tokens `--ease-expo`, `--ease-soft`.
  It has to stay smooth on old phones: no `backdrop-filter`, no animated `filter` / `box-shadow`, loops run only
  while on screen, and `html[data-lite]` (set for weak devices in `components/site/smooth.tsx`) stops decorative loops.
- Icons: `<Icon name="…" />` (see `components/ui/icon.tsx` for the list; add a path there if one is missing).
  No emoji in the public UI. The mascot (`<Mascot mood="idle|happy|shy|oops|wave|sleep|dizzy" />`) marks empty,
  success and error states; `Buddy` (`components/site/buddy.tsx`) is the same knight walking with the guest on the
  public site: tap him for shortcuts, drag or throw him, shake him and he gets dizzy.

## Live updates

No websockets: client components poll with `useLive(url, ms)` (`lib/use-live.ts`); `api(url, body)` posts JSON.
Public pages re-render after menu / table changes because `db` calls `revalidatePath` for public collections.

## Working rules

- TypeScript strict, no `any`. Server-only modules start with `import "server-only"`.
- Do not run `next dev` or `next build` (one dev server is already running on :3200). Check your work
  with `npx tsc --noEmit` and by requesting pages with `curl http://localhost:3200/…`.
- Do not add npm dependencies without need; say so in your report if you did.
- Code and comments in English; UI copy per the language rules above.
