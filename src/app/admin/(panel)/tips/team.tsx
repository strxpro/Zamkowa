"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Dots, Segmented } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { accents, type Accent } from "@/lib/types";
import { Avatar, Badge, Callout, Card, Empty, SectionTitle } from "../ui";
import { ActionButton, Toggle } from "../ui-client";
import { removeStaff, saveStaff, setStaffActive, translateRole } from "./actions";
import { payoutLine, type PayMethod, type PersonView } from "./view";

const ACCENT_NAME: Record<Accent, string> = { wine: "czerwień", saffron: "szafran", forest: "zieleń", tomato: "cegła", plum: "granat", ink: "grafit" };

type Draft = { id: string; name: string; rolePl: string; roleEn: string; roleIt: string; accent: Accent; method: PayMethod; value: string; avatar: string; file: File | null; preview: string; history: boolean };

const blank = (n: number): Draft => ({ id: "", name: "", rolePl: "", roleEn: "", roleIt: "", accent: accents[n % accents.length], method: "blik", value: "", avatar: "", file: null, preview: "", history: false });
const from = (p: PersonView): Draft => ({ id: p.id, name: p.name, rolePl: p.role.pl, roleEn: p.role.en === p.role.pl ? "" : p.role.en, roleIt: p.role.it === p.role.pl ? "" : p.role.it, accent: p.accent, method: p.payout.method, value: p.payout.value ?? "", avatar: p.avatar ?? "", file: null, preview: "", history: p.history });

/**
 * Phone photos are several megabytes; an avatar is shown at 56 px. Crop to a centred square and
 * shrink to 640 px in the browser before uploading. Falls back to the original file.
 */
