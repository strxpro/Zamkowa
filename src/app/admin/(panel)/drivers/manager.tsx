"use client";
/**
 * Drivers: a live map (drivers' phones + doors of the open deliveries), the list with each
 * driver's state, and the sheets to add / edit a driver and hand him his personal link or QR code.
 */
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { LiveMap } from "@/components/map";
import { Dots } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import type { AdminBoard } from "@/lib/orders";
import { useLive } from "@/lib/use-live";
import { telHref } from "@/lib/util";
import { Avatar, Badge, Card, Empty, Field, SectionTitle } from "../ui";
import { Toggle } from "../ui-client";
import { regenerateToken, saveDriver, setDriverActive, type Result } from "./actions";

export type DriverCard = { id: string; name: string; phone: string; vehicle?: string; active: boolean; link: string; qr: string };
type Draft = { id?: string; name: string; phone: string; vehicle: string };

const OPEN = ["accepted", "preparing", "ready", "on_the_way"];
const secondsSince = (iso: string | undefined, now: string) => (iso ? Math.max(0, Math.round((Date.parse(now) - Date.parse(iso)) / 1000)) : null);
const seen = (s: number | null) => (s === null ? "brak pozycji GPS" : s < 60 ? "GPS przed chwilą" : s < 3600 ? `GPS ${Math.round(s / 60)} min temu` : s < 86400 ? `GPS ${Math.floor(s / 3600)} h temu` : "GPS dawno temu");

