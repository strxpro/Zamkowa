"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Dots } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import type { Settings } from "@/lib/types";
import { cx } from "@/lib/util";
import { ActionButton } from "../ui-client";
import { newPosKey, newPosSecret, savePos, sendTest } from "./actions";

/** Copies `text`; the label turns into "Skopiowane" for a moment. `icon` = small square button. */
export function CopyButton({ text, label = "Kopiuj", icon = false, className }: { text: string; label?: string; icon?: boolean; className?: string }) {
  const [done, setDone] = useState(false);
  const toast = useToast();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1600);
    } catch {
      toast("Nie udało się skopiować — zaznacz tekst i skopiuj ręcznie.", { tone: "bad" });
    }
  };
  if (icon)
    return (
      <button type="button" onClick={copy} aria-label={label} title={label} className={cx("grid size-10 place-items-center rounded-full bg-card shadow-[0_0_0_1px_var(--line)] active:scale-95", className)}>
        <Icon name={done ? "check" : "copy"} size={16} />
      </button>
    );
  return (
    <button type="button" onClick={copy} className={className ?? "btn btn-sm btn-soft"}>
      <Icon name={done ? "check" : "copy"} size={16} /> {done ? "Skopiowane" : label}
    </button>
  );
}

/** A secret value: dots until "Pokaż", copy, and a two-tap "new one". */
function SecretRow({ label, hint, value, renew }: { label: string; hint: string; value: string; renew: () => Promise<{ ok?: string; error?: string }> }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="rounded-2xl bg-fg/[0.05] p-3.5">
      <p className="font-semibold">{label}</p>
      <p className="text-sm text-muted">{hint}</p>
      <p className="mt-2 break-all rounded-xl bg-card px-3 py-2.5 font-mono text-[0.92rem] shadow-[inset_0_0_0_1px_var(--line)]">{value ? (shown ? value : "•".repeat(Math.min(28, value.length))) : "— pojawi się po włączeniu —"}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className="btn btn-sm btn-soft" onClick={() => setShown((v) => !v)} disabled={!value}>
          <Icon name="eye" size={16} /> {shown ? "Ukryj" : "Pokaż"}
        </button>
        {value && <CopyButton text={value} />}
        <ActionButton className="btn btn-sm btn-ghost" confirm="Stary przestanie działać. Na pewno?" action={renew}>
          <Icon name="refresh" size={16} /> Nowy
        </ActionButton>
      </div>
    </div>
  );
}

function Switch({ on, onChange, title, text }: { on: boolean; onChange: (v: boolean) => void; title: string; text: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex min-h-14 w-full items-center justify-between gap-4 rounded-2xl bg-fg/[0.05] p-3.5 text-left">
      <span>
        <b>{title}</b>
        <span className="block text-sm text-muted">{text}</span>
      </span>
      <span className={cx("relative h-8 w-14 shrink-0 rounded-full transition-colors duration-300", on ? "bg-ok" : "bg-fg/20")}>
        <span className={cx("absolute left-1 top-1 size-6 rounded-full bg-paper shadow transition-transform duration-300", on && "translate-x-6")} />
      </span>
    </button>
  );
}

type Pos = Settings["integrations"]["pos"];

/** The till connection: switch, vendor name, where we send our events, the two confirmations, keys. */
export function PosForm({ pos }: { pos: Pos }) {
  const router = useRouter();
  const toast = useToast();
  const [f, setF] = useState({ enabled: pos.enabled, provider: pos.provider, webhookUrl: pos.webhookUrl, requireConfirm: pos.requireConfirm, confirmOutgoing: pos.confirmOutgoing !== false });
  const [busy, start] = useTransition();
  const [testing, startTest] = useTransition();
  const saved = { enabled: pos.enabled, provider: pos.provider, webhookUrl: pos.webhookUrl, requireConfirm: pos.requireConfirm, confirmOutgoing: pos.confirmOutgoing !== false };
  const dirty = JSON.stringify(f) !== JSON.stringify(saved);
  const put = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((prev) => ({ ...prev, [k]: v }));
  const save = () =>
    start(async () => {
      const r = await savePos(f);
      if (r.error) return void toast(r.error, { tone: "bad" });
      toast(r.ok ?? "Zapisane", { icon: "check" });
      router.refresh();
    });

  return (
    <div className="space-y-3">
      <Switch on={f.enabled} onChange={(v) => put("enabled", v)} title="Połączenie z kasą włączone" text="Wyłączone: kasa dostaje odmowę, a my nic do niej nie wysyłamy. Strona i ekran obsługi działają bez kasy." />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="field">
          <span>Nazwa systemu kasowego (dla porządku)</span>
          <input className="input" value={f.provider} maxLength={60} onChange={(e) => put("provider", e.target.value)} placeholder="np. GoPOS, POSbistro, S4H" autoComplete="off" />
        </label>
        <label className="field">
          <span>Adres webhooka kasy (tu wysyłamy nasze zdarzenia)</span>
          <input className="input" value={f.webhookUrl} maxLength={400} onChange={(e) => put("webhookUrl", e.target.value)} placeholder="https://…" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} />
        </label>
      </div>
      <Switch on={f.requireConfirm} onChange={(v) => put("requireConfirm", v)} title="Zmiany z kasy czekają na moje potwierdzenie" text="Gdy kasa zmienia cenę albo dostępność dania, najpierw pytamy Cię tutaj i na Telegramie. Stan stolików wchodzi zawsze od razu." />
      <Switch on={f.confirmOutgoing} onChange={(v) => put("confirmOutgoing", v)} title="Moje zmiany idą do kasy dopiero po ✅" text="Zmiana menu albo godzin z panelu lub Telegrama czeka na jeszcze jedno potwierdzenie, zanim trafi do kasy." />

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button type="button" className="btn" onClick={save} disabled={busy || !dirty}>
          {busy ? <Dots /> : "Zapisz ustawienia kasy"}
        </button>
        <button
          type="button"
          className="btn btn-soft"
          disabled={testing || dirty || !pos.webhookUrl}
          title={dirty ? "Najpierw zapisz zmiany" : !pos.webhookUrl ? "Najpierw wpisz adres webhooka" : undefined}
          onClick={() =>
            startTest(async () => {
              const r = await sendTest();
              toast(r.error ?? r.ok ?? "Wysłano", r.error ? { tone: "bad" } : { icon: "check" });
              router.refresh();
            })
          }
        >
          {testing ? <Dots /> : "Wyślij testowe zdarzenie"}
        </button>
        {dirty && <span className="text-sm text-muted">Masz niezapisane zmiany.</span>}
      </div>

      <div className="grid gap-3 pt-2 sm:grid-cols-2">
        <SecretRow label="Klucz API" hint="Kasa wysyła go w nagłówku x-api-key przy każdym wywołaniu." value={pos.apiKey} renew={newPosKey} />
        <SecretRow label="Sekret podpisu" hint="Do podpisywania zdarzeń w obie strony (x-signature)." value={pos.secret} renew={newPosSecret} />
      </div>
    </div>
  );
}
