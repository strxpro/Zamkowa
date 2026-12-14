"use client";
import { MotionConfig, motion } from "motion/react";
import { useState } from "react";
import { useI18n } from "@/components/i18n";
import { PhotoThumb } from "@/components/ui/photo-lightbox";
import { Stars } from "@/components/ui/stars";
import type { Review } from "@/lib/types";
import { dayOf } from "./format";

type WallReview = Pick<Review, "id" | "rating" | "name" | "text" | "photo" | "reply" | "createdAt" | "demo">;

/** Card colours repeat in this order, so a column of reviews reads like a stack of coloured notes. */
const LOOKS = [
  { theme: "paper", stars: "text-wine" },
  { theme: "wine", stars: "text-saffron" },
  { theme: "cream", stars: "text-tomato" },
  { theme: "plum", stars: "text-saffron" },
  { theme: "paper", stars: "text-wine" },
  { theme: "forest", stars: "text-saffron" },
] as const;

/** names stored when the guest left the field empty: shown in the reader's own language */
const NO_NAME = new Set(["", "Gość", "Guest", "Ospite"]);
const PAGE = 9;

/**
 * Published reviews as a wall of coloured cards that rise into place while you scroll. Short reviews
 * are set big, like a pull quote; a guest's photo is a thumbnail that fills the screen when tapped;
 * the owner's reply sits under the review it answers. Sample rows from the seed carry a small
 * "przykład" tag (and never a photo). Review text is always rendered as plain text.
 * `limit` shows only the first few (home page); without it the wall pages itself with "show more".
 */
export function ReviewWall({ reviews, limit }: { reviews: WallReview[]; limit?: number }) {
  const { d } = useI18n();
  const [shown, setShown] = useState(PAGE);
  const list = reviews.slice(0, limit ?? shown);
  const rest = limit ? 0 : reviews.length - list.length;

  // a wall with one or two notes on it has as many columns as notes: no empty third of the screen
  const few = list.length < 3;
  const cols = list.length >= 3 ? "sm:columns-2 lg:columns-3" : list.length === 2 ? "sm:columns-2" : "max-w-3xl";

  return (
    <div>
      {/* reduced motion: the cards only fade in, nothing travels */}
      <MotionConfig reducedMotion="user">
        <ul className={`gap-4 [column-fill:balance] lg:gap-5 ${cols}`}>
          {list.map((r, i) => (
            <Card key={r.id} review={r} index={i} roomy={few} />
          ))}
        </ul>
      </MotionConfig>
      {rest > 0 && (
        <div className="mt-8 flex justify-center">
          <button type="button" className="btn btn-ghost" onClick={() => setShown((n) => n + PAGE)}>
            {d.reviews.list.more}
            <span className="tnum text-muted">+{rest}</span>
          </button>
        </div>
      )}
    </div>
  );
}

function Card({ review: r, index, roomy = false }: { review: WallReview; index: number; /** few cards on the wall: each is wide, so its text is set larger */ roomy?: boolean }) {
  const { d, locale } = useI18n();
  const look = LOOKS[index % LOOKS.length];
  const text = r.text.trim();
  const big = text.length > 0 && text.length <= 90;
  const tilt = index % 2 ? 1.6 : -1.6;

  return (
    <motion.li
      data-theme={look.theme}
      className={`relative mb-4 break-inside-avoid overflow-hidden rounded-[var(--r-xl)] p-6 text-fg shadow-[0_1px_0_var(--line),0_26px_50px_-36px_rgb(26_19_23/0.5)] sm:p-7 lg:mb-5 ${look.theme === "paper" ? "bg-card" : "bg-bg"}`}
      initial={{ opacity: 0, y: 36, rotate: tilt }}
      whileInView={{ opacity: 1, y: 0, rotate: 0 }}
      viewport={{ once: true, margin: "0px 0px -8% 0px" }}
      transition={{ type: "spring", stiffness: 170, damping: 22, delay: (index % 3) * 0.07 }}
    >
      {/* a big quotation mark set in the display face, more texture than text */}
      <span aria-hidden="true" className="display pointer-events-none absolute -right-1 -top-7 select-none text-[9rem] leading-none opacity-[0.09]">
        ”
      </span>

      <div className="relative flex items-center justify-between gap-3">
        <Stars value={r.rating} size={text ? 20 : 30} className={look.stars} />
        {r.demo && <span className="chip">{d.reviews.sample}</span>}
      </div>

      {text && <p className={`relative mt-4 whitespace-pre-line break-words ${big ? "display t-3" : roomy ? "text-[1.06rem] leading-relaxed lg:text-[1.3rem] lg:leading-[1.5]" : "text-[1.06rem] leading-relaxed"}`}>{text}</p>}

      {r.photo && !r.demo && (
        <div className="relative mt-4">
          <PhotoThumb src={r.photo} label={d.reviews.photo.alt} openLabel={d.reviews.photo.open} closeLabel={d.reviews.photo.close} className="h-32 sm:h-36" />
        </div>
      )}

      <p className="relative mt-5 flex flex-wrap items-baseline gap-x-2 text-sm">
        <span className="text-base font-semibold">{NO_NAME.has(r.name.trim()) ? d.reviews.guest : r.name}</span>
        <time dateTime={r.createdAt} className="text-muted">
          {dayOf(r.createdAt, locale)}
        </time>
      </p>

      {r.reply?.text && (
        <div className="relative mt-5 rounded-lg bg-fg/8 p-4">
          <p className="eyebrow flex items-center gap-2 text-muted">
            <span className="dot text-accent" />
            {d.reviews.list.reply}
          </p>
          <p className="mt-2 whitespace-pre-line break-words text-base leading-relaxed">{r.reply.text}</p>
        </div>
      )}
    </motion.li>
  );
}
