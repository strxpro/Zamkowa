"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { getImageProps } from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { useCart } from "@/components/order/cart";
import { Icon } from "@/components/ui/icon";
import { lineEm } from "@/lib/fit";

export type HeroSlide = {
  /** category id: the slide's tab, and where its price tag leads in the menu */
  id: string;
  name: string;
  /** lowest price in the category, grosze */
  price: number;
  /** a cut-out photo (transparent background) */
  src: string;
  /** shot from above (a pizza, a plate): it may turn; a burger or a glass only floats */
  flat: boolean;
};

const img = (src: string, first: boolean) => getImageProps({ src, alt: "", width: 1100, height: 1100, sizes: "(max-width: 1023px) 88vw, 46vw", priority: first }).props;

/**
 * First screen, set like a poster: two words as big as the wall allows and a real dish, cut out,
 * hanging in front of them and too big for the frame; the wall behind is out of focus. The dish changes by itself (and by tab or swipe): one per main category.
 * Everything that moves is a transform; the first dish is in the HTML, so it shows at once.
 */
export function Hero({ slides }: { slides: HeroSlide[] }) {
  const { d, money, href } = useI18n();
  const cart = useCart();
  const docked = cart.ready && cart.count > 0;
  const h = d.home.hero;
  const reduce = useReducedMotion() ?? false;
  const ref = useRef<HTMLElement>(null);
  const seen = useRef(true);
  // only the dish that is in the HTML arrives with the CSS entrance; later ones roll in with motion
  const live = useRef(false);
  const [at, setAt] = useState({ i: 0, dir: 1 });
  const [beat, setBeat] = useState(0);
  const n = slides.length;
  const slide = slides[at.i];
  const go = (i: number, dir: number) => setAt({ i: (i + n) % n, dir });

  useEffect(() => {
    live.current = true;
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => (seen.current = e.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // the next dish comes by itself, but only while the hero is looked at
  useEffect(() => {
    if (n < 2 || reduce) return;
    const id = setTimeout(() => {
      if (seen.current && !document.hidden) setAt((a) => ({ i: (a.i + 1) % n, dir: 1 }));
      else setBeat((b) => b + 1);
    }, 5200);
    return () => clearTimeout(id);
  }, [at, beat, n, reduce]);

  // fetch the other dishes once the page has settled, so a change never waits for the network
  useEffect(() => {
    const id = setTimeout(() => {
      for (const s of slides.slice(1)) {
        const p = img(s.src, false);
        const pre = new Image();
        if (p.sizes) pre.sizes = p.sizes;
        if (p.srcSet) pre.srcset = p.srcSet;
        pre.src = p.src;
      }
    }, 1600);
    return () => clearTimeout(id);
  }, [slides]);

  const roll = reduce
    ? { enter: { opacity: 0 }, show: { opacity: 1 }, leave: { opacity: 0 } }
    : {
        enter: (dir: number) => ({ x: `${dir * 64}%`, rotate: dir * 64, scale: 0.78, opacity: 0 }),
        show: { x: "0%", rotate: 0, scale: 1, opacity: 1 },
        leave: (dir: number) => ({ x: `${dir * -64}%`, rotate: dir * -64, scale: 0.78, opacity: 0 }),
      };

  // the widest line decides the size of both: together they fill the column (lib/fit.ts)
  const fit = (Math.max(lineEm(h.title1), lineEm(h.title2, true)) * 1.03).toFixed(3);

  return (
    <section ref={ref} data-theme="brick" className="hero hero-wall relative isolate flex min-h-[100svh] flex-col overflow-hidden text-fg" style={{ "--fit": fit } as React.CSSProperties}>
      <div className="wrap flex flex-1 flex-col pb-7 pt-[calc(var(--header-h)+1.4rem)] lg:justify-center lg:pb-14 lg:pt-[calc(var(--header-h)+1.5rem)]">
        <h1 className="display hero-title relative z-[1] flex flex-col !leading-[0.84] !tracking-[-0.05em]">
          {/* each line rises from behind its own baseline; the padding keeps accents and descenders inside the mask */}
          <span className="-my-[0.12em] block self-start overflow-hidden py-[0.12em]">
            <span className="hero-line block">{h.title1}</span>
          </span>
          <span className="-mb-[0.26em] -mt-[0.12em] block self-end overflow-hidden pb-[0.26em] pt-[0.12em] lg:self-start">
            <em className="hero-line block" style={{ "--d": "0.09s" } as React.CSSProperties}>
              {h.title2}
            </em>
          </span>
        </h1>

        {/* the dish hangs in front of the words and is too big for the frame */}
        <div className="hero-stage">
          {slide && (
            <motion.div
              className="hero-dish touch-pan-y"
              drag={n > 1 ? "x" : false}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.16}
              dragSnapToOrigin
              onDragEnd={(_, info) => {
                if (info.offset.x < -48 || info.velocity.x < -380) go(at.i + 1, 1);
                else if (info.offset.x > 48 || info.velocity.x > 380) go(at.i - 1, -1);
              }}
            >
              <AnimatePresence initial={false} custom={at.dir}>
                <motion.div key={slide.id} className="absolute inset-0" custom={at.dir} variants={roll} initial="enter" animate="show" exit="leave" transition={{ type: "spring", stiffness: 62, damping: 15, mass: 0.9 }}>
                  <div className={`absolute inset-0 ${live.current ? "" : "hero-in"}`}>
                    {/* the dish's shadow on the wall: light falls from the upper left */}
                    <div aria-hidden className={slide.flat ? "hero-shadow-round" : "hero-shadow-stand"} />
                    <div className={`absolute inset-0 ${slide.flat ? "turn-slow" : "animate-float p-[7%]"}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img {...img(slide.src, at.i === 0)} alt={slide.name} draggable={false} className="h-full w-full select-none object-contain" />
                    </div>
                  </div>
                </motion.div>
              </AnimatePresence>

              {/* the price tag: a sticker that leads to this part of the menu */}
              <Link href={`${href("/menu")}#${slide.id}`} className="hero-tag grid -rotate-12 place-items-center rounded-full bg-accent text-center text-on-accent shadow-[4px_8px_18px_-4px_rgb(0_0_0/0.6)] active:scale-95">
                <span className="leading-none">
                  <span className="block text-[0.72em] font-semibold uppercase tracking-[0.14em]">{d.common.from}</span>
                  <span className="display tnum block text-[1.5em] leading-[1.05]">{money(slide.price)}</span>
                </span>
              </Link>
            </motion.div>
          )}
        </div>

        <div className="relative z-[3] flex flex-col gap-4 pt-4 lg:pt-[calc(var(--hero-fs)*0.2+1.25rem)]">
          {n > 1 && (
            <div className="flex justify-center gap-1.5 lg:justify-start" role="tablist" aria-label={d.common.nav.menu}>
              {slides.map((s, i) => (
                <button key={s.id} type="button" role="tab" aria-selected={i === at.i} onClick={() => go(i, i >= at.i ? 1 : -1)} className={`relative min-h-11 whitespace-nowrap rounded-full px-[clamp(0.5rem,2.6vw,0.875rem)] text-[clamp(0.78rem,3.9vw,0.95rem)] font-semibold transition-colors duration-300 lg:px-5 lg:text-base ${i === at.i ? "text-on-accent" : "text-fg/75 hover:text-fg"}`}>
                  {i === at.i && <motion.span layoutId="hero-tab" className="absolute inset-0 rounded-full bg-accent" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                  <span className="relative">{s.name}</span>
                </button>
              ))}
            </div>
          )}
          {/* with something in the basket the dock lies exactly here on a phone, with the same actions */}
          <div className={`grid grid-cols-2 gap-2.5 lg:flex ${docked ? "max-md:invisible" : ""}`}>
            <Link href={href("/zamow")} className="btn btn-lg !px-4">
              <Icon name="bag" size={20} />
              <span className="lg:hidden">{d.common.cta.orderShort}</span>
              <span className="hidden lg:inline">{d.common.cta.order}</span>
            </Link>
            <Link href={href("/rezerwacja")} className="btn btn-lg btn-ghost !px-4">
              <Icon name="calendar" size={20} />
              <span className="lg:hidden">{d.common.cta.reserveShort}</span>
              <span className="hidden lg:inline">{d.common.cta.reserve}</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
