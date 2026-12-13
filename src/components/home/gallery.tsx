"use client";
import { Accent, plain } from "@/components/ui/accent";
import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "@/components/i18n";
import { Icon } from "@/components/ui/icon";
import { useMorph, useOverlay } from "@/components/ui/morph";

export type Shot = { src: string; /** "3/2", "3/4" … */ ratio: string };

const num = (ratio: string) => {
  const [w, h] = ratio.split("/").map(Number);
  return w / h;
};
/** how crooked each picture hangs, in degrees (repeats) */
const TILT = [-1.4, 1.1, 0.8, -0.9, 1.5, -1.1];

type Open = { i: number; from: HTMLElement | null };

/** one framed photograph on its nail; a tap makes it grow out of the frame */
function Hang({ shot, i, n, label, sizes, onOpen, className = "" }: { shot: Shot; i: number; n: number; label: string; sizes: string; onOpen: (o: Open) => void; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "0px 0px -6% 0px" }} transition={{ type: "spring", stiffness: 110, damping: 18, delay: (i % 2) * 0.07 }}>
      <button type="button" onClick={(e) => onOpen({ i, from: e.currentTarget.querySelector<HTMLElement>(".frame-pic") })} aria-label={`${label} ${i + 1}/${n}`} className="frame block w-full transition-transform duration-500 ease-[var(--ease-expo)] active:scale-[0.97] md:hover:!rotate-0" style={{ rotate: `${TILT[i % TILT.length]}deg` }}>
        <span className="frame-pic block" style={{ aspectRatio: shot.ratio }}>
          <Image src={shot.src} alt="" fill sizes={sizes} className="object-cover" />
        </span>
      </button>
    </motion.div>
  );
}

/**
 * The pictures on the wall, hung salon-style (nothing scrolls sideways). The first photograph is
 * the big one under the picture light, two smaller ones keep it company, the rest follow in
 * columns. Tap one and it grows out of its frame to fill the screen; swipe or use the arrows for
 * the next one, tap again and it goes back on its nail.
 */
export function Gallery({ shots }: { shots: Shot[] }) {
  const { d } = useI18n();
  const [open, setOpen] = useState<Open | null>(null);
  const label = plain(d.home.gallery.title);
  const n = shots.length;
  const [lead, ...others] = shots;
  const side = others.slice(0, 2);
  const rest = others.slice(2);

  return (
    <section data-theme="ink" className="section brick overflow-hidden">
      <div className="wrap [--frame:var(--c-oak)]">
        <p className="eyebrow text-accent" data-reveal>
          {d.home.gallery.eyebrow}
        </p>
        <h2 className="display t-1 mt-3" data-reveal>
          <Accent>{d.home.gallery.title}</Accent>
        </h2>

        {lead && (
          <div className="mt-10 grid gap-x-6 md:mt-14 md:gap-x-10 lg:grid-cols-[1.5fr_1fr] lg:gap-x-16">
            <div className="picture-light relative pt-8 md:pt-12">
              <Hang shot={lead} i={0} n={n} label={label} sizes="(max-width: 1023px) 92vw, 700px" onOpen={setOpen} />
            </div>
            {side.length > 0 && (
              <div className="grid grid-cols-2 items-start gap-x-6 pt-9 md:gap-x-10 md:pt-12 lg:grid-cols-[1fr_0.82fr] lg:pt-24">
                {side.map((s, k) => (
                  <Hang key={s.src} shot={s} i={k + 1} n={n} label={label} sizes="(max-width: 1023px) 44vw, 260px" onOpen={setOpen} className={`pt-8 md:pt-12 ${k === 1 ? "lg:mt-28" : ""}`} />
                ))}
              </div>
            )}
          </div>
        )}

        <ul className="mt-9 columns-2 gap-x-6 md:mt-12 md:columns-3 md:gap-x-10 lg:mt-6 lg:columns-4">
          {rest.map((s, k) => (
            <li key={s.src} className="mb-9 break-inside-avoid pt-8 md:mb-12 md:pt-12">
              <Hang shot={s} i={k + 1 + side.length} n={n} label={label} sizes="(max-width: 767px) 44vw, (max-width: 1023px) 30vw, 280px" onOpen={setOpen} />
            </li>
          ))}
        </ul>
        <p className="mt-2 text-muted">{d.home.gallery.note}</p>
      </div>
      <Lightbox shots={shots} open={open} onMove={(i) => setOpen({ i, from: null })} onClose={() => setOpen(null)} />
    </section>
  );
}

