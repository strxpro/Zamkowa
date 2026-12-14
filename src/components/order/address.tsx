"use client";
/**
 * Where to deliver: street + town, then a pin on the map. The address search is a convenience
 * (it may be offline) — tapping the map, dragging the pin or "use my location" always work, and
 * the distance, zone, fee and drive time are computed from the pin alone.
 */
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n";
import { LiveMap } from "@/components/map";
import { Dots } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import type { OrderSettings, Quote } from "./pricing";
import { fill, km } from "./text";

export type Address = { street: string; city: string; note: string; lat: number | null; lng: number | null };
type Hit = { label: string; lat: number; lng: number; distanceM: number };

/** red ring of a field that stops the order (same look as the booking form) */
export const BAD = "!shadow-[inset_0_0_0_2px_var(--c-bad)]";

export function AddressBlock({ value, onChange, settings, quote, errors, onPickup }: { value: Address; onChange: (next: Address) => void; settings: OrderSettings; quote: Quote; errors: { street?: boolean; city?: boolean; pin?: boolean }; onPickup?: () => void }) {
  const { d, money, locale } = useI18n();
  const a = d.order.address;
  const [busy, setBusy] = useState<"find" | "locate" | null>(null);
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [focusKey, setFocusKey] = useState(0);
  const asked = useRef("");
  // a search may answer seconds later: apply it to what the guest has typed by then, and only if nothing newer happened
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  });
  const turn = useRef(0);

  const located = typeof value.lat === "number" && typeof value.lng === "number";
  const zones = [...settings.delivery.zones].sort((x, y) => x.radiusKm - y.radiusKm);
  const maxKm = zones[zones.length - 1]?.radiusKm ?? 0;
  const zoneIndex = quote.zone ? zones.findIndex((z) => z.id === quote.zone?.id) : -1;

  const pin = (lat: number, lng: number, fly = true) => {
    turn.current++;
    onChange({ ...latest.current, lat, lng });
    setHits(null);
    setMsg(null);
    if (fly) setFocusKey((k) => k + 1);
  };

  const find = async () => {
    const q = `${value.street.trim()}, ${value.city.trim()}`;
    if (value.street.trim().length < 3 || busy === "find") return;
    asked.current = q;
    const mine = ++turn.current;
    setBusy("find");
    setMsg(null);
    setHits(null);
    try {
      const res = await fetch(`/api/geo/search?q=${encodeURIComponent(q)}`);
      const json = (await res.json()) as { results?: Hit[]; offline?: boolean };
      const list = json.results ?? [];
      if (mine !== turn.current) return; // the guest set the pin by hand in the meantime
      if (list.length === 1) pin(list[0].lat, list[0].lng);
      else if (list.length > 1) setHits(list.slice(0, 4));
      else setMsg(json.offline ? a.offline : a.notFound);
    } catch {
      if (mine === turn.current) setMsg(a.offline);
    } finally {
      setBusy((b) => (b === "find" ? null : b));
    }
  };

  const locate = () => {
    if (!("geolocation" in navigator)) return setMsg(a.locateFail);
    setBusy("locate");
    setMsg(null);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setBusy(null);
        pin(p.coords.latitude, p.coords.longitude);
      },
      (err) => {
        setBusy(null);
        setMsg(err.code === err.PERMISSION_DENIED ? a.locateDenied : a.locateFail);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
        <label className="field">
          <span>{a.street}</span>
          <input
            className={`input ${errors.street ? BAD : ""}`}
            value={value.street}
            onChange={(e) => onChange({ ...value, street: e.target.value })}
            // a typed address with a house number and no pin yet: look it up without being asked
            onBlur={() => !located && /\d/.test(value.street) && asked.current !== `${value.street.trim()}, ${value.city.trim()}` && void find()}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void find())}
            placeholder={a.streetPh}
            autoComplete="street-address"
            enterKeyHint="search"
            maxLength={120}
            aria-invalid={errors.street || undefined}
            data-field="street"
          />
        </label>
        <label className="field">
          <span>{a.city}</span>
          <input className={`input ${errors.city ? BAD : ""}`} value={value.city} onChange={(e) => onChange({ ...value, city: e.target.value })} autoComplete="address-level2" maxLength={60} aria-invalid={errors.city || undefined} data-field="city" />
        </label>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" onClick={find} disabled={busy !== null || value.street.trim().length < 3} className="btn btn-soft min-w-0 px-3">
          {busy === "find" ? (
            <Dots />
          ) : (
            <>
              <Icon name="search" size={17} className="shrink-0" /> <span className="truncate">{a.find}</span>
            </>
          )}
        </button>
        <button type="button" onClick={locate} disabled={busy === "locate"} className="btn btn-soft min-w-0 px-3">
          {busy === "locate" ? (
            <Dots />
          ) : (
            <>
              <Icon name="navigation" size={17} className="shrink-0" /> <span className="truncate">{a.locate}</span>
            </>
          )}
        </button>
      </div>

      <AnimatePresence initial={false}>
        {busy && (
          <motion.p key="busy" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-sm text-muted" role="status">
            {busy === "find" ? a.finding : a.locating}
          </motion.p>
        )}
        {msg && !busy && (
          <motion.p key="msg" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-start gap-2 rounded-2xl bg-warn/18 px-3.5 py-2.5 text-sm font-semibold" role="status">
            <Icon name="info" size={17} className="mt-0.5 shrink-0" /> {msg}
          </motion.p>
        )}
        {hits && !busy && (
          <motion.div key="hits" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <p className="mb-1.5 text-sm font-semibold text-muted">{a.pickOne}</p>
            <ul className="flex flex-col gap-1.5">
              {hits.map((h, i) => (
                <li key={i}>
                  <button type="button" onClick={() => pin(h.lat, h.lng)} className="flex min-h-12 w-full items-center gap-3 rounded-2xl bg-fg/6 px-3.5 py-2 text-left transition active:scale-[0.985]">
                    <Icon name="pin" size={18} className="shrink-0 text-accent" />
                    <span className="min-w-0 flex-1 text-[0.95rem] leading-snug">{h.label}</span>
                    <span className="tnum shrink-0 text-sm text-muted">{km(h.distanceM, locale)} km</span>
                  </button>
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>

      <div>
        <div className={`relative isolate h-72 overflow-hidden rounded-[var(--r-md)] sm:h-80 ${errors.pin ? "shadow-[0_0_0_3px_var(--c-bad)]" : ""}`} data-invalid={errors.pin || undefined} data-field="pin" tabIndex={-1}>
          <LiveMap
            center={settings.contact}
            restaurant={settings.contact}
            customer={located ? { lat: value.lat as number, lng: value.lng as number } : null}
            pick
            onPick={(p) => pin(p.lat, p.lng, false)}
            zones={zones}
            activeZone={!located ? undefined : zoneIndex >= 0 ? zoneIndex : "out"}
            focusKey={focusKey}
            labels={{ restaurant: settings.name, customer: a.you }}
            zoomControl
          />
        </div>
        <p className="mt-2 flex items-start gap-2 text-sm text-muted">
          <Icon name="pin" size={16} className="mt-0.5 shrink-0" /> {a.mapHint}
        </p>
      </div>

      <AnimatePresence mode="popLayout" initial={false}>
        {!located ? (
          <motion.p key="none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className={`rounded-2xl px-4 py-3 font-semibold ${errors.pin ? "bg-bad/14 text-bad" : "bg-fg/6"}`}>
            {a.pinMissing}
          </motion.p>
        ) : quote.zone ? (
          <motion.div key="ok" data-theme="navy" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 380, damping: 30 }} className="rounded-[var(--r-md)] bg-bg px-4 py-3.5 text-fg">
            <p className="display flex items-center gap-2 text-2xl">
              <Icon name="check" size={22} strokeWidth={2.4} /> {a.zoneOk}
            </p>
            <p className="tnum mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[0.95rem]">
              <span>{fill(a.distance, { km: km(quote.distanceM ?? 0, locale) })}</span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold">{quote.deliveryFee ? fill(a.fee, { fee: money(quote.deliveryFee) }) : a.feeFree}</span>
              {quote.zone.minOrder > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{fill(a.min, { amount: money(quote.zone.minOrder) })}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{fill(a.eta, { min: quote.window.leadMin })}</span>
            </p>
          </motion.div>
        ) : (
          <motion.div key="out" data-theme="wine" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 380, damping: 30 }} className="rounded-[var(--r-md)] bg-bg px-4 py-4 text-fg" role="alert">
            <p className="display text-2xl">{a.outTitle}</p>
            <p className="mt-1">{fill(a.outText, { km: km(quote.distanceM ?? 0, locale), max: maxKm.toLocaleString(locale) })}</p>
            {onPickup && (
              <button type="button" onClick={onPickup} className="btn btn-ink btn-block mt-3">
                <Icon name="bag" size={18} /> {a.switchPickup}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <label className="field">
        <span>{a.note}</span>
        <input className="input" value={value.note} onChange={(e) => onChange({ ...value, note: e.target.value })} placeholder={a.notePh} maxLength={200} autoComplete="off" />
      </label>
    </div>
  );
}
