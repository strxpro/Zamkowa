"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Dots, Segmented } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import type { TipCard } from "@/lib/types";
import { money } from "@/lib/util";
import { Avatar, Badge, Callout, Empty } from "../ui";
import { ActionButton, Toggle } from "../ui-client";
import { removeCard, saveCard, setCardActive, suggestCode } from "./actions";
import { NfcSheet, useCopyLink } from "./nfc";
import { DESIGN_LABEL, MODE_LABEL, percents, splitWords, type CardView, type PersonView } from "./view";

type Draft = { id: string; label: string; mode: TipCard["mode"]; staffIds: string[]; weights: Record<string, number>; design: TipCard["design"]; active: boolean; code: string; was: string; count: number };

const DESIGNS: TipCard["design"][] = ["ink", "cream", "wine"];
const CODE_OK = /^[a-z0-9](?:[a-z0-9-]{0,22}[a-z0-9])$/;

const blank = (): Draft => ({ id: "", label: "", mode: "person", staffIds: [], weights: {}, design: "ink", active: true, code: "", was: "", count: 0 });
const from = (c: CardView): Draft => ({ id: c.id, label: c.label, mode: c.mode, staffIds: c.staffIds, weights: c.weights, design: c.design, active: c.active, code: c.code, was: c.code, count: c.count });

