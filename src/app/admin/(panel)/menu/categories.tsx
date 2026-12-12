"use client";
import { useEffect, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import { Dots } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { byOrder } from "@/lib/menu";
import { accents, type Accent, type MenuCategory } from "@/lib/types";
import { translateFromPolish } from "../actions";
import { ConfirmSheet, emptyL3, GroupLabel, L10nFields, NoAiHint, toL3, TranslateButton, type L3 } from "../form-kit";
import { SidePanel } from "../side-panel";
import { SortButtons, SortGrip, SortList } from "../sortable";
import { Badge } from "../ui";
import { Toggle } from "../ui-client";
import { deleteCategory, reorderCategories, saveCategory } from "./actions";
import { plural } from "./logic";

const accentName: Record<Accent, string> = { wine: "czerwień", saffron: "szafran", forest: "zieleń", tomato: "ceglasty", plum: "granat", ink: "grafit" };

type Form = { id: string | null; name: L3; note: L3; accent: Accent; visible: boolean };
const formOf = (c: MenuCategory): Form => ({ id: c.id, name: toL3(c.name), note: toL3(c.note), accent: c.accent, visible: !c.hidden });

/** Add, rename, re-colour, hide, delete (only when empty) and re-order the categories of the menu. */
export function CategoriesPanel({
  open,
  onClose,
  categories,
  setCategories,
  count,
  aiKeyed,
  track,
}: {
  open: boolean;
  onClose: () => void;
  categories: MenuCategory[];
  setCategories: Dispatch<SetStateAction<MenuCategory[]>>;
  count: (categoryId: string) => number;
  aiKeyed: boolean;
  /** number of the manager's requests in flight (it pauses syncing with the server meanwhile) */
  track: RefObject<number>;
}) {
  const toast = useToast();
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState<"save" | "translate" | "delete" | null>(null);
  const [askDelete, setAskDelete] = useState(false);
  useEffect(() => {
    if (!open) setForm(null);
  }, [open]);

  const reorder = async (next: MenuCategory[]) => {
    const before = categories;
    setCategories(next.map((c, k) => ({ ...c, order: k + 1 })));
    track.current++;
    try {
      const r = await reorderCategories(next.map((c) => c.id));
      if ("error" in r) {
        setCategories(before);
        toast(r.error, { tone: "bad" });
      }
    } catch {
      setCategories(before);
      toast("Nie udało się zapisać kolejności. Spróbuj jeszcze raz.", { tone: "bad" });
    } finally {
      track.current--;
    }
  };

  const translate = async () => {
    if (!form?.name.pl.trim()) return toast("Najpierw wpisz nazwę po polsku.", { tone: "info" });
    setBusy("translate");
    try {
      const { texts, translated } = await translateFromPolish({ name: form.name.pl, note: form.note.pl });
      if (!translated) return toast("Tłumacz teraz nie odpowiada. Wpisz tekst ręcznie albo spróbuj za chwilę.", { tone: "info", icon: "globe" });
      setForm((f) => (f ? { ...f, name: texts.name ? { pl: f.name.pl, en: texts.name.en || f.name.en, it: texts.name.it || f.name.it } : f.name, note: texts.note ? { pl: f.note.pl, en: texts.note.en || f.note.en, it: texts.note.it || f.note.it } : f.note } : f));
      toast("Przetłumaczone — rzuć okiem i zapisz", { icon: "globe" });
    } catch {
      toast("Nie udało się przetłumaczyć. Spróbuj jeszcze raz.", { tone: "bad" });
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    if (!form) return;
    if (!form.name.pl.trim()) return toast("Wpisz nazwę kategorii.", { tone: "bad" });
    setBusy("save");
    track.current++;
    try {
      const r = await saveCategory({ id: form.id, name: form.name, note: form.note, accent: form.accent, hidden: !form.visible });
      if ("error" in r) return toast(r.error, { tone: "bad" });
      setCategories((list) => (list.some((c) => c.id === r.category.id) ? list.map((c) => (c.id === r.category.id ? r.category : c)) : [...list, r.category]).sort(byOrder));
      toast(form.id ? "Kategoria zapisana" : `Dodano kategorię: ${r.category.name.pl}`);
      setForm(null);
    } catch {
      toast("Nie udało się zapisać. Spróbuj jeszcze raz.", { tone: "bad" });
    } finally {
      track.current--;
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!form?.id) return;
    const id = form.id;
    setBusy("delete");
    track.current++;
    try {
      const r = await deleteCategory(id);
      if ("error" in r) return toast(r.error, { tone: "bad" });
      setCategories((list) => list.filter((c) => c.id !== id));
      toast("Kategoria usunięta", { icon: "trash" });
      setAskDelete(false);
      setForm(null);
    } catch {
      toast("Nie udało się usunąć. Spróbuj jeszcze raz.", { tone: "bad" });
    } finally {
      track.current--;
      setBusy(null);
    }
  };

  const inside = form?.id ? count(form.id) : 0;

  return (
    <SidePanel
      open={open}
      onClose={() => (askDelete || busy ? undefined : form ? setForm(null) : onClose())}
      title={form ? (form.id ? form.name.pl || "Kategoria" : "Nowa kategoria") : "Kategorie"}
      subtitle={form ? undefined : "Kolejność jak na stronie"}
      footer={
        form ? (
          <button type="button" className="btn btn-lg btn-block" onClick={() => void save()} disabled={busy !== null}>
            {busy === "save" ? <Dots /> : form.id ? "Zapisz kategorię" : "Dodaj kategorię"}
          </button>
        ) : (
          <button type="button" className="btn btn-lg btn-block" onClick={() => setForm({ id: null, name: emptyL3(), note: emptyL3(), accent: accents[categories.length % accents.length], visible: true })}>
            <Icon name="plus" size={20} /> Dodaj kategorię
          </button>
        )
      }
    >
      {form ? (
        <div className="flex flex-col gap-6">
          <button type="button" className="inline-flex items-center gap-1.5 self-start text-sm font-semibold text-muted hover:text-fg" onClick={() => setForm(null)}>
            <Icon name="chevron" size={16} className="rotate-180" /> Wszystkie kategorie
          </button>
          <L10nFields label="Nazwa" value={form.name} onChange={(name) => setForm({ ...form, name })} maxLength={40} placeholder="np. Desery" />
          <L10nFields label="Dopisek pod nazwą (nie musi być)" value={form.note} onChange={(note) => setForm({ ...form, note })} multiline maxLength={240} placeholder="np. Do każdej sałatki paluszki czosnkowe gratis." />
          <div className="flex flex-col items-start gap-2">
            <TranslateButton onClick={() => void translate()} busy={busy === "translate"} disabled={busy !== null} />
            {!aiKeyed && <NoAiHint />}
          </div>

          <div>
            <GroupLabel>Kolor kategorii</GroupLabel>
            <div className="mt-3 flex flex-wrap gap-3.5 p-1.5" role="radiogroup" aria-label="Kolor kategorii">
              {accents.map((a) => (
                <button key={a} type="button" role="radio" aria-checked={form.accent === a} aria-label={accentName[a]} title={accentName[a]} onClick={() => setForm({ ...form, accent: a })} className={`grid size-12 place-items-center rounded-full text-paper transition ${form.accent === a ? "ring-[3px] ring-fg ring-offset-[3px] ring-offset-bg" : ""}`} style={{ background: `var(--c-${a})` }}>
                  {form.accent === a && <Icon name="check" size={20} strokeWidth={2.6} />}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="font-semibold">Pokazuj na stronie</p>
              <p className="text-sm text-muted">Wyłączona kategoria znika z menu razem ze swoimi daniami — nic się nie kasuje.</p>
            </div>
            <Toggle checked={form.visible} onChange={(visible) => setForm({ ...form, visible })} />
          </div>

          {form.id && (
            <div className="border-t border-line pt-5">
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy !== null || inside > 0} onClick={() => setAskDelete(true)}>
                <Icon name="trash" size={16} /> Usuń kategorię
              </button>
              {inside > 0 && (
                <p className="mt-2 text-sm text-muted">
                  Usunąć można tylko pustą kategorię. W tej {plural(inside, "jest", "są", "jest")} {inside} {plural(inside, "danie", "dania", "dań")} — przenieś je albo usuń, a jeśli chcesz ją tylko schować, wyłącz „Pokazuj na stronie”.
                </p>
              )}
            </div>
          )}
        </div>
      ) : categories.length === 0 ? (
        <p className="text-muted">Nie ma jeszcze żadnej kategorii. Dodaj pierwszą przyciskiem na dole.</p>
      ) : (
        <SortList items={categories} onReorder={(next) => void reorder(next)} gap={8}>
          {(c, controls) => (
            <div className="flex items-center gap-1.5 rounded-2xl bg-card py-1.5 pl-1 pr-2 shadow-[0_1px_0_var(--line)]">
              <SortGrip controls={controls} label={c.name.pl ?? ""} />
              <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-1 text-left" onClick={() => setForm(formOf(c))}>
                <span className="size-3.5 shrink-0 rounded-full" style={{ background: `var(--c-${c.accent})` }} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{c.name.pl}</span>
                  <span className="flex items-center gap-2 text-sm text-muted">
                    {count(c.id)} {plural(count(c.id), "danie", "dania", "dań")}
                    {c.hidden && <Badge tone="warn">ukryta</Badge>}
                  </span>
                </span>
                <Icon name="edit" size={18} className="shrink-0 text-muted" />
              </button>
              <SortButtons controls={controls} label={c.name.pl ?? ""} />
            </div>
          )}
        </SortList>
      )}

      <ConfirmSheet open={askDelete} onClose={() => setAskDelete(false)} title={`Usunąć kategorię „${form?.name.pl ?? ""}”?`} confirmLabel="Tak, usuń" onConfirm={() => void remove()} busy={busy === "delete"}>
        Kategoria jest pusta, więc żadne danie nie zniknie.
      </ConfirmSheet>
    </SidePanel>
  );
}
