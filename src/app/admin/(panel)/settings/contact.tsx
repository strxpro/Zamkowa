"use client";
/** Ustawienia → Kontakt i adres. */
import type { Settings } from "@/lib/types";
import { Icon } from "@/components/ui/icon";
import { GroupLabel, parseDecimal } from "../form-kit";
import { saveContact } from "./actions";
import { SaveBar, Section, TextField, useDraft, useSave } from "./kit";

type Props = { settings: Settings; open: boolean; onToggle: () => void };

const coord = (n: number) => String(n).replace(".", ",");
/** "43430" → "43-430" while typing */
const postal = (text: string) => {
  const digits = text.replace(/\D/g, "").slice(0, 5);
  return digits.length > 2 ? `${digits.slice(0, 2)}-${digits.slice(2)}` : digits;
};

export function ContactSection({ settings, open, onToggle }: Props) {
  const c = settings.contact;
  const { draft, set, dirty, reset, commit } = useDraft({
    name: settings.name,
    phone: c.phone,
    phone2: c.phone2 ?? "",
    email: c.email,
    street: c.street,
    postal: c.postal,
    city: c.city,
    lat: coord(c.lat),
    lng: coord(c.lng),
    mapsUrl: c.mapsUrl,
    facebook: c.facebook ?? "",
    instagram: c.instagram ?? "",
    tiktok: c.tiktok ?? "",
    tripadvisor: c.tripadvisor ?? "",
  });
  const { busy, run } = useSave();
  const lat = parseDecimal(draft.lat);
  const lng = parseDecimal(draft.lng);
  const pinOk = lat !== null && lng !== null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

  const save = () => run(() => saveContact({ ...draft, lat: lat ?? Number.NaN, lng: lng ?? Number.NaN }), commit);

  return (
    <Section id="kontakt" icon="phone" title="Kontakt i adres" summary={`${c.street}, ${c.city} · ${c.phone}`} open={open} onToggle={onToggle} dirty={dirty}>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Nazwa restauracji" value={draft.name} onChange={(name) => set({ name })} maxLength={60} className="sm:col-span-2" />
        <TextField label="Telefon" value={draft.phone} onChange={(phone) => set({ phone })} type="tel" inputMode="tel" autoComplete="tel" hint="Ten numer goście widzą na stronie." />
        <TextField label="Drugi telefon (nie musi być)" value={draft.phone2} onChange={(phone2) => set({ phone2 })} type="tel" inputMode="tel" />
        <TextField label="E-mail" value={draft.email} onChange={(email) => set({ email })} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" className="sm:col-span-2" />
      </div>

      <GroupLabel className="mb-3 mt-7">Adres</GroupLabel>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Ulica i numer" value={draft.street} onChange={(street) => set({ street })} autoComplete="street-address" className="sm:col-span-2" />
        <TextField label="Kod pocztowy" value={draft.postal} onChange={(v) => set({ postal: postal(v) })} inputMode="numeric" placeholder="43-430" autoComplete="postal-code" />
        <TextField label="Miejscowość" value={draft.city} onChange={(city) => set({ city })} autoComplete="address-level2" />
      </div>

      <GroupLabel className="mb-3 mt-7">Pinezka na mapie</GroupLabel>
      <div className="grid grid-cols-2 gap-4">
        <TextField label="Szerokość" value={draft.lat} onChange={(v) => set({ lat: v.replace(/[^\d.,-]/g, "") })} inputMode="decimal" placeholder="49,8020" aria-invalid={lat === null || undefined} />
        <TextField label="Długość" value={draft.lng} onChange={(v) => set({ lng: v.replace(/[^\d.,-]/g, "") })} inputMode="decimal" placeholder="18,7893" aria-invalid={lng === null || undefined} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        {pinOk ? (
          <a className="btn btn-soft btn-sm" href={`https://www.google.com/maps?q=${lat},${lng}`} target="_blank" rel="noreferrer">
            <Icon name="pin" size={16} /> Otwórz w mapach
          </a>
        ) : (
          <span className="text-sm font-semibold text-bad">Te dwie liczby nie wyglądają na miejsce na mapie.</span>
        )}
        <p className="min-w-0 flex-1 basis-56 text-sm text-muted">Od tego punktu liczymy odległość dowozu. W Mapach Google przytrzymaj palec na budynku — pokażą się obie liczby.</p>
      </div>
      <TextField label="Link do restauracji w Mapach Google" value={draft.mapsUrl} onChange={(mapsUrl) => set({ mapsUrl })} inputMode="url" autoCapitalize="none" placeholder="https://maps.google.com/…" hint="Pod tym linkiem goście włączają nawigację. Puste pole = link do pinezki." className="mt-4" />

      <GroupLabel className="mb-3 mt-7">Media społecznościowe</GroupLabel>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Facebook" value={draft.facebook} onChange={(facebook) => set({ facebook })} inputMode="url" autoCapitalize="none" placeholder="https://facebook.com/…" />
        <TextField label="Instagram" value={draft.instagram} onChange={(instagram) => set({ instagram })} inputMode="url" autoCapitalize="none" placeholder="https://instagram.com/…" />
        <TextField label="TikTok" value={draft.tiktok} onChange={(tiktok) => set({ tiktok })} inputMode="url" autoCapitalize="none" placeholder="https://tiktok.com/@…" />
        <TextField label="Tripadvisor" value={draft.tripadvisor} onChange={(tripadvisor) => set({ tripadvisor })} inputMode="url" autoCapitalize="none" placeholder="https://tripadvisor.com/…" />
      </div>
      <p className="mt-2 text-sm text-muted">Puste pole = ikonki nie ma na stronie.</p>

      <SaveBar dirty={dirty} busy={busy} onSave={save} onReset={reset} label="Zapisz kontakt" />
    </Section>
  );
}