async function squareAvatar(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const side = Math.min(bitmap.width, bitmap.height);
    const size = Math.min(640, side);
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
    return blob ? new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "avatar"}.jpg`, { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

/** "Zespół": the people tips go to. Switching someone off keeps their history and what they are owed. */
export function TeamPanel({ people }: { people: PersonView[] }) {
  const toast = useToast();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [translating, setTranslating] = useState(false);
  const [problem, setProblem] = useState("");
  const picker = useRef<HTMLInputElement>(null);

  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const open = (d: Draft) => {
    setProblem("");
    setDraft(d);
  };

  // free the preview's object URL when the photo changes or the sheet closes
  const preview = draft?.preview;
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  async function pick(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast("To nie wygląda na zdjęcie.", { tone: "bad" });
    const small = await squareAvatar(file);
    set({ file: small, preview: URL.createObjectURL(small) });
  }

  async function translate() {
    if (!draft || translating) return;
    setTranslating(true);
    setProblem("");
    try {
      const res = await translateRole(draft.rolePl);
      if (res.en && res.it) set({ roleEn: res.en, roleIt: res.it });
      else setProblem(res.error ?? "Tłumacz teraz nie odpowiada.");
    } catch {
      setProblem("Tłumacz teraz nie odpowiada. Wpisz angielską i włoską wersję ręcznie albo spróbuj za chwilę.");
    } finally {
      setTranslating(false);
    }
  }

  const save = () =>
    start(async () => {
      if (!draft) return;
      const form = new FormData();
      form.set("id", draft.id);
      form.set("name", draft.name);
      form.set("rolePl", draft.rolePl);
      form.set("roleEn", draft.roleEn);
      form.set("roleIt", draft.roleIt);
      form.set("accent", draft.accent);
      form.set("method", draft.method);
      form.set("value", draft.method === "cash" ? "" : draft.value);
      if (draft.file) form.set("avatar", draft.file);
      else if (!draft.avatar) form.set("removeAvatar", "1");
      try {
        const res = await saveStaff(form);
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

  // Toggle rolls itself back and shows the message when this throws
  async function flip(id: string, active: boolean) {
    const res = await setStaffActive(id, active);
    if (res.error) throw new Error(res.error);
    toast(res.ok ?? "Zapisano");
    router.refresh();
  }

  const photo = draft ? draft.preview || draft.avatar : "";

  return (
    <>
      <Card>
        <SectionTitle
          action={
            <button type="button" className="btn btn-sm" onClick={() => open(blank(people.length))}>
              <Icon name="plus" size={16} /> Dodaj osobę
            </button>
          }
        >
          Zespół
        </SectionTitle>
        {people.length === 0 ? (
          <Empty icon="users" title="Nikogo jeszcze nie ma" text="Dodaj kelnerów, bar i kuchnię — potem zrobisz dla nich wizytówki." />
        ) : (
          <ul className="flex flex-col">
            {people.map((p) => (
              <li key={p.id} className="flex min-h-16 items-center gap-3 border-b border-line py-3 last:border-0">
                <span className={p.active ? "" : "opacity-45"}>
                  <Avatar name={p.name} src={p.avatar} accent={p.accent} size={48} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2">
                    <span className="truncate font-semibold">{p.name}</span>
                    {!p.active && <Badge>wyłączono</Badge>}
                  </p>
                  <p className="truncate text-sm text-muted">{p.role.pl}</p>
                  <p className="truncate text-xs text-muted">{payoutLine(p.payout)}</p>
                </div>
                <Toggle checked={p.active} onChange={(v) => flip(p.id, v)} />
                <button type="button" aria-label={`Edytuj: ${p.name}`} className="grid size-11 shrink-0 place-items-center rounded-full bg-fg/6 transition active:scale-90" onClick={() => open(from(p))}>
                  <Icon name="edit" size={18} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-sm text-muted">Wyłączona osoba nie dostaje nowych napiwków i znika ze wspólnej puli. To, co już zebrała, czeka na wypłatę.</p>
      </Card>

      <Sheet
        open={Boolean(draft)}
        onClose={() => !pending && setDraft(null)}
        title={draft?.id ? "Edycja osoby" : "Nowa osoba"}
        footer={
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn flex-1" disabled={pending || !draft?.name.trim() || !draft?.rolePl.trim()} onClick={save}>
              {pending ? <Dots /> : "Zapisz"}
            </button>
            {draft?.id && !draft.history && (
              <ActionButton
                action={async () => {
                  const r = await removeStaff(draft.id);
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
          <div className="flex flex-col gap-5 pt-1">
            <div className="flex items-center gap-4">
              <Avatar name={draft.name || "?"} src={photo || undefined} accent={draft.accent} size={76} />
              <div className="flex flex-wrap gap-2">
                <input ref={picker} type="file" accept="image/*" className="hidden" onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ""))} />
                <button type="button" className="btn btn-soft btn-sm" onClick={() => picker.current?.click()}>
                  <Icon name="camera" size={16} /> {photo ? "Zmień zdjęcie" : "Dodaj zdjęcie"}
                </button>
                {photo && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => set({ file: null, preview: "", avatar: "" })}>
                    Bez zdjęcia
                  </button>
                )}
              </div>
            </div>

            <label className="field">
              <span>Imię</span>
              <input className="input" maxLength={40} value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="np. Ola" autoComplete="off" autoCapitalize="words" />
            </label>

            <div className="flex flex-col gap-2.5">
              <label className="field">
                <span>Rola (po polsku)</span>
                <input className="input" maxLength={60} value={draft.rolePl} onChange={(e) => set({ rolePl: e.target.value })} placeholder="np. Kelnerka" autoComplete="off" />
              </label>
              <button type="button" className="btn btn-soft btn-sm self-start" disabled={translating || !draft.rolePl.trim()} onClick={translate}>
                {translating ? (
                  <>
                    <Dots /> tłumaczę…
                  </>
                ) : (
                  <>
                    <Icon name="globe" size={16} /> przetłumacz
                  </>
                )}
              </button>
              {problem && <Callout icon="alert">{problem}</Callout>}
              <div className="grid grid-cols-2 gap-2.5">
                <label className="field">
                  <span>English</span>
                  <input className="input" maxLength={60} value={draft.roleEn} onChange={(e) => set({ roleEn: e.target.value })} placeholder="Waitress" autoComplete="off" lang="en" />
                </label>
                <label className="field">
                  <span>Italiano</span>
                  <input className="input" maxLength={60} value={draft.roleIt} onChange={(e) => set({ roleIt: e.target.value })} placeholder="Cameriera" autoComplete="off" lang="it" />
                </label>
              </div>
              <p className="text-xs text-muted">Goście z zagranicy widzą rolę w swoim języku. Puste pole = polska nazwa.</p>
            </div>

            <div>
              <p className="mb-2 text-sm font-semibold text-muted">Kolor (gdy nie ma zdjęcia)</p>
              <div role="radiogroup" aria-label="Kolor" className="flex flex-wrap gap-2.5">
                {accents.map((a) => (
                  <button
                    key={a}
                    type="button"
                    role="radio"
                    aria-checked={draft.accent === a}
                    aria-label={ACCENT_NAME[a]}
                    title={ACCENT_NAME[a]}
                    onClick={() => set({ accent: a })}
                    className={`grid size-11 place-items-center rounded-full text-paper transition active:scale-90 ${draft.accent === a ? "ring-2 ring-fg ring-offset-2 ring-offset-bg" : ""}`}
                    style={{ background: `var(--c-${a})` }}
                  >
                    {draft.accent === a && <Icon name="check" size={18} strokeWidth={2.6} />}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-sm font-semibold text-muted">Jak wypłacasz tej osobie?</p>
              <Segmented
                value={draft.method}
                onChange={(m) => set({ method: m })}
                className="w-full"
                size="sm"
                options={[
                  { value: "blik", label: "BLIK" },
                  { value: "account", label: "Przelew" },
                  { value: "cash", label: "Gotówka" },
                ]}
              />
              {draft.method === "blik" && (
                <label className="field mt-2.5">
                  <span>Telefon do BLIK-a</span>
                  <input className="input tnum" type="tel" inputMode="tel" autoComplete="off" maxLength={20} value={draft.value} onChange={(e) => set({ value: e.target.value })} placeholder="600 100 200" />
                </label>
              )}
              {draft.method === "account" && (
                <label className="field mt-2.5">
                  <span>Numer konta</span>
                  <input className="input tnum" inputMode="numeric" autoComplete="off" maxLength={40} value={draft.value} onChange={(e) => set({ value: e.target.value })} placeholder="PL00 0000 0000 0000 0000 0000 0000" />
                </label>
              )}
              <p className="mt-2 text-xs text-muted">{draft.method === "cash" ? "Gotówka do ręki — w panelu tylko to odhaczasz." : "Numer widzisz tylko Ty, przy wypłacie — żeby go skopiować do aplikacji banku."}</p>
            </div>

            {draft.id && draft.history && <p className="text-sm text-muted">Ta osoba ma już historię napiwków, więc nie da się jej usunąć — możesz ją wyłączyć przełącznikiem na liście.</p>}
          </div>
        )}
      </Sheet>
    </>
  );
}
