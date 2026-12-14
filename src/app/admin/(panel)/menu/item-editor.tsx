"use client";
import { useEffect, useRef, useState } from "react";
import { Dots, Segmented } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { common } from "@/lib/dict/common";
import { allergenNames } from "@/lib/menu";
import { PIZZA_TOPPINGS, TOPPING_NAMES } from "@/lib/parts";
import { itemTags, type DishArt, type ItemTag, type MenuCategory, type MenuItem } from "@/lib/types";
import { translateFromPolish } from "../actions";
import { ConfirmSheet, emptyL3, GroupLabel, L10nFields, MoneyInput, NoAiHint, parseZl, toL3, TranslateButton, withPl, zlText, type L3 } from "../form-kit";
import { SidePanel } from "../side-panel";
import { Toggle } from "../ui-client";
import { deleteItem, saveItem, type ItemInput } from "./actions";
import { PictureField } from "./picture";
import { uploadImage } from "./upload";

/** The form's own shape: prices as the owner types them ("24,90"), every text in three languages. */
export type Draft = {
  id: string | null;
  placeAfterId?: string;
  categoryId: string;
  name: L3;
  description: L3;
  mode: "single" | "variants";
  price: string;
  variants: { key: string; id: string; label: L3; price: string }[];
  size: string;
  packaging: string;
  allergens: number[];
  tags: ItemTag[];
  /** a real photograph (shown first on the site) */
  photo: string;
  /** a ready 3D picture */
  image: string;
  /** what the 3D picture is put together from (pizza: sauce + toppings) */
  art: DishArt | null;
  /** pick one when ordering; `part` = its layer on the pizza picture ("" = none) */
  choices: { key: string; id: string; name: L3; part: string }[];
  /** a topping of the dishes in these categories */
  extraFor: string[];
  /** offered beside the dishes in these categories */
  sideFor: string[];
  available: boolean;
  orderable: boolean;
  featured: boolean;
};

let keys = 0;
const newKey = () => `k${++keys}`;

export const blankDraft = (categoryId: string): Draft => ({ id: null, categoryId, name: emptyL3(), description: emptyL3(), mode: "single", price: "", variants: [], size: "", packaging: "", allergens: [], tags: [], photo: "", image: "", art: null, choices: [], extraFor: [], sideFor: [], available: true, orderable: true, featured: false });

export const draftOf = (item: MenuItem): Draft => ({
  id: item.id,
  categoryId: item.categoryId,
  name: toL3(item.name),
  description: toL3(item.description),
  mode: item.variants?.length ? "variants" : "single",
  price: zlText(item.price),
  variants: (item.variants ?? []).map((v) => ({ key: newKey(), id: v.id, label: toL3(v.label), price: zlText(v.price) })),
  size: item.size ?? "",
  packaging: item.packaging ? zlText(item.packaging) : "",
  allergens: item.allergens ?? [],
  tags: item.tags ?? [],
  // a picture uploaded before photographs had their own field sits in `image`: treat it as the photograph
  photo: item.photo ?? (item.image && !item.image.startsWith("/media/3d/") ? item.image : ""),
  image: item.image?.startsWith("/media/3d/") ? item.image : "",
  art: item.art ?? null,
  choices: (item.choices ?? []).map((c) => ({ key: newKey(), id: c.id, name: toL3(c.name), part: c.part ?? "" })),
  extraFor: item.extraFor ?? [],
  sideFor: item.sideFor ?? [],
  available: item.available,
  orderable: item.orderable,
  featured: Boolean(item.featured),
});

/** A copy to edit before it is saved as a new dish, placed right under the original. */
export const copyOf = (item: MenuItem): Draft => {
  const d = draftOf(item);
  return { ...d, id: null, placeAfterId: item.id, name: { pl: `${d.name.pl} (kopia)`, en: `${d.name.en} (copy)`, it: `${d.name.it} (copia)` }, variants: d.variants.map((v) => ({ ...v, key: newKey() })), choices: d.choices.map((c) => ({ ...c, key: newKey() })) };
};

type Errors = Partial<Record<"name" | "price" | "packaging" | `v${string}` | `c${string}`, string>>;

