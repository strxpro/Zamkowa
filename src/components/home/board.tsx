"use client";
import { MotionConfig, motion, type Variants } from "motion/react";
import { getImageProps } from "next/image";
import Link from "next/link";
import { useI18n } from "@/components/i18n";
import { Icon } from "@/components/ui/icon";
import { render } from "@/lib/photos";

export type BoardRow = { id: string; name: string; count: number; /** lowest price in the category, grosze */ price: number; /** a cut-out picture of the category */ src?: string };

const ease = [0.16, 1, 0.3, 1] as const;

const board: Variants = { off: { rotate: -3.5, opacity: 0, y: -30 }, on: { rotate: 0, opacity: 1, y: 0, transition: { type: "spring", stiffness: 70, damping: 9, mass: 1.1, delayChildren: 0.35, staggerChildren: 0.11 } } };
const line: Variants = { off: {}, on: { transition: { staggerChildren: 0.08 } } };
/** a word being written: the window slides open from the left while the word stays where it is */
const wipeBox: Variants = { off: { x: "-101%" }, on: { x: "0%", transition: { duration: 0.75, ease } } };
const wipeIn: Variants = { off: { x: "101%" }, on: { x: "0%", transition: { duration: 0.75, ease } } };
const dots: Variants = { off: { scaleX: 0 }, on: { scaleX: 1, transition: { duration: 0.6, ease } } };
const pop: Variants = { off: { scale: 0.3, rotate: -18, opacity: 0 }, on: { scale: 1, rotate: -4, opacity: 1, transition: { type: "spring", stiffness: 300, damping: 14 } } };
const roll: Variants = { off: { scale: 0.2, rotate: -120, opacity: 0 }, on: { scale: 1, rotate: 0, opacity: 1, transition: { type: "spring", stiffness: 160, damping: 15 } } };
const draw: Variants = { off: { pathLength: 0, opacity: 0 }, on: { pathLength: 1, opacity: 1, transition: { duration: 1.1, ease: "easeInOut" } } };

/**
 * The menu written in chalk on a board that hangs on the brick wall: every category is a line
 * (picture, name, dotted leader, "from" price) that is written when the board swings into view,
 * and each line is a link to that part of the menu.
 */
/** chalk letters shrink for longer names, so a name and its price share one line of the board (the longest may take two) */
const size = (name: string) => (name.length > 10 ? "text-[clamp(1.05rem,5.4vw,3.2rem)]" : name.length > 8 ? "!whitespace-nowrap text-[clamp(1.2rem,6.4vw,3.6rem)]" : name.length > 6 ? "!whitespace-nowrap text-[clamp(1.4rem,7.4vw,3.6rem)]" : "!whitespace-nowrap text-[clamp(1.7rem,9.6vw,3.6rem)]");

export function MenuBoard({ rows, more }: { rows: BoardRow[]; more: { id: string; name: string }[] }) {
  const { d, href, money } = useI18n();
  const c = d.home.cats;

  return (
    <section data-theme="brick" className="section wall-raw overflow-hidden [--wall-dim:0.5]">
      <div className="wrap">
        {/* reduced motion: nothing travels, the chalk only fades in (and the markup stays the same as on the server) */}
        <MotionConfig reducedMotion="user">
        <motion.div className="chalkboard mx-auto mt-6 max-w-[46rem]" style={{ transformOrigin: "50% -2rem" }} variants={board} initial="off" whileInView="on" viewport={{ once: true, margin: "0px 0px -18% 0px" }}>
          <h2 className="script chalk -rotate-2 text-center text-[clamp(2rem,8.6vw,3.4rem)] leading-[1.1]">{c.title}</h2>
          <svg viewBox="0 0 300 14" className="chalk mx-auto mt-3 w-[min(70%,18rem)]" fill="none" aria-hidden>
            <motion.path variants={draw} d="M4 8c22-7 38 6 60 0s38-7 60-1 38 6 60 0 38-6 60 0 34 5 52-1" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
          </svg>

          <ul className="mt-5">
            {rows.map((row) => (
              <motion.li key={row.id} variants={line}>
                <Link href={`${href("/menu")}#${row.id}`} className="group flex min-h-[4.4rem] items-center gap-3 py-1.5 transition-transform duration-300 ease-[var(--ease-expo)] active:translate-x-2 md:gap-5 md:hover:translate-x-2">
                  <motion.span variants={roll} className="grid size-14 shrink-0 place-items-center md:size-[4.5rem]">
                    {row.src ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img {...getImageProps({ src: render(row.src), alt: "", width: 160, height: 160, sizes: "72px" }).props} alt="" className="h-full w-full object-contain drop-shadow-[3px_5px_4px_rgb(0_0_0/0.55)]" />
                    ) : (
                      <span className="chalk-soft size-3 rounded-full bg-current" />
                    )}
                  </motion.span>
                  <span className="block min-w-0 overflow-hidden">
                    <motion.span variants={wipeBox} className="block overflow-hidden">
                      <motion.span variants={wipeIn} className={`display sign chalk block leading-[1.02] ${size(row.name)}`}>
                        {row.name}
                      </motion.span>
                    </motion.span>
                  </span>
                  <motion.span variants={dots} className="chalk-dots mb-2 h-1 min-w-4 flex-1 origin-left self-end" aria-hidden />
                  <motion.span variants={pop} className="script chalk-warm shrink-0 whitespace-nowrap text-[clamp(1.15rem,5vw,1.7rem)] leading-none">
                    <span className="mr-1 text-[0.7em]">{d.common.from}</span>
                    {money(row.price)}
                  </motion.span>
                </Link>
              </motion.li>
            ))}
          </ul>

          {more.length > 0 && (
            <motion.div variants={line} className="mt-5 flex flex-wrap gap-2">
              {more.map((m) => (
                <motion.span key={m.id} variants={{ off: { opacity: 0, y: 12 }, on: { opacity: 1, y: 0 } }}>
                  <Link href={`${href("/menu")}#${m.id}`} className="chalk chalk-pill inline-flex min-h-11 items-center px-4 text-[0.98rem] font-semibold transition-colors">
                    {m.name}
                  </Link>
                </motion.span>
              ))}
            </motion.div>
          )}

          <motion.div variants={{ off: { opacity: 0, y: 16 }, on: { opacity: 1, y: 0 } }} className="mt-7">
            <Link href={href("/menu")} className="btn btn-lg btn-block">
              {c.all}
              <Icon name="arrow" size={20} />
            </Link>
          </motion.div>

          {/* chalk doodles in the corners */}
          <svg viewBox="0 0 60 60" className="chalk-soft pointer-events-none absolute right-3 top-3 w-10 md:w-14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <motion.path variants={draw} d="M30 6l6 17h18l-14 11 5 18-15-11-15 11 5-18L6 23h18z" />
          </svg>
          <svg viewBox="0 0 70 60" className="chalk-soft pointer-events-none absolute bottom-[5.6rem] right-4 hidden w-16 sm:block" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <motion.path variants={draw} d="M6 14c20-8 40-8 58 0L36 56zM14 12c2 6 8 8 14 6M40 20a4 4 0 1 0 .1 0M28 30a3 3 0 1 0 .1 0" />
          </svg>
        </motion.div>
        </MotionConfig>
      </div>
    </section>
  );
}
