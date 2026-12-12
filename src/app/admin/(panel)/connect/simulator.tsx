"use client";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dots } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";

type Plan = { ok: boolean; error?: string; reply?: string; lines?: string[]; problems?: string[]; actions?: unknown[]; instant?: boolean; by?: string; planId?: string | null };
type Applied = { ok: boolean; error?: string; applied?: number; notes?: string[]; failed?: number; undoId?: string };

const EXAMPLES = ["Nie ma dziś carbonary", "Margherita 30 cm na 34 zł, 40 cm na 50", "Jutro zamykamy o 18, mamy imprezę", "Baner: kuchnia dziś do 20:00", "Ile dziś zamówień?"];

const RAW_SAMPLE = `{
  "reply": "Wyłączam carbonarę.",
  "actions": [{ "type": "item.available", "id": "makaron-carbonara", "available": false }]
}`;

async function call<T>(body: unknown): Promise<T> {
  const res = await fetch("/api/telegram/simulate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return (await res.json().catch(() => ({ ok: false, error: `Serwer odpowiedział ${res.status}.` }))) as T;
}

/**
 * The assistant without Telegram: type what you would say to the bot, see its answer and the plan,
 * apply it with one tap. In development a hand-written `{ reply, actions }` can be checked too.
 */
export function Simulator({ dev }: { dev: boolean }) {
  const [text, setText] = useState("");
  const [raw, setRaw] = useState(RAW_SAMPLE);
  const [busy, setBusy] = useState<"ask" | "raw" | "apply" | "undo" | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [done, setDone] = useState<Applied | null>(null);
  const [undone, setUndone] = useState<string | null>(null);
  const toast = useToast();
  const router = useRouter();

  const ask = async (kind: "ask" | "raw") => {
    let body: unknown;
    if (kind === "raw") {
      try {
        body = { raw: JSON.parse(raw) };
      } catch {
        return toast("To nie jest poprawny JSON.", { tone: "bad" });
      }
    } else {
      if (!text.trim()) return;
      body = { text };
    }
    setBusy(kind);
    setDone(null);
    setUndone(null);
    // an earlier plan that was never applied is dropped
    if (plan?.planId) void call({ cancel: plan.planId });
    setPlan(null);
    try {
      setPlan(await call<Plan>(body));
    } catch {
      setPlan({ ok: false, error: "Nie udało się połączyć z serwerem." });
    } finally {
      setBusy(null);
    }
  };

  const apply = async () => {
    if (!plan?.planId) return;
    setBusy("apply");
    try {
      const r = await call<Applied>({ apply: plan.planId });
      if (!r.ok) toast(r.error ?? "Nie udało się", { tone: "bad" });
      else {
        setDone(r);
        setPlan({ ...plan, planId: null });
        router.refresh();
      }
    } finally {
      setBusy(null);
    }
  };

  const undo = async () => {
    setBusy("undo");
    try {
      const r = await call<{ ok: boolean; text?: string; error?: string }>({ undo: done?.undoId ?? true });
      if (!r.ok) toast(r.error ?? "Nie udało się", { tone: "bad" });
      else {
        setUndone(r.text ?? "Cofnięte.");
        setDone(null);
        router.refresh();
      }
    } finally {
      setBusy(null);
    }
  };

  const cancel = () => {
    if (plan?.planId) void call({ cancel: plan.planId });
    setPlan(null);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
        {EXAMPLES.map((e) => (
          <button key={e} type="button" onClick={() => setText(e)} className="chip min-h-11 shrink-0 px-4">
            {e}
          </button>
        ))}
      </div>

      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void ask("ask");
        }}
      >
        <label className="field">
          <span>Co powiedziałabyś botowi?</span>
          <textarea className="input" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="np. Nie ma dziś carbonary" enterKeyHint="send" />
        </label>
        <button className="btn btn-lg btn-block" disabled={busy !== null || !text.trim()}>
          {busy === "ask" ? (
            <Dots />
          ) : (
            <>
              <Icon name="sparkle" size={20} /> Zapytaj asystenta
            </>
          )}
        </button>
      </form>

      {dev && (
        <details className="rounded-2xl bg-fg/5 p-3.5">
          <summary className="min-h-11 cursor-pointer content-center font-semibold">Tryb testowy: wklej odpowiedź modelu (JSON)</summary>
          <p className="mb-3 mt-1 text-sm text-muted">Tylko lokalnie. Pomija AI i sprawdza gotowe „reply + actions” — tak testuje się walidację i wykonywanie akcji bez klucza.</p>
          <textarea className="input font-mono !text-sm" rows={7} value={raw} onChange={(e) => setRaw(e.target.value)} spellCheck={false} autoCapitalize="none" autoCorrect="off" />
          <button type="button" className="btn btn-soft btn-block mt-3" disabled={busy !== null} onClick={() => void ask("raw")}>
            {busy === "raw" ? <Dots /> : "Sprawdź ten JSON"}
          </button>
        </details>
      )}

      <AnimatePresence mode="popLayout" initial={false}>
        {plan && (
          <motion.div key="plan" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 380, damping: 32 }} className="flex flex-col gap-3">
            {!plan.ok ? (
              <p className="rounded-2xl bg-bad/10 px-4 py-3 font-semibold text-bad">{plan.error ?? "Coś poszło nie tak."}</p>
            ) : (
              <>
                {plan.reply && (
                  <div className="rounded-2xl rounded-bl-md bg-fg/6 px-4 py-3">
                    <span className="eyebrow mb-1 block">Asystent{plan.by && plan.by !== "raw" ? ` · ${plan.by}` : ""}</span>
                    <p className="whitespace-pre-wrap">{plan.reply}</p>
                  </div>
                )}
                {!!plan.lines?.length && (
                  <div className="rounded-2xl border border-line px-4 py-3">
                    <span className="eyebrow mb-2 block">{done ? "Zrobione" : "Plan"}</span>
                    <ul className="flex flex-col gap-2">
                      {plan.lines.map((l, i) => (
                        <li key={i} className="whitespace-pre-wrap break-words">
                          {l}
                        </li>
                      ))}
                    </ul>
                    {plan.instant && !done && <p className="mt-2 text-sm text-muted">W Telegramie zrobiłbym to od razu, bez pytania — to zwykła operacja dnia.</p>}
                  </div>
                )}
                {plan.problems?.map((p, i) => (
                  <p key={i} className="flex items-start gap-2 rounded-2xl bg-saffron/25 px-4 py-3 text-sm">
                    <Icon name="alert" size={18} className="mt-0.5 shrink-0" /> {p}
                  </p>
                ))}
                {!plan.reply && !plan.lines?.length && !plan.problems?.length && <p className="text-muted">Asystent nic nie odpowiedział.</p>}
                {plan.planId && (
                  <div className="grid grid-cols-[1fr_auto] gap-2">
                    <button type="button" className="btn btn-lg" disabled={busy !== null} onClick={() => void apply()}>
                      {busy === "apply" ? (
                        <Dots />
                      ) : (
                        <>
                          <Icon name="check" size={20} /> Zastosuj
                        </>
                      )}
                    </button>
                    <button type="button" className="btn btn-lg btn-ghost" disabled={busy !== null} onClick={cancel}>
                      Anuluj
                    </button>
                  </div>
                )}
              </>
            )}
          </motion.div>
        )}

        {done && (
          <motion.div key="done" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex flex-col gap-3 rounded-2xl bg-ok/12 px-4 py-3">
            <p className="font-semibold">{done.failed ? (done.applied ? `Zrobione częściowo (${done.applied} z ${(done.applied ?? 0) + done.failed}).` : "Nie udało się — nic się nie zmieniło.") : "Zrobione — strona jest już zaktualizowana."}</p>
            {done.notes?.map((n, i) => (
              <p key={i} className="whitespace-pre-wrap break-words text-sm">
                {n}
              </p>
            ))}
            {done.undoId && (
              <button type="button" className="btn btn-soft btn-block" disabled={busy !== null} onClick={() => void undo()}>
                {busy === "undo" ? <Dots /> : "Cofnij tę zmianę"}
              </button>
            )}
          </motion.div>
        )}

        {undone && (
          <motion.p key="undone" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="whitespace-pre-wrap rounded-2xl bg-fg/6 px-4 py-3 text-sm">
            {undone}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