/** Edit / add a dish. Nothing is stored until "Zapisz"; closing with unsaved changes asks first. */
export function ItemEditor({ draft: initial, categories, aiKeyed, onClose, onSaved, onDeleted, onDuplicate }: { draft: Draft | null; categories: MenuCategory[]; aiKeyed: boolean; onClose: () => void; onSaved: (item: MenuItem, created: boolean) => void; onDeleted: (id: string) => void; onDuplicate: (id: string) => void }) {
  const toast = useToast();
  const [draft, setDraft] = useState<Draft | null>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState<"save" | "translate" | "upload" | "delete" | null>(null);
  const [ask, setAsk] = useState<"discard" | "delete" | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLDivElement>(null);

  // a new dish to edit → start a fresh form (the panel keeps showing the last one while it slides away)
  useEffect(() => {
    if (!initial) return;
    setDraft(initial);
    setErrors({});
    setAsk(null);
  }, [initial]);

  const open = initial !== null;
  const d = draft;
  const dirty = Boolean(d && initial && JSON.stringify(d) !== JSON.stringify(initial));
  const set = (patch: Partial<Draft>) => setDraft((cur) => (cur ? { ...cur, ...patch } : cur));

  const requestClose = () => {
    if (ask || busy) return;
    if (dirty) setAsk("discard");
    else onClose();
  };

  const setMode = (mode: Draft["mode"]) => {
    if (!d || mode === d.mode) return;
    if (mode === "variants" && d.variants.length === 0)
      return set({
        mode,
        variants: [
          { key: newKey(), id: "", label: emptyL3(), price: d.price },
          { key: newKey(), id: "", label: emptyL3(), price: "" },
        ],
      });
    if (mode === "single" && !d.price) {
      const prices = d.variants.map((v) => parseZl(v.price)).filter((p): p is number => p !== null);
      return set({ mode, price: prices.length ? zlText(Math.min(...prices)) : "" });
    }
    set({ mode });
  };

  const setVariant = (key: string, patch: Partial<Draft["variants"][number]>) => set({ variants: d!.variants.map((v) => (v.key === key ? { ...v, ...patch } : v)) });
  const setChoice = (key: string, patch: Partial<Draft["choices"][number]>) => set({ choices: d!.choices.map((c) => (c.key === key ? { ...c, ...patch } : c)) });

  const translate = async () => {
    if (!d) return;
    if (!d.name.pl.trim()) return toast("Najpierw wpisz nazwę po polsku.", { tone: "info" });
    setBusy("translate");
    try {
      const source: Record<string, string> = { name: d.name.pl, description: d.description.pl };
      if (d.mode === "variants") for (const v of d.variants) source[`v:${v.key}`] = v.label.pl;
      for (const c of d.choices) if (c.name.pl.trim()) source[`c:${c.key}`] = c.name.pl;
      const { texts, translated } = await translateFromPolish(source);
      if (!translated) return toast("Tłumacz teraz nie odpowiada. Wpisz tekst ręcznie albo spróbuj za chwilę.", { tone: "info", icon: "globe" });
      const pick = (key: string, cur: L3): L3 => (texts[key] ? { pl: cur.pl, en: texts[key].en || cur.en, it: texts[key].it || cur.it } : cur);
      setDraft((cur) => (cur ? { ...cur, name: pick("name", cur.name), description: pick("description", cur.description), variants: cur.variants.map((v) => ({ ...v, label: pick(`v:${v.key}`, v.label) })), choices: cur.choices.map((c) => ({ ...c, name: pick(`c:${c.key}`, c.name) })) } : cur));
      toast("Przetłumaczone — rzuć okiem i zapisz", { icon: "globe" });
    } catch {
      toast("Nie udało się przetłumaczyć. Spróbuj jeszcze raz.", { tone: "bad" });
    } finally {
      setBusy(null);
    }
  };

  const pickPhoto = async (picked: File | undefined) => {
    if (!picked) return;
    setBusy("upload");
    try {
      set({ photo: await uploadImage(picked, "dishes") });
      toast("Zdjęcie dodane", { icon: "image" });
    } catch (e) {
      toast((e as Error).message, { tone: "bad" });
    } finally {
      setBusy(null);
      if (file.current) file.current.value = "";
    }
  };

  const save = async () => {
    if (!d) return;
    const found: Errors = {};
    if (!d.name.pl.trim()) found.name = "Wpisz nazwę dania.";
    const single = d.mode === "single";
    const price = single ? parseZl(d.price) : 0;
    if (single && price === null) found.price = "Wpisz cenę, np. 32 albo 24,90.";
    const variants = single
      ? []
      : d.variants.map((v) => {
          const p = parseZl(v.price);
          if (!v.label.pl.trim()) found[`v${v.key}`] = "Nazwij ten wariant, np. „ø 30 cm”.";
          else if (p === null) found[`v${v.key}`] = "Wpisz cenę tego wariantu.";
          return { id: v.id, label: v.label, price: p ?? 0 };
        });
    if (!single && variants.length === 0) found.price = "Dodaj przynajmniej jeden wariant albo wybierz jedną cenę.";
    for (const c of d.choices) if (!c.name.pl.trim()) found[`c${c.key}`] = "Nazwij tę pozycję albo ją usuń.";
    const packaging = d.packaging.trim() ? parseZl(d.packaging) : 0;
    if (packaging === null) found.packaging = "Wpisz kwotę, np. 2 albo 1,50.";
    setErrors(found);
    if (Object.keys(found).length) {
      toast("Popraw zaznaczone pola", { tone: "bad" });
      requestAnimationFrame(() => body.current?.querySelector("[data-error]")?.scrollIntoView({ block: "center", behavior: "smooth" }));
      return;
    }
    const input: ItemInput = {
      id: d.id,
      placeAfterId: d.placeAfterId,
      categoryId: d.categoryId,
      name: d.name,
      description: d.description,
      price: price ?? 0,
      variants,
      size: d.size,
      packaging: packaging ?? 0,
      allergens: d.allergens,
      tags: d.tags,
      photo: d.photo,
      image: d.image,
      art: d.art,
      choices: d.choices.map((c) => ({ id: c.id, name: c.name, part: c.part })),
      extraFor: d.extraFor,
      sideFor: d.sideFor,
      available: d.available,
      orderable: d.orderable,
      featured: d.featured,
    };
    setBusy("save");
    try {
      const r = await saveItem(input);
      if ("error" in r) return toast(r.error, { tone: "bad" });
      onSaved(r.item, d.id === null);
    } catch {
      toast("Nie udało się zapisać. Sprawdź internet i spróbuj jeszcze raz.", { tone: "bad" });
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!d?.id) return;
    setBusy("delete");
    try {
      const r = await deleteItem(d.id);
      if ("error" in r) return toast(r.error, { tone: "bad" });
      setAsk(null);
      onDeleted(d.id);
    } catch {
      toast("Nie udało się usunąć. Spróbuj jeszcze raz.", { tone: "bad" });
    } finally {
      setBusy(null);
    }
  };

  const toggleIn = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);

  return (
    <SidePanel
      open={open}
      onClose={requestClose}
      title={d?.id ? d.name.pl || "Danie" : "Nowe danie"}
      subtitle={d?.id ? "Zmiany widać na stronie zaraz po zapisaniu" : "Pojawi się na stronie zaraz po zapisaniu"}
      footer={
        <button type="button" className="btn btn-lg btn-block" onClick={() => void save()} disabled={busy !== null}>
          {busy === "save" ? <Dots /> : d?.id ? "Zapisz zmiany" : "Dodaj do menu"}
        </button>
      }
    >
      {d && (
        <div ref={body} className="flex flex-col gap-7">
          {/* picture: a photograph and / or a 3D picture */}
          <PictureField key={d.id ?? "new"} value={{ photo: d.photo, image: d.image, art: d.art }} onChange={set} pizza={d.art ? d.art.kind === "pizza" : d.categoryId === "pizza"} uploading={busy === "upload"} disabled={busy !== null} onUpload={(f) => void pickPhoto(f)} />

          {/* texts */}
          <section className="flex flex-col gap-4">
            <div data-error={errors.name ? "" : undefined}>
              <L10nFields label="Nazwa" value={d.name} onChange={(name) => set({ name })} maxLength={80} placeholder="np. Pizza Zamkowa" error={errors.name} />
            </div>
            <L10nFields label="Opis / składniki" value={d.description} onChange={(description) => set({ description })} multiline maxLength={400} placeholder="np. sos pomidorowy, ser, szynka, pieczarki" />
            <div className="flex flex-col items-start gap-2">
              <TranslateButton onClick={() => void translate()} busy={busy === "translate"} disabled={busy !== null} />
              {!aiKeyed && <NoAiHint />}
            </div>
          </section>

          {/* category */}
          <label className="field">
            <span>Kategoria</span>
            <select className="input" value={d.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name.pl}
                  {c.hidden ? " (ukryta)" : ""}
                </option>
              ))}
            </select>
          </label>

          {/* price */}
          <section className="flex flex-col gap-3" data-error={errors.price ? "" : undefined}>
            <GroupLabel>Cena</GroupLabel>
            <Segmented
              size="sm"
              value={d.mode}
              onChange={setMode}
              options={[
                { value: "single", label: "Jedna cena" },
                { value: "variants", label: "Rozmiary / warianty" },
              ]}
            />
            {d.mode === "single" ? (
              <div className="max-w-44">
                <MoneyInput label="Cena w złotych" value={d.price} onChange={(price) => set({ price })} invalid={Boolean(errors.price)} placeholder="np. 32" />
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {d.variants.map((v, i) => (
                  <div key={v.key} className="rounded-2xl bg-fg/5 p-3" data-error={errors[`v${v.key}`] ? "" : undefined}>
                    <div className="flex items-end gap-2">
                      <label className="field min-w-0 flex-1">
                        <span>Wariant {i + 1}</span>
                        <input className="input" value={v.label.pl} maxLength={40} placeholder={i === 0 ? "np. ø 30 cm" : "np. ø 40 cm"} autoComplete="off" onChange={(e) => setVariant(v.key, { label: withPl(v.label, e.target.value) })} />
                      </label>
                      <div className="w-28 shrink-0">
                        <MoneyInput label={`Cena wariantu ${i + 1}`} value={v.price} onChange={(price) => setVariant(v.key, { price })} invalid={Boolean(errors[`v${v.key}`])} />
                      </div>
                      <button type="button" className="grid size-[3.25rem] shrink-0 place-items-center rounded-xl text-muted transition hover:bg-fg/8 hover:text-bad" aria-label={`Usuń wariant ${i + 1}`} onClick={() => set({ variants: d.variants.filter((x) => x.key !== v.key) })}>
                        <Icon name="trash" size={20} />
                      </button>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {(["en", "it"] as const).map((lang) => (
                        <input key={lang} className="input !min-h-11 !py-2" lang={lang} aria-label={`Wariant ${i + 1} — ${lang === "en" ? "angielski" : "włoski"}`} placeholder={lang === "en" ? "po angielsku" : "po włosku"} maxLength={40} value={v.label[lang]} onChange={(e) => setVariant(v.key, { label: { ...v.label, [lang]: e.target.value } })} />
                      ))}
                    </div>
                    {errors[`v${v.key}`] && <p className="mt-2 text-sm font-semibold text-bad">{errors[`v${v.key}`]}</p>}
                  </div>
                ))}
                {d.variants.length < 8 && (
                  <button type="button" className="btn btn-soft btn-sm self-start" onClick={() => set({ variants: [...d.variants, { key: newKey(), id: "", label: emptyL3(), price: "" }] })}>
                    <Icon name="plus" size={16} /> Dodaj wariant
                  </button>
                )}
              </div>
            )}
            {errors.price && <p className="text-sm font-semibold text-bad">{errors.price}</p>}
          </section>

          {/* size + packaging */}
          <section className="grid grid-cols-2 gap-3">
            <label className="field">
              <span>Wielkość</span>
              <input className="input" value={d.size} maxLength={30} placeholder="np. 350 g" autoComplete="off" onChange={(e) => set({ size: e.target.value })} />
            </label>
            <div className="field" data-error={errors.packaging ? "" : undefined}>
              <span>Opakowanie na wynos</span>
              <MoneyInput label="Opłata za opakowanie" value={d.packaging} onChange={(packaging) => set({ packaging })} invalid={Boolean(errors.packaging)} placeholder="0" />
            </div>
            {errors.packaging && <p className="col-span-2 text-sm font-semibold text-bad">{errors.packaging}</p>}
            <p className="col-span-2 text-sm text-muted">Opłatę za opakowanie doliczamy do każdej sztuki w dostawie i na wynos. Puste pole = bez opłaty.</p>
          </section>

          {/* what the guest picks with it: one of a list, a topping of other dishes, a thing offered beside them */}
          <section className="flex flex-col gap-3">
            <GroupLabel>Do wyboru przy zamawianiu</GroupLabel>
            <p className="text-sm text-muted">Gość wybiera jedno z listy, zanim doda to do koszyka, np. smak sosu albo rodzaj warzywa. Pusta lista: nic do wyboru.</p>
            {d.choices.map((c, i) => (
              <div key={c.key} className="rounded-2xl bg-fg/5 p-3" data-error={errors[`c${c.key}`] ? "" : undefined}>
                <div className="flex items-end gap-2">
                  <label className="field min-w-0 flex-1">
                    <span>Pozycja {i + 1}</span>
                    <input className="input" value={c.name.pl} maxLength={40} placeholder={i === 0 ? "np. czosnkowy" : "np. barbecue"} autoComplete="off" onChange={(e) => setChoice(c.key, { name: withPl(c.name, e.target.value) })} />
                  </label>
                  <button type="button" className="grid size-[3.25rem] shrink-0 place-items-center rounded-xl text-muted transition hover:bg-fg/8 hover:text-bad" aria-label={`Usuń pozycję ${i + 1}`} onClick={() => set({ choices: d.choices.filter((x) => x.key !== c.key) })}>
                    <Icon name="trash" size={20} />
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {(["en", "it"] as const).map((lang) => (
                    <input key={lang} className="input !min-h-11 !py-2" lang={lang} aria-label={`Pozycja ${i + 1} — ${lang === "en" ? "angielski" : "włoski"}`} placeholder={lang === "en" ? "po angielsku" : "po włosku"} maxLength={40} value={c.name[lang]} onChange={(e) => setChoice(c.key, { name: { ...c.name, [lang]: e.target.value } })} />
                  ))}
                </div>
                {d.extraFor.length > 0 && (
                  <label className="field mt-2">
                    <span>Na zdjęciu pizzy</span>
                    <select className="input" value={c.part} onChange={(e) => setChoice(c.key, { part: e.target.value })}>
                      <option value="">nie pokazuj</option>
                      {PIZZA_TOPPINGS.map((k) => (
                        <option key={k} value={k}>
                          {TOPPING_NAMES[k] ?? k.replace(/_/g, " ")}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {errors[`c${c.key}`] && <p className="mt-2 text-sm font-semibold text-bad">{errors[`c${c.key}`]}</p>}
              </div>
            ))}
            {d.choices.length < 40 && (
              <button type="button" className="btn btn-soft btn-sm self-start" onClick={() => set({ choices: [...d.choices, { key: newKey(), id: "", name: emptyL3(), part: "" }] })}>
                <Icon name="plus" size={16} /> Dodaj pozycję
              </button>
            )}
          </section>

          {(
            [
              { key: "extraFor", title: "Dodatek do", text: "Gość dobiera to do dania z zaznaczonej kategorii, w jego rozmiarze (np. dodatki do pizzy). Osobno się tego nie zamawia." },
              { key: "sideFor", title: "Proponuj obok", text: "Pokazujemy to w oknie dania z zaznaczonej kategorii jako osobną pozycję, np. sos przy pizzy." },
            ] as const
          ).map((row) => {
            const other = row.key === "extraFor" ? "sideFor" : "extraFor";
            return (
              <section key={row.key}>
                <GroupLabel>{row.title}</GroupLabel>
                <p className="mt-1 text-sm text-muted">{row.text}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {categories
                    .filter((cat) => cat.id !== d.categoryId)
                    .map((cat) => {
                      const on = d[row.key].includes(cat.id);
                      return (
                        <button key={cat.id} type="button" role="checkbox" aria-checked={on} onClick={() => set({ [row.key]: toggleIn(d[row.key], cat.id), ...(on ? {} : { [other]: d[other].filter((x) => x !== cat.id) }) })} className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors ${on ? "bg-accent text-on-accent" : "bg-fg/6"}`}>
                          {on && <Icon name="check" size={14} strokeWidth={3} />}
                          {cat.name.pl}
                        </button>
                      );
                    })}
                </div>
              </section>
            );
          })}

          {/* switches */}
          <section className="flex flex-col">
            {[
              { key: "available" as const, title: "Dostępne", text: "Wyłącz, gdy danie chwilowo się skończyło." },
              { key: "orderable" as const, title: "W dostawie", text: "Można je zamówić online z dostawą i na wynos." },
              { key: "featured" as const, title: "Może być daniem dnia", text: "Trafia do codziennej rotacji „Polecamy dziś”." },
            ].map((row) => (
              <div key={row.key} className="flex items-center justify-between gap-4 border-b border-line py-3 last:border-0">
                <div className="min-w-0">
                  <p className="font-semibold">{row.title}</p>
                  <p className="text-sm text-muted">{row.text}</p>
                </div>
                <Toggle checked={d[row.key]} onChange={(v) => set({ [row.key]: v })} />
              </div>
            ))}
          </section>

          {/* allergens */}
          <section>
            <GroupLabel>Alergeny</GroupLabel>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {Object.entries(allergenNames).map(([n, names]) => {
                const num = Number(n);
                const on = d.allergens.includes(num);
                return (
                  <button key={n} type="button" role="checkbox" aria-checked={on} onClick={() => set({ allergens: toggleIn(d.allergens, num) })} className={`flex min-h-11 items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm font-semibold transition-colors ${on ? "bg-accent text-on-accent" : "bg-fg/6"}`}>
                    <span className={`tnum grid size-6 shrink-0 place-items-center rounded-full text-xs ${on ? "bg-on-accent/20" : "bg-fg/10"}`}>{on ? <Icon name="check" size={13} strokeWidth={3} /> : n}</span>
                    <span className="min-w-0 truncate">{names.pl}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* tags */}
          <section>
            <GroupLabel>Oznaczenia na stronie</GroupLabel>
            <div className="mt-3 flex flex-wrap gap-2">
              {itemTags.map((tag) => {
                const on = d.tags.includes(tag);
                return (
                  <button key={tag} type="button" role="checkbox" aria-checked={on} onClick={() => set({ tags: toggleIn(d.tags, tag) })} className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors ${on ? "bg-accent text-on-accent" : "bg-fg/6"}`}>
                    {on && <Icon name="check" size={14} strokeWidth={3} />}
                    {common.pl.tags[tag]}
                  </button>
                );
              })}
            </div>
          </section>

          {d.id && (
            <section className="flex flex-wrap gap-2 border-t border-line pt-5">
              <button type="button" className="btn btn-soft btn-sm" disabled={busy !== null} onClick={() => (dirty ? toast("Najpierw zapisz zmiany w tym daniu.", { tone: "info" }) : onDuplicate(d.id!))}>
                <Icon name="copy" size={16} /> Duplikuj
              </button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy !== null} onClick={() => setAsk("delete")}>
                <Icon name="trash" size={16} /> Usuń danie
              </button>
            </section>
          )}
        </div>
      )}

      <ConfirmSheet open={ask === "discard"} onClose={() => setAsk(null)} title="Zamknąć bez zapisywania?" confirmLabel="Tak, porzuć zmiany" cancelLabel="Wróć do edycji" onConfirm={() => (setAsk(null), onClose())}>
        Zmiany w tym daniu nie zostały jeszcze zapisane.
      </ConfirmSheet>
      <ConfirmSheet open={ask === "delete"} onClose={() => setAsk(null)} title={`Usunąć „${d?.name.pl ?? ""}”?`} confirmLabel="Tak, usuń z menu" onConfirm={() => void remove()} busy={busy === "delete"}>
        Danie zniknie ze strony i z zamawiania. Jeśli tylko chwilowo go nie ma, lepiej wyłącz „Dostępne”.
      </ConfirmSheet>
    </SidePanel>
  );
}
