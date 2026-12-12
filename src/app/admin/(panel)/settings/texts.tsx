"use client";
/**
 * Ustawienia → Teksty na stronie: the tagline and the "about" text in three languages, plus an
 * editor for any other wording of the public site (stored as overrides in `settings.texts`).
 */
import { useEffect, useMemo, useState } from "react";
import { Dots } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import type { Settings } from "@/lib/types";
import { translateFromPolish } from "../actions";
import { GroupLabel, L10nFields, NoAiHint, toL3, TranslateButton, type L3 } from "../form-kit";
import { fold } from "../menu/logic";
import { resetText, saveIntro, saveText } from "./actions";
import { SaveBar, Section, useDraft, useSave } from "./kit";
import type { TextEntry } from "./texts-data";

type Props = { settings: Settings; keyed: boolean; open: boolean; onToggle: () => void };

const areas: Record<string, string> = {
  common: "Cała strona",
  home: "Strona główna",
  menu: "Menu",
  order: "Zamawianie",
  reserve: "Rezerwacje",
  reviews: "Opinie",
  tips: "Napiwki",
  track: "Śledzenie zamówienia",
  driver: "Dla kierowcy",
  time: "Wybór godziny",
};
const areaOf = (key: string) => key.slice(0, key.indexOf("."));
const hasSlots = (text: string) => /\{\w+\}/.test(text);

