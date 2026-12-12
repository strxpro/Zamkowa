"use client";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import Link from "next/link";
import { useRef } from "react";
import { useI18n } from "@/components/i18n";
import { DishThumb } from "@/components/site/dish-art";
import { Logo } from "@/components/site/logo";
import { Icon } from "@/components/ui/icon";
import { WallLight } from "./wall-light";
import type { MenuItem } from "@/lib/types";

const ease = [0.16, 1, 0.3, 1] as const;

/**
 * First screen: the restaurant's own neon sign switching on over the brick wall (the wall is lit
 * live by the sign, see wall-light.tsx), two lines lettered on the bricks in sign-painter capitals,
 * one word in neon script, and today's recommended dish turning slowly as the page scrolls.
 */
export function Hero({ pick }: { pick: MenuItem | null }) {
  const { d, t, money, href } = useI18n();
  const h = d.home.hero;
  const ref = useRef<HTMLElement>(null);
  const sign = useRef<SVGSVGElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const spin = useTransform(scrollYProgress, [0, 1], [0, 150]);
  const lift = useTransform(scrollYProgress, [0, 1], ["0%", "-18%"]);
  const fade = useTransform(scrollYProgress, [0, 0.7], [1, 0]);
  const lines = [h.title1, h.title2, h.title3];
  // the two painted lines fill the width of a phone whatever their length (the owner can retype them)
  const longest = Math.max(h.title1.length, h.title2.length, 6);
  // dishes drawn from above (pizza, pasta, salad) turn like a plate; a burger or a glass only floats
  const flat = !pick?.art || ["pizza", "pasta", "salad", "hot"].includes(pick.art.kind);

  return (
    <section ref={ref} data-theme="brick" className="wall-raw relative isolate flex min-h-[100svh] flex-col overflow-hidden text-fg [--wall-dim:0.7]">
      {/* without WebGL: the glow of the sign as two soft pools of colour on the (darkened) wall */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-30" style={{ background: "radial-gradient(60% 34% at 50% 17%, rgb(255 70 84 / 0.28), transparent 70%), radial-gradient(44% 24% at 56% 10%, rgb(76 195 255 / 0.18), transparent 70%)" }} />
      <WallLight sign={sign} className="-z-20" />
      {/* the dark floor the pizza sits on */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10" style={{ background: "linear-gradient(to bottom, rgb(12 6 7 / 0.28), transparent 22%, transparent 48%, rgb(12 6 7 / 0.9))" }} />

      <motion.div style={reduce ? undefined : { y: lift, opacity: fade }} className="wrap relative z-10 flex flex-1 flex-col pb-10 pt-[calc(var(--header-h)+0.5rem)] lg:pt-[calc(var(--header-h)+1.5rem)]">
        <Logo ref={sign} tone="neon" title="Zamkowa" className="mx-auto h-auto w-[min(60vw,18rem)] lg:mx-0 lg:w-[20rem]" />

        <p className="eyebrow mt-7 text-center text-muted lg:mt-9 lg:text-left">{h.eyebrow}</p>
        <h1 className="display sign mt-3 text-center [overflow-wrap:anywhere] text-[min(calc(200vw/var(--chars)),6.4rem)] sm:text-[min(calc(150vw/var(--chars)),7rem)] lg:text-left lg:text-[min(calc(84vw/var(--chars)),15svh,9.5rem)]" style={{ "--chars": longest } as React.CSSProperties}>
          {lines.map((line, i) =>
            i < 2 ? (
              <span key={line} className="block overflow-hidden whitespace-nowrap pb-[0.06em] [text-shadow:0_0.035em_0_rgb(0_0_0/0.35)]">
                <motion.span className="block" initial={{ y: "110%" }} animate={{ y: 0 }} transition={{ duration: 1.1, ease, delay: 0.75 + i * 0.12 }}>
                  {line}
                </motion.span>
              </span>
            ) : (
              <motion.span key={line} className="script neon-text-red -mt-[0.04em] block text-[max(0.5em,2.2rem)] lg:text-[0.46em]" initial={{ opacity: 0 }} animate={{ opacity: [0, 0.85, 0.1, 0.9, 0.35, 1] }} transition={{ duration: 1.3, times: [0, 0.18, 0.26, 0.42, 0.5, 1], delay: 1.75 }}>
                {line}
              </motion.span>
            ),
          )}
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
