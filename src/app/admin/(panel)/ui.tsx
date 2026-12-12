/**
 * Panel building blocks (server-safe: no hooks). Client-side pieces live in ui-client.tsx.
 * Everything is sized for thumbs first: rows are at least 56 px tall, buttons 44 px+.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/icon";

/** Page frame: big serif title, optional subtitle / back link / actions on the right. */
export function Page({ title, subtitle, actions, back, children }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: { href: string; label: string }; children: ReactNode }) {
  return (
    <div>
      {back && (
        <Link href={back.href} className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-fg">
          <Icon name="chevron" size={16} className="rotate-180" /> {back.label}
        </Link>
      )}
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3 lg:mb-8">
        <div className="min-w-0">
          <h1 className="display text-[2.4rem] leading-none lg:text-6xl">{title}</h1>
          {subtitle && <p className="mt-2 text-muted">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      <div className="flex flex-col gap-5">{children}</div>
    </div>
  );
}

export function Card({ children, className = "", pad = true, theme }: { children: ReactNode; className?: string; pad?: boolean; theme?: string }) {
  return (
    <section data-theme={theme} className={`rounded-[1.75rem] bg-card text-fg shadow-[0_1px_0_var(--line),0_18px_40px_-30px_rgb(26_19_23/0.35)] ${theme ? "bg-bg" : ""} ${pad ? "p-4 sm:p-6" : ""} ${className}`}>
      {children}
    </section>
  );
}

export function SectionTitle({ children, action, className = "" }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={`mb-3 flex items-center justify-between gap-3 ${className}`}>
      <h2 className="display text-2xl">{children}</h2>
      {action}
    </div>
  );
}

/** Big number tile for the dashboard. */
export function Stat({ label, value, hint, icon, href, theme }: { label: string; value: ReactNode; hint?: ReactNode; icon?: IconName; href?: string; theme?: string }) {
  const inner = (
    <>
      <div className="flex items-center justify-between gap-2 text-sm font-semibold text-muted">
        {label}
        {icon && <Icon name={icon} size={20} />}
      </div>
      <div className="display tnum mt-2 text-4xl leading-none sm:text-5xl">{value}</div>
      {hint && <div className="mt-2 text-sm text-muted">{hint}</div>}
    </>
  );
  const cls = `block rounded-[1.75rem] p-4 sm:p-5 ${theme ? "bg-bg text-fg" : "bg-card text-fg"} shadow-[0_1px_0_var(--line)] transition active:scale-[0.98]`;
  return href ? (
    <Link href={href} data-theme={theme} className={cls}>
      {inner}
    </Link>
  ) : (
    <div data-theme={theme} className={cls}>
      {inner}
    </div>
  );
}

export type Tone = "ok" | "warn" | "bad" | "info" | "muted" | "accent";
const tones: Record<Tone, string> = {
  ok: "bg-ok/15 text-[#1d6b42]",
  warn: "bg-warn/20 text-[#8a5210]",
  bad: "bg-bad/15 text-bad",
  info: "bg-plum/12 text-plum",
  muted: "bg-fg/8 text-muted",
  accent: "bg-accent text-on-accent",
};
export function Badge({ children, tone = "muted", dot = false }: { children: ReactNode; tone?: Tone; dot?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${tones[tone]}`}>
      {dot && <span className="dot dot-live" />}
      {children}
    </span>
  );
}

export function Empty({ icon = "sparkle", title, text, action }: { icon?: IconName; title: string; text?: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid place-items-center rounded-[1.75rem] border-2 border-dashed border-line px-6 py-12 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-fg/6 text-muted">
        <Icon name={icon} size={26} />
      </span>
      <p className="display mt-4 text-2xl">{title}</p>
      {text && <p className="mt-1.5 max-w-sm text-muted">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** One line of a list: leading (icon / avatar / time), title + subtitle, trailing (badge / price / chevron). */
export function Row({ leading, title, subtitle, trailing, href, className = "" }: { leading?: ReactNode; title: ReactNode; subtitle?: ReactNode; trailing?: ReactNode; href?: string; className?: string }) {
  const inner = (
    <>
      {leading && <div className="shrink-0">{leading}</div>}
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold">{title}</div>
        {subtitle && <div className="truncate text-sm text-muted">{subtitle}</div>}
      </div>
      {trailing && <div className="flex shrink-0 items-center gap-2">{trailing}</div>}
      {href && <Icon name="chevron" size={18} className="shrink-0 text-muted" />}
    </>
  );
  const cls = `flex min-h-14 items-center gap-3 border-b border-line py-3 last:border-0 ${href ? "transition hover:bg-fg/4 active:bg-fg/6 -mx-2 px-2 rounded-xl" : ""} ${className}`;
  return href ? (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

/** Round avatar with initials (staff, guests). */
export function Avatar({ name, src, accent = "wine", size = 44 }: { name: string; src?: string; accent?: string; size?: number }) {
  const initials = name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={size} height={size} className="rounded-full object-cover" style={{ width: size, height: size }} />
  ) : (
    <span className="grid place-items-center rounded-full font-bold text-paper" style={{ width: size, height: size, background: `var(--c-${accent})`, fontSize: size * 0.38 }}>
      {initials}
    </span>
  );
}

/** Label + control + hint, stacked. */
export function Field({ label, hint, children, className = "" }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={`field ${className}`}>
      <span>{label}</span>
      {children}
      {hint && <small className="text-xs text-muted">{hint}</small>}
    </label>
  );
}

/** Yellow strip for things the owner should know (demo data, missing keys…). */
export function Callout({ children, tone = "warn", icon = "info" }: { children: ReactNode; tone?: "warn" | "info" | "ok"; icon?: IconName }) {
  const c = tone === "ok" ? "bg-ok/12" : tone === "info" ? "bg-plum/10" : "bg-saffron/25";
  return (
    <div className={`flex items-start gap-3 rounded-2xl ${c} px-4 py-3 text-sm`}>
      <Icon name={icon} size={20} className="mt-0.5 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
