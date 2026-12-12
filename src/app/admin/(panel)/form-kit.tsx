"use client";
/**
 * Form pieces shared by the dashboard, the menu manager and the settings (owner-facing: big
 * targets, plain words). Generic panel blocks live in ui.tsx / ui-client.tsx.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Dots } from "@/components/ui/controls";
import { Icon, type IconName } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import type { L10n } from "@/lib/i18n";

/* ───────────────────────── money ───────────────────────── */

/** "24,90" · "24.9" · "24" · "24 zł" → 2490 grosze; null when it is not an amount. */
export function parseZl(text: string): number | null {
  const clean = text.replace(/zł/gi, "").replace(/\s+/g, "").replace(",", ".");
  if (!/^\d{1,6}(\.\d{0,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

/** 2490 → "24,90" · 2400 → "24" (what the owner types back into a price field). */
export const zlText = (grosze: number | undefined | null) => (grosze == null ? "" : grosze % 100 === 0 ? String(grosze / 100) : (grosze / 100).toFixed(2).replace(".", ","));

/** "2,5" → 2.5 (kilometres, coordinates); null when it is not a number. */
export function parseDecimal(text: string): number | null {
  const clean = text.replace(/\s+/g, "").replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(clean)) return null;
  return Number(clean);
}

/** Price field: decimal keyboard on phones, comma or dot accepted, "zł" shown inside. */
export function MoneyInput({ value, onChange, placeholder = "0", invalid, label, id, suffix = "zł" }: { value: string; onChange: (v: string) => void; placeholder?: string; invalid?: boolean; label?: string; id?: string; suffix?: string }) {
  return (
    <span className="relative block">
      <input
        id={id}
        aria-label={label}
        aria-invalid={invalid || undefined}
        inputMode="decimal"
        autoComplete="off"
        enterKeyHint="done"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.,-]/g, ""))}
        className={`input tnum !pr-11 ${invalid ? "shadow-[inset_0_0_0_2px_var(--c-bad)]" : ""}`}
      />
      <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted">{suffix}</span>
    </span>
  );
}

/* ───────────────────────── three languages ───────────────────────── */

export type L3 = { pl: string; en: string; it: string };
export const toL3 = (v?: L10n | null): L3 => ({ pl: v?.pl ?? "", en: v?.en ?? "", it: v?.it ?? "" });
export const emptyL3 = (): L3 => ({ pl: "", en: "", it: "" });

/**
 * Typing Polish keeps the other languages in step while they are still untranslated copies
 * (empty or equal to the old Polish text); a real translation is never overwritten.
 */
export const withPl = (v: L3, pl: string): L3 => ({ pl, en: !v.en || v.en === v.pl ? pl : v.en, it: !v.it || v.it === v.pl ? pl : v.it });

/** "Przetłumacz na EN / IT" — fills the English and Italian fields from the Polish ones. */
export function TranslateButton({ onClick, busy, disabled, className = "" }: { onClick: () => void; busy: boolean; disabled?: boolean; className?: string }) {
  return (
    <button type="button" className={`btn btn-soft btn-sm ${className}`} onClick={onClick} disabled={busy || disabled}>
      {busy ? (
        <>
          <Dots /> Tłumaczę…
        </>
      ) : (
        <>
          <Icon name="globe" size={16} /> Przetłumacz na EN / IT
        </>
      )}
    </button>
  );
}

/** Calm note shown next to translate buttons while no AI key is configured. */
export function NoAiHint() {
  return <p className="text-sm text-muted">Automatyczne tłumaczenie korzysta teraz z darmowej usługi, która bywa wolna i czasem nie odpowiada. Możesz po prostu wpisać tekst po angielsku i włosku — a puste pola pokażą gościom wersję polską.</p>;
}

const langName = { pl: "Polski", en: "Angielski", it: "Włoski" } as const;