/** "Wizytówki": every card is one link (/t/<code>) that lives in a QR code and on an NFC sticker. */
export function CardsPanel({ cards, people }: { cards: CardView[]; people: PersonView[] }) {
  const toast = useToast();
  const router = useRouter();
  const copy = useCopyLink();
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [nfc, setNfc] = useState<CardView | null>(null);
  const [rolling, setRolling] = useState(false);

  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const active = people.filter((p) => p.active);
  const byId = new Map(people.map((p) => [p.id, p]));

  /* what the editor shows for the current draft */
  const picked = draft ? draft.staffIds.map((id) => byId.get(id)).filter((p): p is PersonView => Boolean(p)) : [];
  const weightOf = (id: string) => draft?.weights[id] ?? 50;
  const share = percents(picked.map((p) => (p.active ? weightOf(p.id) : 0)));
  const code = draft ? draft.code.trim().toLowerCase() : "";
  const codeTaken = Boolean(draft && code && cards.some((c) => c.id !== draft.id && c.code.toLowerCase() === code));
  const codeBad = Boolean(code) && !CODE_OK.test(code);
  const choosable = draft ? people.filter((p) => p.active || draft.staffIds.includes(p.id)) : [];
  const ready = Boolean(
    draft &&
      draft.label.trim() &&
      !codeBad &&
      !codeTaken &&
      (draft.mode === "pool" ? active.length > 0 : draft.mode === "person" ? draft.staffIds.length === 1 : picked.filter((p) => weightOf(p.id) > 0).length >= 2),
  );

  function setMode(mode: TipCard["mode"]) {
    if (!draft) return;
    // going from a split to one person keeps the first of them; the split keeps its sliders
    set({ mode, staffIds: mode === "person" ? draft.staffIds.slice(0, 1) : draft.staffIds });
  }

  function togglePerson(id: string) {
    if (!draft) return;
    if (draft.mode === "person") return set({ staffIds: [id] });
    const on = draft.staffIds.includes(id);
    set({ staffIds: on ? draft.staffIds.filter((x) => x !== id) : [...draft.staffIds, id], weights: on ? draft.weights : { ...draft.weights, [id]: draft.weights[id] ?? 50 } });
  }

  async function roll() {
    setRolling(true);
    try {
      set({ code: await suggestCode() });
    } catch {
      toast("Nie udało się wylosować kodu.", { tone: "bad" });
    } finally {
      setRolling(false);
    }
  }

  const save = () =>
    start(async () => {
      if (!draft) return;
      try {
        const res = await saveCard({
          id: draft.id,
          label: draft.label,
          mode: draft.mode,
          staffIds: draft.staffIds,
          weights: Object.fromEntries(draft.staffIds.map((id) => [id, weightOf(id)])),
          design: draft.design,
          active: draft.active,
          code,
        });
        if (res.error) toast(res.error, { tone: "bad" });
        else {
          toast(res.ok ?? "Zapisano");
          setDraft(null);
          router.refresh();
        }
      } catch (e) {
        toast((e as Error).message || "Nie udało się", { tone: "bad" });
      }
    });

  async function flip(id: string, on: boolean) {
    const res = await setCardActive(id, on);
    if (res.error) throw new Error(res.error);
    toast(res.ok ?? "Zapisano");
    router.refresh();
  }

  return (
    <>
      <button type="button" className="btn btn-lg btn-block sm:w-auto sm:self-start" onClick={() => setDraft(blank())}>
        <Icon name="plus" size={20} /> Nowa wizytówka
      </button>

      {cards.length === 0 && <Empty icon="qr" title="Nie ma jeszcze wizytówek" text="Zrób pierwszą: dla jednej osoby, z podziałem albo dla całego zespołu." />}

      <div className="grid gap-4 md:grid-cols-2">
        {cards.map((c) => {
          const words = splitWords(c.mode, c.recipients);
          return (
            <article key={c.id} className={`overflow-hidden rounded-[1.75rem] bg-card shadow-[0_1px_0_var(--line),0_18px_40px_-30px_rgb(26_19_23/0.35)] ${c.active ? "" : "opacity-75"}`}>
              <div data-theme={c.design} className="bg-bg p-4 text-fg sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted">{MODE_LABEL[c.mode]}</p>
                    <h3 className="display mt-1.5 break-words text-2xl leading-tight">{c.label}</h3>
                  </div>
                  <Toggle checked={c.active} onChange={(v) => flip(c.id, v)} />
                </div>
                <p className="mt-2 text-sm text-muted">{words || "Nikt teraz nie dostanie napiwku z tej wizytówki."}</p>
              </div>

              <div className="p-4 sm:p-5">
                {c.active && c.recipients.length === 0 && (
                  <div className="mb-3">
                    <Callout icon="alert">Wizytówka nie przyjmuje napiwków: {c.mode === "pool" ? "w zespole nie ma nikogo aktywnego" : "przypisane osoby są wyłączone"}. Gość zobaczy, że jest nieaktywna.</Callout>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => copy(c.url)} className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full bg-fg/6 px-4 text-left transition active:scale-[0.98]" title="Skopiuj link">
                    <Icon name="copy" size={16} className="shrink-0 text-muted" />
                    <span className="truncate font-semibold">/t/{c.code}</span>
                  </button>
                  <a href={`/t/${c.code}`} target="_blank" rel="noreferrer" aria-label="Otwórz stronę napiwku" title="Otwórz stronę napiwku" className="grid size-11 shrink-0 place-items-center rounded-full bg-fg/6 transition active:scale-90">
                    <Icon name="external" size={18} />
                  </a>
                </div>

                <dl className="mt-3.5 grid grid-cols-3 gap-2 text-center">
                  {[
                    { k: "skany", v: String(c.scans) },
                    { k: "napiwki", v: String(c.count) },
                    { k: "zebrano", v: money(c.collected) },
                  ].map((x) => (
                    <div key={x.k} className="rounded-2xl bg-fg/5 px-1 py-2.5">
                      <dd className="display tnum truncate text-xl leading-none">{x.v}</dd>
                      <dt className="mt-1 text-xs text-muted">{x.k}</dt>
                    </div>
                  ))}
                </dl>

                <div className="mt-3.5 grid grid-cols-2 gap-2">
                  <Link href={`/admin/tips/print/${c.id}`} className="btn btn-sm">
                    <Icon name="qr" size={16} /> Drukuj
                  </Link>
                  <button type="button" className="btn btn-soft btn-sm" onClick={() => setNfc(c)}>
                    <Icon name="nfc" size={16} /> Zapisz na NFC
                  </button>
                  <button type="button" className="btn btn-soft btn-sm" onClick={() => copy(c.url)}>
                    <Icon name="copy" size={16} /> Skopiuj link
                  </button>
                  <button type="button" className="btn btn-soft btn-sm" onClick={() => setDraft(from(c))}>
                    <Icon name="edit" size={16} /> Edytuj
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <NfcSheet target={nfc ? { label: nfc.label, url: nfc.url } : null} onClose={() => setNfc(null)} />

      <Sheet
        open={Boolean(draft)}
        onClose={() => !pending && setDraft(null)}
        title={draft?.id ? "Edycja wizytówki" : "Nowa wizytówka"}
        footer={
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn flex-1" disabled={pending || !ready} onClick={save}>
              {pending ? <Dots /> : "Zapisz wizytówkę"}
            </button>
            {draft?.id && draft.count === 0 && (
              <ActionButton
                action={async () => {
                  const r = await removeCard(draft.id);
                  if (!r.error) setDraft(null);
                  return r;
                }}
                confirm="Na pewno usunąć?"
                className="btn btn-ghost"
              >
                <Icon name="trash" size={18} /> Usuń
              </ActionButton>
            )}
          </div>
        }
      >
        {draft && (
          <div className="flex flex-col gap-6 pt-1">
            <label className="field">
              <span>Nazwa (tylko dla Ciebie)</span>
              <input className="input" maxLength={60} value={draft.label} onChange={(e) => set({ label: e.target.value })} placeholder="np. Ola — sala" autoComplete="off" />
            </label>

            <div>
              <p className="mb-2 text-sm font-semibold text-muted">Do kogo trafia napiwek?</p>
              <Segmented
                value={draft.mode}
                onChange={setMode}
                className="w-full"
                size="sm"
                options={[
                  { value: "person", label: "Osoba" },
                  { value: "split", label: "Podział" },
                  { value: "pool", label: "Wspólna pula" },
                ]}
              />

              {draft.mode === "pool" ? (
                <div className="mt-3 rounded-3xl bg-fg/5 p-4">
                  {active.length === 0 ? (
                    <p className="text-muted">W zespole nie ma teraz nikogo aktywnego — dodaj ludzi w zakładce „Zespół”.</p>
                  ) : (
                    <>
                      <p>
                        Każdy napiwek dzieli się <b>po równo</b> między wszystkich aktywnych w zespole — teraz to {active.length} {active.length === 1 ? "osoba" : active.length < 5 ? "osoby" : "osób"}:
                      </p>
                      <ul className="mt-3 flex flex-wrap gap-2">
                        {active.map((p, i) => (
                          <li key={p.id} className="inline-flex items-center gap-2 rounded-full bg-card py-1 pl-1 pr-3 text-sm font-semibold">
                            <Avatar name={p.name} src={p.avatar} accent={p.accent} size={28} />
                            {p.name} <span className="tnum text-muted">{percents(active.map(() => 1))[i]}%</span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-3 text-sm text-muted">Gdy kogoś dodasz albo wyłączysz, pula sama się przeliczy.</p>
                    </>
                  )}
                </div>
              ) : (
                <>
                  <p className="mb-2 mt-3 text-sm text-muted">{draft.mode === "person" ? "Wybierz jedną osobę." : "Zaznacz osoby, potem ustaw suwakami, kto dostaje ile."}</p>
                  {choosable.length === 0 && <p className="text-muted">Najpierw dodaj ludzi w zakładce „Zespół”.</p>}
                  <div className="flex flex-wrap gap-2">
                    {choosable.map((p) => {
                      const on = draft.staffIds.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          aria-pressed={on}
                          onClick={() => togglePerson(p.id)}
                          className={`inline-flex min-h-11 items-center gap-2 rounded-full py-1 pl-1 pr-4 font-semibold transition active:scale-95 ${on ? "bg-accent text-on-accent" : "bg-fg/6"} ${p.active ? "" : "opacity-60"}`}
                        >
                          <Avatar name={p.name} src={p.avatar} accent={p.accent} size={36} />
                          {p.name}
                          {!p.active && <span className="text-xs font-normal">(wyłączono)</span>}
                        </button>
                      );
                    })}
                  </div>

                  {draft.mode === "split" && picked.length > 0 && (
                    <ul className="mt-4 flex flex-col gap-2">
                      {picked.map((p, i) => (
                        <li key={p.id} className="rounded-3xl bg-fg/5 px-4 py-3">
                          <div className="flex items-center gap-3">
                            <Avatar name={p.name} src={p.avatar} accent={p.accent} size={36} />
                            <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
                            <span className="display tnum text-3xl leading-none">{share[i]}%</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={5}
                            value={weightOf(p.id)}
                            onChange={(e) => set({ weights: { ...draft.weights, [p.id]: Number(e.target.value) } })}
                            aria-label={`Udział: ${p.name}`}
                            className="mt-1 h-11 w-full cursor-pointer accent-[var(--accent)]"
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                  {draft.mode === "split" && picked.length > 0 && (
                    <p className="mt-2 text-sm text-muted">
                      {picked.filter((p) => weightOf(p.id) > 0).length < 2
                        ? "Podział potrzebuje co najmniej dwóch osób z udziałem większym niż zero."
                        : `Suwaki to proporcje — procenty zawsze dają razem 100. Z napiwku 20 zł: ${picked.map((p, i) => `${p.name} ${money(Math.round((2000 * share[i]) / 100))}`).join(", ")}.`}
                    </p>
                  )}
                </>
              )}
            </div>

            <div>
              <p className="mb-2 text-sm font-semibold text-muted">Wygląd</p>
              <div role="radiogroup" aria-label="Wygląd" className="grid grid-cols-3 gap-2.5">
                {DESIGNS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    role="radio"
                    aria-checked={draft.design === d}
                    data-theme={d}
                    onClick={() => set({ design: d })}
                    className={`relative flex aspect-[85/55] flex-col justify-end rounded-2xl bg-bg p-2.5 text-left text-fg transition active:scale-95 ${draft.design === d ? "ring-2 ring-ink ring-offset-2 ring-offset-paper" : ""}`}
                  >
                    {draft.design === d && (
                      <span className="absolute right-2 top-2 grid size-6 place-items-center rounded-full bg-fg text-bg">
                        <Icon name="check" size={14} strokeWidth={3} />
                      </span>
                    )}
                    <span className="display text-lg leading-none">Aa</span>
                    <span className="mt-1 text-xs font-semibold text-muted">{DESIGN_LABEL[d]}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="field">
                <span id="card-code-label">Kod w linku</span>
                <div className="flex items-stretch gap-2">
                  <div className="relative min-w-0 flex-1">
                    <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted">/t/</span>
                    <input
                      className="input font-semibold"
                      style={{ paddingLeft: "2.5rem" }}
                      aria-labelledby="card-code-label"
                      maxLength={24}
                      value={draft.code}
                      onChange={(e) => set({ code: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })}
                      placeholder={draft.id ? "" : "wylosujemy"}
                      autoComplete="off"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                    />
                  </div>
                  <button type="button" className="btn btn-soft btn-sm shrink-0" disabled={rolling} onClick={roll}>
                    {rolling ? (
                      <Dots />
                    ) : (
                      <>
                        <Icon name="refresh" size={16} /> Wylosuj
                      </>
                    )}
                  </button>
                </div>
              </div>
              <p className={`mt-1.5 text-xs ${codeBad || codeTaken ? "font-semibold text-bad" : "text-muted"}`}>
                {codeTaken
                  ? "Ten kod ma już inna wizytówka."
                  : codeBad
                    ? "2–24 znaki: małe litery, cyfry i myślniki w środku."
                    : draft.id && code !== draft.was.toLowerCase()
                      ? "Uwaga: po zmianie kodu wydrukowane wizytówki i zapisane naklejki NFC przestaną działać."
                      : "Krótki i prosty, np. imię. Puste pole = wylosujemy kod przy zapisie."}
              </p>
            </div>

            <Toggle checked={draft.active} onChange={(v) => set({ active: v })} label={draft.active ? "Wizytówka przyjmuje napiwki" : "Wizytówka wyłączona"} />
          </div>
        )}
      </Sheet>
    </>
  );
}