export function DriversManager({ drivers, initial }: { drivers: DriverCard[]; initial: AdminBoard }) {
  const { data, refresh } = useLive<AdminBoard>("/api/orders/admin", 5000, initial);
  const board = data ?? initial;
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [linkFor, setLinkFor] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);

  const run = async (key: string, fn: () => Promise<Result>) => {
    setBusy(key);
    try {
      const r = await fn();
      if ("error" in r) toast(r.error, { tone: "bad" });
      else toast(r.ok);
      router.refresh();
      await refresh();
      return !("error" in r);
    } catch {
      toast("Nie udało się — sprawdź internet i spróbuj jeszcze raz.", { tone: "bad" });
      return false;
    } finally {
      setBusy(null);
    }
  };

  const live = useMemo(() => new Map(board.drivers.map((d) => [d.id, d])), [board.drivers]);
  const deliveries = useMemo(() => board.orders.filter((o) => o.type === "delivery" && OPEN.includes(o.status)), [board.orders]);

  const mapDrivers = useMemo(
    () =>
      board.drivers
        .filter((d) => d.active && typeof d.lat === "number" && typeof d.lng === "number")
        .map((d) => ({ id: d.id, label: d.name, lat: d.lat as number, lng: d.lng as number, dim: (secondsSince(d.lastSeenAt, board.now) ?? Infinity) > 180 })),
    [board.drivers, board.now],
  );
  const stops = useMemo(
    () =>
      deliveries
        .filter((o) => typeof o.address?.lat === "number" && typeof o.address?.lng === "number")
        .map((o) => ({ id: o.id, label: o.code, lat: o.address?.lat as number, lng: o.address?.lng as number, tone: o.status === "on_the_way" ? ("plum" as const) : o.status === "ready" ? ("forest" as const) : ("saffron" as const) })),
    [deliveries],
  );

  const linked = linkFor ? drivers.find((d) => d.id === linkFor) : undefined;
  useEffect(() => setArmed(false), [linkFor]);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast("Link skopiowany — wklej go kierowcy w SMS-ie.");
    } catch {
      toast("Nie udało się skopiować — przytrzymaj link palcem.", { tone: "bad" });
    }
  };

  return (
    <>
      <Card pad={false} className="overflow-hidden">
        <div className="relative isolate h-72 sm:h-96">
          <LiveMap center={board.restaurant} restaurant={board.restaurant} drivers={mapDrivers} stops={stops} labels={{ restaurant: board.restaurant.name }} zoomControl />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3 text-sm text-muted sm:px-6">
          <span className="inline-flex items-center gap-2 font-semibold text-fg">
            <span className="dot dot-live text-ok" /> Na żywo
          </span>
          <span>
            {mapDrivers.length ? `${mapDrivers.length} ${mapDrivers.length === 1 ? "kierowca" : "kierowców"} na mapie` : "Żaden kierowca nie wysyła teraz pozycji"} · {deliveries.length ? `${deliveries.length} ${deliveries.length === 1 ? "otwarta dostawa" : deliveries.length < 5 ? "otwarte dostawy" : "otwartych dostaw"}` : "brak otwartych dostaw"}
          </span>
        </div>
      </Card>

      <div>
        <SectionTitle
          action={
            <button type="button" onClick={() => setDraft({ name: "", phone: "", vehicle: "" })} className="btn btn-sm">
              <Icon name="plus" size={16} /> Dodaj kierowcę
            </button>
          }
        >
          Zespół
        </SectionTitle>
        {drivers.length === 0 && <Empty icon="scooter" title="Nie masz jeszcze kierowców" text="Dodaj pierwszego — dostanie link, pod którym zobaczy swoje kursy i mapę." />}
        <div className="grid gap-3 sm:grid-cols-2">
          {drivers.map((d) => {
            const now = live.get(d.id);
            const mine = board.orders.filter((o) => o.driverId === d.id && OPEN.includes(o.status));
            const onRoad = mine.find((o) => o.status === "on_the_way");
            return (
              <Card key={d.id} className={d.active ? "" : "opacity-70"}>
                <div className="flex items-start gap-3">
                  <Avatar name={d.name} accent={d.active ? "plum" : "ink"} size={52} />
                  <div className="min-w-0 flex-1">
                    <p className="display truncate text-2xl leading-tight">{d.name}</p>
                    <p className="truncate text-sm text-muted">{[d.vehicle, d.phone].filter(Boolean).join(" · ")}</p>
                  </div>
                  <Toggle checked={d.active} onChange={async (on) => void (await run(`active:${d.id}`, () => setDriverActive(d.id, on)))} />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {!d.active ? <Badge>konto wyłączone</Badge> : onRoad ? <Badge tone="info" dot>w trasie · {onRoad.code}</Badge> : mine.length ? <Badge tone="warn">czeka na {mine.map((o) => o.code).join(", ")}</Badge> : <Badge tone="ok">bez kursu</Badge>}
                  {d.active && <Badge>{seen(secondsSince(now?.lastSeenAt, board.now))}</Badge>}
                </div>
                {onRoad?.address && (
                  <p className="mt-2 text-sm text-muted">
                    Jedzie na: {onRoad.address.street}, {onRoad.address.city}
                    {typeof onRoad.delivery?.etaMin === "number" ? ` · ${onRoad.delivery.etaMin} min` : ""}
                  </p>
                )}

                <div className="mt-4 grid grid-cols-[1fr_auto_auto] gap-2">
                  <button type="button" onClick={() => setLinkFor(d.id)} disabled={!d.active} className="btn btn-sm">
                    <Icon name="qr" size={16} /> Link i kod QR
                  </button>
                  <button type="button" onClick={() => setDraft({ id: d.id, name: d.name, phone: d.phone, vehicle: d.vehicle ?? "" })} className="btn btn-soft btn-sm" aria-label={`Edytuj: ${d.name}`}>
                    <Icon name="edit" size={16} />
                  </button>
                  <a href={telHref(d.phone)} className="btn btn-soft btn-sm" aria-label={`Zadzwoń: ${d.name}`}>
                    <Icon name="phone" size={16} />
                  </a>
                </div>
              </Card>
            );
          })}
        </div>
      </div>

      {/* add / edit */}
      <Sheet open={draft !== null} onClose={() => setDraft(null)} title={draft?.id ? "Edytuj kierowcę" : "Nowy kierowca"} size="sm">
        {draft && (
          <form
            className="flex flex-col gap-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run("save", () => saveDriver(draft))) setDraft(null);
            }}
          >
            <Field label="Imię">
              <input className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} autoComplete="off" maxLength={40} required placeholder="np. Marek" />
            </Field>
            <Field label="Telefon" hint="Gość zobaczy go tylko wtedy, gdy kierowca jest w drodze do niego.">
              <input className="input" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} type="tel" inputMode="tel" autoComplete="off" required placeholder="600 100 200" />
            </Field>
            <Field label="Auto (opcjonalnie)" hint="Pomaga gościowi rozpoznać kierowcę pod domem.">
              <input className="input" value={draft.vehicle} onChange={(e) => setDraft({ ...draft, vehicle: e.target.value })} autoComplete="off" maxLength={40} placeholder="np. Škoda Fabia" />
            </Field>
            <button className="btn btn-lg btn-block" disabled={busy !== null}>
              {busy === "save" ? <Dots /> : draft.id ? "Zapisz" : "Dodaj kierowcę"}
            </button>
          </form>
        )}
      </Sheet>

      {/* personal link */}
      <Sheet open={Boolean(linked)} onClose={() => setLinkFor(null)} title={linked ? `Aplikacja: ${linked.name}` : ""} size="sm">
        {linked && (
          <div className="flex flex-col gap-4">
            <p className="text-muted">Pokaż ten kod do zeskanowania aparatem telefonu albo wyślij link SMS-em. Link działa jak klucz: kto go ma, widzi kursy.</p>
            {/* a QR code must stay dark-on-white to scan, whatever the theme */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={linked.qr} alt={`Kod QR z linkiem dla: ${linked.name}`} width={280} height={280} className="mx-auto aspect-square w-full max-w-52 rounded-3xl" />
            <input readOnly value={linked.link} onFocus={(e) => e.currentTarget.select()} className="input text-sm" aria-label="Link do aplikacji kierowcy" />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => copy(linked.link)} className="btn btn-block">
                <Icon name="copy" size={17} /> Skopiuj link
              </button>
              <a href={linked.link} target="_blank" rel="noreferrer" className="btn btn-soft btn-block">
                <Icon name="external" size={17} /> Otwórz
              </a>
            </div>
            <button
              type="button"
              disabled={busy !== null}
              className="btn btn-ghost btn-block"
              style={armed ? { ["--btn-bg" as string]: "var(--c-bad)", ["--btn-fg" as string]: "var(--c-paper)" } : undefined}
              onClick={async () => {
                if (!armed) return setArmed(true);
                setArmed(false);
                await run("token", () => regenerateToken(linked.id));
              }}
            >
              {busy === "token" ? <Dots /> : armed ? "Tak — stary link przestanie działać" : "Wygeneruj nowy link"}
            </button>
          </div>
        )}
      </Sheet>
    </>
  );
}