/** One text in three languages: Polish on top (the one the owner writes), EN / IT below it. */
export function L10nFields({ label, value, onChange, multiline, placeholder, maxLength, error }: { label: string; value: L3; onChange: (v: L3) => void; multiline?: boolean; placeholder?: string; maxLength?: number; error?: string }) {
  const field = (lang: keyof L3) => {
    const common = {
      value: value[lang],
      maxLength,
      placeholder: lang === "pl" ? placeholder : value.pl || undefined,
      lang,
      onChange: (e: { target: { value: string } }) => onChange(lang === "pl" ? withPl(value, e.target.value) : { ...value, [lang]: e.target.value }),
    };
    return multiline ? <textarea rows={lang === "pl" ? 3 : 2} className="input" {...common} /> : <input className="input" autoComplete="off" {...common} />;
  };
  return (
    <div className="flex flex-col gap-2.5">
      <label className="field">
        <span>{label}</span>
        {field("pl")}
        {error && <small className="text-sm font-semibold text-bad">{error}</small>}
      </label>
      <div className={`grid gap-2.5 ${multiline ? "sm:grid-cols-2" : "grid-cols-2"}`}>
        {(["en", "it"] as const).map((lang) => (
          <label key={lang} className="field min-w-0">
            <span className="truncate">{multiline ? `${label} — ${langName[lang].toLowerCase()}` : `po ${lang === "en" ? "angielsku" : "włosku"}`}</span>
            {field(lang)}
          </label>
        ))}
      </div>
    </div>
  );
}

/* ───────────────────────── small controls ───────────────────────── */

/** Compact switch inside a pill with its label — two of them fit side by side on a 360 px phone. */
export function PillSwitch({ on, onChange, label, disabled }: { on: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`inline-flex h-11 min-w-0 items-center gap-2 rounded-full pl-2 pr-3.5 text-sm font-semibold transition-colors disabled:opacity-50 ${on ? "bg-ok/15 text-fg" : "bg-fg/6 text-muted"}`}
    >
      <span className={`relative h-6 w-10 shrink-0 rounded-full transition-colors duration-300 ${on ? "bg-ok" : "bg-fg/25"}`}>
        <span className={`absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow transition-transform duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] ${on ? "translate-x-4" : ""}`} />
      </span>
      <span className="truncate">{label}</span>
    </button>
  );
}

/** Square picture of a dish; a calm placeholder when there is no photo (or the file is missing). */
export function Thumb({ src, size = 52, className = "", icon = "utensils" }: { src?: string; size?: number; className?: string; icon?: IconName }) {
  const [broken, setBroken] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => setBroken(false), [src]);
  // an image that failed before hydration never fires onError: check once after mount
  useEffect(() => {
    const img = ref.current;
    if (img && img.complete && img.naturalWidth === 0) setBroken(true);
  }, [src]);
  const box = `shrink-0 overflow-hidden rounded-2xl bg-fg/6 ${className}`;
  if (!src || broken)
    return (
      <span className={`grid place-items-center text-muted ${box}`} style={{ width: size, height: size }}>
        <Icon name={icon} size={Math.round(size * 0.42)} />
      </span>
    );
  return (
    <span className={`block ${box}`} style={{ width: size, height: size }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={ref} src={src} alt="" width={size} height={size} loading="lazy" decoding="async" className="size-full object-cover" onError={() => setBroken(true)} />
    </span>
  );
}

/**
 * The primary action of a form: sticks to the bottom of the screen just above the phone's tab bar
 * (and to the bottom of the window on desktop) while its section is in view.
 */
export function StickyBar({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`sticky bottom-[calc(5.1rem+env(safe-area-inset-bottom))] z-20 -mx-1 flex flex-wrap items-center gap-2 rounded-[1.6rem] p-1.5 glass lg:bottom-4 ${className}`}>{children}</div>;
}

/** "Na pewno?" as a small sheet: one clear question, the dangerous button on top, an easy way back. */
export function ConfirmSheet({
  open,
  onClose,
  title,
  children,
  confirmLabel,
  onConfirm,
  busy,
  danger = true,
  cancelLabel = "Nie, wróć",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  busy?: boolean;
  danger?: boolean;
  cancelLabel?: string;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title} size="sm">
      {children && <div className="text-muted">{children}</div>}
      <div className="mt-5 flex flex-col gap-2">
        <button type="button" className="btn btn-lg btn-block" style={danger ? { ["--btn-bg" as string]: "var(--c-bad)", ["--btn-fg" as string]: "var(--c-paper)" } : undefined} onClick={onConfirm} disabled={busy}>
          {busy ? <Dots /> : confirmLabel}
        </button>
        <button type="button" className="btn btn-ghost btn-block" onClick={onClose} disabled={busy}>
          {cancelLabel}
        </button>
      </div>
    </Sheet>
  );
}

/** Small uppercase label above a group of fields. */
export function GroupLabel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`eyebrow text-muted ${className}`}>{children}</p>;
}