function Lightbox({ shots, open, onMove, onClose }: { shots: Shot[]; open: Open | null; onMove: (i: number) => void; onClose: () => void }) {
  const { d } = useI18n();
  const [leaving, setLeaving] = useState(false);
  const { target, back } = useMorph<HTMLDivElement>(!!open, open?.from ?? null);
  const shot = open ? shots[open.i] : null;
  const n = shots.length;

  useEffect(() => {
    if (open) setLeaving(false);
  }, [open]);
  const close = useCallback(async () => {
    setLeaving(true);
    await back();
    onClose();
  }, [back, onClose]);
  useOverlay(!!open, close);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") onMove((open.i + 1) % n);
      if (e.key === "ArrowLeft") onMove((open.i - 1 + n) % n);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, n, onMove]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>
      {open && shot && (
        <div className="fixed inset-0 z-[100] grid place-items-center" role="dialog" aria-modal="true" aria-label={plain(d.home.gallery.title)} data-lenis-prevent>
          <motion.button type="button" aria-label={d.home.gallery.close} className="absolute inset-0 cursor-zoom-out bg-ink/92" initial={{ opacity: 0 }} animate={{ opacity: leaving ? 0 : 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} onClick={close} />
          <motion.div
            ref={target}
            className="relative touch-pan-y overflow-hidden rounded-[3px] shadow-[0_30px_80px_-20px_rgb(0_0_0/0.9)] will-change-transform"
            style={{ aspectRatio: shot.ratio, width: `min(94vw, ${Math.round(82 * num(shot.ratio))}svh)` }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.22}
            dragSnapToOrigin
            onDragEnd={(_, info) => {
              if (info.offset.x < -56 || info.velocity.x < -420) onMove((open.i + 1) % n);
              else if (info.offset.x > 56 || info.velocity.x > 420) onMove((open.i - 1 + n) % n);
            }}
            onClick={close}
          >
            <AnimatePresence initial={false}>
              <motion.div key={shot.src} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
                <Image src={shot.src} alt="" fill sizes="94vw" className="object-cover" draggable={false} priority />
              </motion.div>
            </AnimatePresence>
          </motion.div>

          <motion.div className="pointer-events-none absolute inset-x-0 bottom-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] flex items-center justify-center gap-4" initial={{ opacity: 0, y: 20 }} animate={{ opacity: leaving ? 0 : 1, y: 0 }} exit={{ opacity: 0 }}>
            <button type="button" onClick={() => onMove((open.i - 1 + n) % n)} aria-label={d.home.gallery.prev} className="pointer-events-auto grid size-12 place-items-center rounded-full bg-paper text-ink">
              <Icon name="arrow" size={20} className="rotate-180" />
            </button>
            <span className="tnum min-w-14 text-center font-semibold text-paper">
              {open.i + 1} / {n}
            </span>
            <button type="button" onClick={() => onMove((open.i + 1) % n)} aria-label={d.home.gallery.next} className="pointer-events-auto grid size-12 place-items-center rounded-full bg-paper text-ink">
              <Icon name="arrow" size={20} />
            </button>
          </motion.div>
          <motion.button type="button" onClick={close} aria-label={d.home.gallery.close} className="absolute right-4 top-[calc(env(safe-area-inset-top,0px)+0.75rem)] grid size-11 place-items-center rounded-full bg-paper text-ink" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: leaving ? 0 : 1, scale: 1 }} exit={{ opacity: 0 }}>
            <Icon name="x" size={20} />
          </motion.button>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