export function TextsSection({ settings, keyed, open, onToggle }: Props) {
  const toast = useToast();
  const overrides = settings.texts;
  const changed = Object.keys(overrides).length;

  /* ── tagline + about ── */
  const { draft, set, dirty, reset, commit } = useDraft({ tagline: toL3(settings.tagline), about: toL3(settings.about) });
  const { busy, run } = useSave();
  const [translating, setTranslating] = useState(false);
  const translateIntro = async () => {
    setTranslating(true);
    try {
      const { texts, translated } = await translateFromPolish({ tagline: draft.tagline.pl, about: draft.about.pl });
      if (!translated) return toast("Tłumacz teraz nie odpowiada. Wpisz tekst ręcznie albo spróbuj za chwilę.", { tone: "info", icon: "globe" });
      const pick = (key: "tagline" | "about"): L3 => ({ pl: draft[key].pl, en: texts[key]?.en || draft[key].en, it: texts[key]?.it || draft[key].it });
      set({ tagline: pick("tagline"), about: pick("about") });
      toast("Przetłumaczone — rzuć okiem i zapisz", { icon: "globe" });
    } catch {
      toast("Nie udało się przetłumaczyć. Spróbuj jeszcze raz.", { tone: "bad" });
    } finally {
      setTranslating(false);
    }
  };

  /* ── every other text of the site ── */
  const [defaults, setDefaults] = useState<TextEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!open || defaults) return;
    let alive = true;
    fetch("/api/admin/texts", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ texts: TextEntry[] }>) : Promise.reject(new Error(String(r.status)))))
      .then((data) => {
        if (alive) setDefaults(data.texts);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [open, defaults, attempt]);

  const [query, setQuery] = useState("");
  const [area, setArea] = useState("all");
  const [limit, setLimit] = useState(12);
  const found = useMemo(() => {
    if (!defaults) return [];
    const q = fold(query.trim());
    return defaults.filter((e) => (area === "all" || areaOf(e.key) === area) && (!q || fold(overrides[e.key]?.pl ?? e.pl).includes(q) || fold(e.pl).includes(q) || e.key.toLowerCase().includes(q)));
  }, [defaults, query, area, overrides]);
  const mine = useMemo(() => (defaults ?? []).filter((e) => overrides[e.key]), [defaults, overrides]);

  const [editing, setEditing] = useState<TextEntry | null>(null);
  const [value, setValue] = useState<L3>({ pl: "", en: "", it: "" });
  const [wording, setWording] = useState(false);
  const edit = useSave();
  const start = (entry: TextEntry) => {
    setValue(overrides[entry.key] ? toL3(overrides[entry.key]) : { pl: entry.pl, en: entry.en, it: entry.it });
    setEditing(entry);
  };
  const translateOne = async () => {
    setWording(true);
    try {
      const { texts, translated } = await translateFromPolish({ text: value.pl });
      if (!translated || !texts.text) return toast("Tłumacz teraz nie odpowiada. Wpisz tekst ręcznie albo spróbuj za chwilę.", { tone: "info", icon: "globe" });
      setValue((v) => ({ pl: v.pl, en: texts.text.en || v.en, it: texts.text.it || v.it }));
      toast("Przetłumaczone — rzuć okiem i zapisz", { icon: "globe" });
    } catch {
      toast("Nie udało się przetłumaczyć. Spróbuj jeszcze raz.", { tone: "bad" });
    } finally {
      setWording(false);
    }
  };

  const row = (entry: TextEntry) => {
    const own = overrides[entry.key];
    return (
      <li key={entry.key} className="border-b border-line last:border-0">
        <button type="button" onClick={() => start(entry)} className="-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-3 text-left transition hover:bg-fg/4 active:bg-fg/6">
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 font-semibold">{own?.pl ?? entry.pl}</span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
              <span className="font-bold">{areas[areaOf(entry.key)] ?? areaOf(entry.key)}</span>
              <span className="truncate opacity-80">{entry.key.slice(entry.key.indexOf(".") + 1).replaceAll(".", " › ")}</span>
              {own && <span className="rounded-full bg-saffron/30 px-2 py-0.5 font-bold text-fg">zmieniony</span>}
            </span>
          </span>
          <Icon name="edit" size={18} className="shrink-0 text-muted" />
        </button>
      </li>
    );
  };

  return (
    <Section id="teksty" icon="edit" title="Teksty na stronie" summary={changed ? `Hasło, opis i ${changed} ${changed === 1 ? "zmieniony tekst" : changed < 5 ? "zmienione teksty" : "zmienionych tekstów"}` : "Hasło, opis restauracji i każdy inny napis"} open={open} onToggle={onToggle} dirty={dirty}>
      <div>
        <div className="flex flex-col gap-6">
          <L10nFields label="Hasło pod nazwą restauracji" value={draft.tagline} onChange={(tagline) => set({ tagline })} multiline maxLength={160} />
          <L10nFields label="Kilka zdań o restauracji" value={draft.about} onChange={(about) => set({ about })} multiline maxLength={1200} />
        </div>
        <div className="mt-4 flex flex-col gap-2">
          <TranslateButton onClick={translateIntro} busy={translating} disabled={!draft.tagline.pl.trim() && !draft.about.pl.trim()} className="self-start" />
          {!keyed && <NoAiHint />}
        </div>
        <SaveBar dirty={dirty} busy={busy} onSave={() => run(() => saveIntro(draft), commit)} onReset={reset} label="Zapisz hasło i opis" />
      </div>

      <GroupLabel className="mb-1 mt-9">Pozostałe napisy</GroupLabel>
      <p className="mb-4 text-sm text-muted">Każdy przycisk, nagłówek i podpowiedź na stronie możesz napisać po swojemu. Znajdź tekst, dotknij go i wpisz nową wersję — zmiana jest na stronie od razu.</p>

      {!defaults && !failed && (
        <div className="flex flex-col gap-2" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-14 !rounded-2xl" />
          ))}
        </div>
      )}
      {failed && !defaults && (
        <div className="rounded-2xl bg-fg/4 p-4">
          <p className="font-semibold">Nie udało się wczytać listy tekstów.</p>
          <button
            type="button"
            className="btn btn-soft btn-sm mt-3"
            onClick={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
          >
            <Icon name="refresh" size={16} /> Spróbuj jeszcze raz
          </button>
        </div>
      )}

      {defaults && (
        <>
          {mine.length > 0 && (
            <div className="mb-6">
              <p className="mb-1 text-sm font-bold">Twoje wersje ({mine.length})</p>
              <ul>{mine.map(row)}</ul>
            </div>
          )}

          <label className="relative block">
            <Icon name="search" size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="search"
              inputMode="search"
              enterKeyHint="search"
              aria-label="Szukaj tekstu"
              placeholder="Szukaj, np. „Zamów” albo „stolik”"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(12);
              }}
              className="input !pl-11"
            />
          </label>
          <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6">
            {[["all", "Wszystko"], ...Object.entries(areas)].map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={area === id}
                onClick={() => {
                  setArea(id);
                  setLimit(12);
                }}
                className={`h-11 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors ${area === id ? "bg-accent text-on-accent" : "bg-fg/6 text-fg"}`}
              >
                {label}
              </button>
            ))}
          </div>

          {found.length ? (
            <>
              <ul className="mt-3">{found.slice(0, limit).map(row)}</ul>
              {found.length > limit ? (
                <button type="button" className="btn btn-soft btn-sm mt-3" onClick={() => setLimit((n) => n + 24)}>
                  Pokaż więcej ({found.length - limit})
                </button>
              ) : (
                <p className="mt-3 text-sm text-muted">To wszystko ({found.length}).</p>
              )}
            </>
          ) : (
            <p className="mt-4 rounded-2xl bg-fg/4 p-4 text-muted">Nie ma takiego tekstu. Spróbuj krótszego słowa — wystarczy fragment.</p>
          )}
        </>
      )}

      <Sheet
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Zmień tekst"
        size="lg"
        footer={
          editing && (
            <div className="flex flex-wrap gap-2">
              {overrides[editing.key] && (
                <button type="button" className="btn btn-ghost" disabled={edit.busy} onClick={() => edit.run(() => resetText(editing.key), () => setEditing(null))}>
                  Przywróć domyślny
                </button>
              )}
              <button type="button" className="btn btn-lg min-w-0 flex-1" disabled={edit.busy || !value.pl.trim()} onClick={() => edit.run(() => saveText(editing.key, value), () => setEditing(null))}>
                {edit.busy ? <Dots /> : "Zapisz tekst"}
              </button>
            </div>
          )
        }
      >
        {editing && (
          <div className="flex flex-col gap-4">
            <div className="rounded-2xl bg-fg/4 p-4">
              <p className="text-xs font-bold text-muted">
                {areas[areaOf(editing.key)] ?? areaOf(editing.key)} · tekst domyślny
              </p>
              <p className="mt-1">{editing.pl}</p>
            </div>
            <label className="field">
              <span>Twoja wersja po polsku</span>
              <textarea rows={3} lang="pl" maxLength={800} value={value.pl} onChange={(e) => setValue((v) => ({ ...v, pl: e.target.value }))} className="input" />
            </label>
            {hasSlots(editing.pl) && (
              <p className="text-sm text-muted">
                Fragmenty w klamrach, np. <b className="text-fg">{editing.pl.match(/\{\w+\}/)?.[0]}</b>, zostaw bez zmian — strona wstawia w ich miejsce godzinę, kwotę albo imię.
              </p>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="field min-w-0">
                <span>Po angielsku</span>
                <textarea rows={3} lang="en" maxLength={800} value={value.en} onChange={(e) => setValue((v) => ({ ...v, en: e.target.value }))} className="input" />
              </label>
              <label className="field min-w-0">
                <span>Po włosku</span>
                <textarea rows={3} lang="it" maxLength={800} value={value.it} onChange={(e) => setValue((v) => ({ ...v, it: e.target.value }))} className="input" />
              </label>
            </div>
            <div className="flex flex-col gap-2">
              <TranslateButton onClick={translateOne} busy={wording} disabled={!value.pl.trim()} className="self-start" />
              <p className="text-sm text-muted">{keyed ? "Wersja angielska i włoska nie zmienia się sama — przetłumacz ją albo popraw ręcznie." : "Wersja angielska i włoska nie zmienia się sama. Automatyczne tłumaczenie korzysta teraz z darmowej usługi, która bywa wolna — jeśli nie odpowie, popraw oba pola ręcznie. Puste pole zostawia tekst domyślny."}</p>
            </div>
          </div>
        )}
      </Sheet>
    </Section>
  );
}
