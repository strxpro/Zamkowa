"use client";
import { useI18n } from "@/components/i18n";
import { GoogleG, Icon } from "@/components/ui/icon";
import { Stars } from "@/components/ui/stars";
import { plural, score } from "./format";

/**
 * "Opinie w Google" — a plain link to the restaurant's Google profile, shown to every guest whatever
 * they rated. The score next to it is typed in by the owner in the panel (settings.contact.googleRating /
 * googleCount) and labelled "wg Google"; nothing is fetched from Google.
 * The pill carries its own theme, so it looks the same on every section colour.
 */
export function GoogleButton({ url, rating, count, className = "" }: { url: string; rating?: number; count?: number; className?: string }) {
  const { d, locale } = useI18n();
  const g = d.reviews.google;
  const hasScore = typeof rating === "number" && rating > 0;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      data-theme="paper"
      className={`group inline-flex min-h-16 max-w-full items-center gap-3.5 rounded-full bg-card py-2 pl-2.5 pr-5 text-left text-fg shadow-[inset_0_0_0_1.5px_var(--line),0_18px_36px_-24px_rgb(26_19_23/0.55)] transition-transform duration-300 ease-[var(--ease-expo)] hover:-translate-y-0.5 active:scale-[0.97] ${className}`}
    >
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-white shadow-[inset_0_0_0_1px_var(--line)]">
        <GoogleG size={24} />
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-[1.05rem] font-semibold">{g.button}</span>
        {hasScore && (
          <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm text-muted">
            <span className="tnum font-semibold text-fg">{score(rating, locale)}</span>
            <Stars value={rating} size={14} className="text-saffron" />
            <span>{g.by}</span>
            {typeof count === "number" && count > 0 && <span className="tnum whitespace-nowrap">({plural(count, g.count, locale)})</span>}
          </span>
        )}
      </span>
      <Icon name="arrowUpRight" size={20} className="shrink-0 text-muted transition-transform duration-300 ease-[var(--ease-expo)] group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
    </a>
  );
}
