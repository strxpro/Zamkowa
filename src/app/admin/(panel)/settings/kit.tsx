"use client";
/** Shared pieces of the settings screen: collapsible card, draft state, save bar. */
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { Dots } from "@/components/ui/controls";
import { Icon, type IconName } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { Card } from "../ui";
import { StickyBar } from "../form-kit";

export type Result = { ok: string } | { error: string };

/**
 * Form state of one card. `source` is what the server has; `draft` is what the owner is typing.
 * Fresh data from the server replaces the draft only while nothing is being edited.
 */
export function useDraft<T>(source: T) {
  const key = JSON.stringify(source);
  const [base, setBase] = useState(source);
  const [draft, setDraft] = useState(source);
  const dirty = JSON.stringify(draft) !== JSON.stringify(base);
  const seen = useRef(key);
  const dirtyNow = useRef(dirty);
  useEffect(() => {
    dirtyNow.current = dirty;
  }, [dirty]);
  useEffect(() => {
    if (seen.current === key) return;
    seen.current = key;
    const next = JSON.parse(key) as T;
    setBase(next);
    if (!dirtyNow.current) setDraft(next);
  }, [key]);
  return {
    draft,
    dirty,
    set: (patch: Partial<T>) => setDraft((d) => ({ ...d, ...patch })),
    replace: setDraft,
    reset: () => setDraft(base),
    /** the draft was saved: it is the new starting point */
    commit: () => setBase(draft),
  };
}

/** Runs a save action: dots on the button, a toast with the answer, fresh data afterwards. */
export function useSave() {
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<Result>, onOk?: () => void) => {
    setBusy(true);
    try {
      const r = await action();
      if ("error" in r) {
        toast(r.error, { tone: "bad" });
        return false;
      }
      toast(r.ok);
      onOk?.();
      router.refresh();
      return true;
    } catch {
      toast("Nie udało się zapisać. Sprawdź internet i spróbuj jeszcze raz.", { tone: "bad" });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

/** One settings card: a big tappable header (icon, title, what is set now) that opens the form below. */
export function Section({ id, icon, title, summary, open, onToggle, dirty, children }: { id: string; icon: IconName; title: string; summary: ReactNode; open: boolean; onToggle: () => void; dirty?: boolean; children: ReactNode }) {
  return (
    <Card pad={false}>
      {/* the site's 5rem scroll padding is for its fixed header; the panel has none */}
      <div id={id} className="-scroll-mt-16">
        <button type="button" aria-expanded={open} aria-controls={`${id}-panel`} onClick={onToggle} className="flex min-h-[4.5rem] w-full items-center gap-3 rounded-[1.75rem] p-4 text-left transition active:scale-[0.99] sm:gap-4 sm:px-6 sm:py-5">
          <span className={`grid size-11 shrink-0 place-items-center rounded-2xl transition-colors ${open ? "bg-accent text-on-accent" : "bg-fg/6 text-fg"}`}>
            <Icon name={icon} size={22} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className="display text-[1.35rem] leading-tight sm:text-2xl">{title}</span>
              {dirty && <span className="rounded-full bg-saffron/30 px-2 py-0.5 text-xs font-bold">niezapisane</span>}
            </span>
            <span className={`mt-0.5 block text-sm text-muted ${open ? "" : "truncate"}`}>{summary}</span>
          </span>
          <Icon name="chevronDown" size={22} className={`shrink-0 text-muted transition-transform duration-300 ${open ? "rotate-180" : ""}`} />
        </button>
        <motion.div id={`${id}-panel`} role="region" aria-label={title} initial={false} animate={open ? { opacity: 1, y: 0 } : { opacity: 0, y: -8 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }} className={open ? "px-4 pb-4 sm:px-6 sm:pb-6" : "hidden"}>
          <div className="hairline mb-5" />
          {children}
        </motion.div>
      </div>
    </Card>
  );
}

/**
 * The card's own "Zapisz": while something is changed it floats above the tab bar so it is always
 * within thumb reach; with nothing to save it is a quiet "everything is saved" line.
 */
export function SaveBar({ dirty, busy, onSave, onReset, label = "Zapisz" }: { dirty: boolean; busy: boolean; onSave: () => void; onReset: () => void; label?: string }) {
  if (!dirty)
    return (
      <p className="mt-6 flex items-center gap-2 text-sm font-semibold text-muted">
        <Icon name="check" size={18} /> Wszystko zapisane
      </p>
    );
  return (
    <StickyBar className="mt-6">
      <button type="button" className="btn btn-ghost" onClick={onReset} disabled={busy}>
        Cofnij
      </button>
      <button type="button" className="btn btn-lg min-w-0 flex-1" onClick={onSave} disabled={busy}>
        {busy ? <Dots /> : label}
      </button>
    </StickyBar>
  );
}

/** A switch with a title and one line of explanation — the whole row is the label. */
export function SwitchRow({ title, text, checked, onChange }: { title: string; text?: ReactNode; checked: boolean; onChange: (next: boolean) => void }) {
  return (
    <div className="flex items-center gap-4 rounded-2xl bg-fg/4 p-4">
      <div className="min-w-0 flex-1">
        <p className="font-bold">{title}</p>
        {text && <p className="mt-0.5 text-sm text-muted">{text}</p>}
      </div>
      <button type="button" role="switch" aria-checked={checked} aria-label={title} onClick={() => onChange(!checked)} className={`relative h-8 w-14 shrink-0 rounded-full transition-colors duration-300 ${checked ? "bg-ok" : "bg-fg/20"}`}>
        <span className={`absolute left-1 top-1 size-6 rounded-full bg-white shadow transition-transform duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] ${checked ? "translate-x-6" : ""}`} />
      </button>
    </div>
  );
}

/** Plain text field with a label (and an optional hint below). */
export function TextField({
  label,
  value,
  onChange,
  hint,
  className = "",
  ...input
}: { label: string; value: string; onChange: (v: string) => void; hint?: ReactNode; className?: string } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "className">) {
  return (
    <label className={`field min-w-0 ${className}`}>
      <span>{label}</span>
      <input className="input" autoComplete="off" {...input} value={value} onChange={(e) => onChange(e.target.value)} />
      {hint && <small className="text-sm text-muted">{hint}</small>}
    </label>
  );
}
