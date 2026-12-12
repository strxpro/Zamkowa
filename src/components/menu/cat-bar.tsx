"use client";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { getImageProps } from "next/image";

export type Cat = { id: string; name: string; count: number; /** picture of the category (a cut-out) */ src?: string };

/** The small picture of a category; an empty box keeps the grid even when there is none. */
export function CatPic({ src, size = 56 }: { src?: string; size?: number }) {
  if (!src)
    return (
      <span aria-hidden className="grid shrink-0 place-items-center rounded-full bg-fg/8 text-muted" style={{ width: size, height: size }}>
        <Icon name="utensils" size={Math.round(size * 0.42)} />
      </span>
    );
  const { props } = getImageProps({ src, alt: "", width: size * 2, height: size * 2, sizes: `${size}px` });
  return <img {...props} alt="" loading="lazy" decoding="async" className="shrink-0 object-contain" style={{ width: size, height: size }} />;
}

/**
 * Which category is on screen. `anchor(id)` is the DOM id of a category's section; while the page
 * is being scrolled to a picked category the observer is ignored, so the label does not flicker.
 */
export function useActiveCat(ids: string[], anchor: (id: string) => string = (id) => id, off = false) {
  const [active, setActive] = useState(ids[0] ?? "");
  const jumping = useRef(0);
  const key = ids.join("|");
  useEffect(() => {
    if (off) return;
    const back = new Map(key.split("|").map((id) => [anchor(id), id]));
    const io = new IntersectionObserver(
      (entries) => {
        if (Date.now() < jumping.current) return;
        for (const e of entries) if (e.isIntersecting) setActive(back.get(e.target.id) ?? "");
      },
      { rootMargin: "-22% 0px -68% 0px" },
    );
    for (const domId of back.keys()) {
      const el = document.getElementById(domId);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
    // `anchor` only renames ids: it does not change between renders in a way that matters here
  }, [key, off]);
  const jump = (id: string) => {
    setActive(id);
    jumping.current = Date.now() + 900;
    document.getElementById(anchor(id))?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return { active, jump };
}

/**
 * "Where am I" for a long menu: one pill that sticks under the header and names the category on
 * screen. Tap it and all categories open as a grid (nothing to scroll sideways); tap one to go there.
 */
export function CatBar({ cats, active, onPick, className = "" }: { cats: Cat[]; active: string; onPick: (id: string) => void; className?: string }) {
  const { d } = useI18n();
  const [open, setOpen] = useState(false);
  const now = cats.find((c) => c.id === active) ?? cats[0];
  if (!now) return null;

  return (
    <>
      <div className={`pointer-events-none sticky top-[calc(var(--header-h)+1.6rem)] z-30 ${className}`}>
        <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`${d.menu.categories}: ${now.name}`} data-theme="ink" className="pointer-events-auto flex min-h-13 w-full items-center gap-3 rounded-full bg-bg py-1.5 pl-2 pr-4 text-left text-fg shadow-[4px_8px_18px_-6px_rgb(20_6_8/0.6)] transition-transform duration-200 active:scale-[0.98] sm:w-auto sm:min-w-72">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-on-accent">
            <Icon name="grid" size={18} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[0.72rem] font-semibold uppercase leading-none tracking-[0.14em] text-muted">{d.menu.categories}</span>
            <span key={now.id} className="cat-now mt-1 block truncate text-[1.08rem] font-semibold leading-none">
              {now.name}
            </span>
          </span>
          <span className="tnum rounded-full bg-fg/12 px-2.5 py-1 text-sm font-semibold">{now.count}</span>
          <Icon name="chevronDown" size={18} className="shrink-0 opacity-70" />
        </button>
      </div>

      <Sheet open={open} onClose={() => setOpen(false)} title={d.menu.categories}>
        <CatGrid
          cats={cats}
          active={active}
          onPick={(id) => {
            setOpen(false);
            // let the sheet give the page its scroll back first
            setTimeout(() => onPick(id), 60);
          }}
        />
      </Sheet>
    </>
  );
}

/** All categories as big buttons: picture, name, how many dishes. Two per row on a phone. */
export function CatGrid({ cats, active, onPick, dense = false, className = "" }: { cats: Cat[]; active?: string; onPick: (id: string) => void; /** lower buttons on wide screens (a sidebar) */ dense?: boolean; className?: string }) {
  return (
    <ul className={`grid grid-cols-2 gap-2.5 pb-2 sm:grid-cols-3 ${className}`}>
      {cats.map((c) => {
        const on = c.id === active;
        return (
          <li key={c.id}>
            <button type="button" onClick={() => onPick(c.id)} aria-current={on ? "true" : undefined} className={`flex min-h-[4.5rem] w-full items-center gap-2.5 rounded-2xl px-2.5 py-2 text-left ${dense ? "lg:min-h-[3.4rem] lg:py-1" : ""} transition-[background-color,transform] duration-200 active:scale-[0.97] ${on ? "bg-accent text-on-accent" : "bg-fg/6 hover:bg-fg/10"}`}>
              {c.src ? <CatPic src={c.src} size={44} /> : null}
              <span className={`min-w-0 flex-1 ${c.src ? "" : "pl-1"}`}>
                <span className="block hyphens-auto font-semibold leading-tight [overflow-wrap:anywhere]">{c.name}</span>
                <span className={`tnum text-sm ${on ? "opacity-80" : "text-muted"} ${dense ? "lg:hidden" : ""}`}>{c.count}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
