"use client";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import Link from "next/link";
import { useRef } from "react";
import { useI18n } from "@/components/i18n";
import { DishThumb } from "@/components/site/dish-art";
import { Logo } from "@/components/site/logo";
import { Icon } from "@/components/ui/icon";
import type { MenuItem } from "@/lib/types";

const ease = [0.16, 1, 0.3, 1] as const;

/**
 * First screen: the restaurant's own neon sign switching on over the brick wall, the headline
 * rising line by line, and today's recommended dish turning slowly as the page scrolls.
 */
export function Hero({ pick }: { pick: MenuItem | null }) {
  const { d, t, money, href } = useI18n();
  const h = d.home.hero;
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const spin = useTransform(scrollYProgress, [0, 1], [0, 150]);
  const lift = useTransform(scrollYProgress, [0, 1], ["0%", "-18%"]);
  const fade = useTransform(scrollYProgress, [0, 0.7], [1, 0]);
  const lines = [h.title1, h.title2, h.title3];
  // dishes drawn from above (pizza, pasta, salad) turn like a plate; a burger or a glass only floats
  const flat = !pick?.art || ["pizza", "pasta", "salad", "hot"].includes(pick.art.kind);

  return (
    <section ref={ref} data-theme="ink" className="brick relative isolate flex min-h-[100svh] flex-col overflow-hidden text-fg">
      {/* the glow the sign throws on the wall, and the dark floor the pizza sits on */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10" style={{ background: "radial-gradient(60% 34% at 50% 17%, rgb(255 70 84 / 0.2), transparent 70%), radial-gradient(44% 24% at 56% 10%, rgb(76 195 255 / 0.16), transparent 70%), linear-gradient(to bottom, transparent 46%, rgb(14 10 11 / 0.9))" }} />

      <motion.div style={reduce ? undefined : { y: lift, opacity: fade }} className="wrap relative z-10 flex flex-1 flex-col pb-10 pt-[calc(var(--header-h)+0.5rem)] lg:pt-[calc(var(--header-h)+1.5rem)]">
        <Logo tone="neon" title="Zamkowa" className="mx-auto h-auto w-[min(64vw,19rem)] lg:mx-0 lg:w-[21rem]" />

        <p className="eyebrow mt-7 text-center text-muted lg:mt-10 lg:text-left">{h.eyebrow}</p>
        <h1 className="display mt-3 text-center text-[clamp(2.85rem,12.6vw,8.2rem)] lg:max-w-[9.5em] lg:text-left lg:text-[clamp(4rem,min(7vw,11.5svh),7.2rem)]">
          {lines.map((line, i) => (
            <span key={line} className="block overflow-hidden pb-[0.08em]">
              <motion.span className={`block ${i === 2 ? "display-italic text-accent" : ""}`} initial={{ y: "110%" }} animate={{ y: 0 }} transition={{ duration: 1.1, ease, delay: 0.75 + i * 0.12 }}>
                {line}
              </motion.span>
            </span>
          ))}
        </h1>

        <motion.div className="mx-auto mt-5 flex w-full max-w-md flex-col items-center gap-6 lg:mx-0 lg:mt-7 lg:max-w-xl lg:items-start" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, ease, delay: 1.3 }}>
          <p className="lead text-center text-muted lg:text-left">{h.lead}</p>
          <div className="flex w-full flex-col gap-2.5 sm:flex-row">
            <Link href={href("/zamow")} className="btn btn-lg btn-block sm:w-auto">
              <Icon name="bag" size={20} />
              {d.common.cta.order}
            </Link>
            <Link href={href("/rezerwacja")} className="btn btn-lg btn-ghost btn-block sm:w-auto">
              <Icon name="calendar" size={20} />
              {d.common.cta.reserve}
            </Link>
          </div>
          <p className="flex items-center gap-2 text-sm font-medium text-muted">
            <Icon name="scooter" size={18} className="text-accent" />
            {h.free}
          </p>
        </motion.div>
      </motion.div>

      {pick && (
        <motion.div
          className="pointer-events-none relative z-0 mx-auto -mb-[46vw] mt-2 aspect-square w-[92vw] max-w-[34rem] sm:-mb-[16rem] lg:absolute lg:-right-[9rem] lg:top-1/2 lg:mb-0 lg:mt-0 lg:w-[min(58vw,50rem)] lg:max-w-none lg:-translate-y-[42%]"
          initial={{ opacity: 0, y: 120, rotate: -40 }}
          animate={{ opacity: 1, y: 0, rotate: 0 }}
          transition={{ type: "spring", stiffness: 46, damping: 15, delay: 0.9 }}
        >
          <motion.div style={reduce || !flat ? undefined : { rotate: spin }} className="absolute inset-0 drop-shadow-[0_40px_60px_rgb(0_0_0/0.55)]">
            <div className={`h-full w-full ${flat ? "turn-slow" : "animate-float p-[12%]"}`}>
              <DishThumb item={pick} eager className="h-full w-full" />
            </div>
          </motion.div>

          {/* round badge: "dziś polecamy" set on a circle, turning around the dish's name */}
          <Link href={`${href("/menu")}#${pick.id}`} className="pointer-events-auto absolute left-[2%] top-[4%] grid h-[8.4rem] w-[8.4rem] place-items-center rounded-full bg-accent text-on-accent shadow-[0_14px_40px_-10px_rgb(0_0_0/0.6)] transition-transform duration-500 hover:scale-105 lg:left-[6%] lg:top-[13%] lg:h-[10.5rem] lg:w-[10.5rem]">
            <svg viewBox="0 0 120 120" className="turn-badge absolute inset-0 h-full w-full" aria-hidden>
              <defs>
                <path id="hero-ring" d="M60 60m-47 0a47 47 0 1 1 94 0a47 47 0 1 1-94 0" />
              </defs>
              <text fontSize="10.5" fontWeight="700" letterSpacing="2.6" fill="currentColor" style={{ textTransform: "uppercase" }}>
                <textPath href="#hero-ring">{`${h.ring} · ${h.ring} · ${h.ring} ·`.slice(0, 54)}</textPath>
              </text>
            </svg>
            <span className="relative flex max-w-[5.6rem] flex-col items-center text-center leading-none lg:max-w-[7rem]">
              <span className="display text-[1.05rem] leading-[1.02] lg:text-[1.35rem]">{t(pick.name)}</span>
              <span className="tnum mt-1.5 text-[0.82rem] font-bold lg:text-[0.95rem]">
                {pick.variants?.length ? `${d.common.from} ` : ""}
                {money(pick.price)}
              </span>
            </span>
          </Link>
        </motion.div>
      )}
    </section>
  );
}
