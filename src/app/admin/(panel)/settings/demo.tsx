"use client";
/** Ustawienia → Dane demo: what is sample data, how to remove it, how to start over. */
import { useState } from "react";
import { Icon } from "@/components/ui/icon";
import { ConfirmSheet } from "../form-kit";
import { Callout } from "../ui";
import { removeDemoData, restoreStartData } from "./actions";
import type { DemoCounts } from "./demo-ops";
import { Section, useSave } from "./kit";

type Props = { counts: DemoCounts; open: boolean; onToggle: () => void };

const rows: { key: keyof DemoCounts; label: string; href: string }[] = [
  { key: "reservations", label: "Rezerwacje", href: "/admin/reservations" },
  { key: "orders", label: "Zamówienia", href: "/admin/orders" },
  { key: "reviews", label: "Opinie", href: "/admin/reviews" },
  { key: "tips", label: "Napiwki", href: "/admin/tips" },
  { key: "mails", label: "Wiadomości e-mail", href: "/admin/mail" },
];

export function DemoSection({ counts, open, onToggle }: Props) {
  const total = rows.reduce((sum, r) => sum + counts[r.key], 0);
  const [ask, setAsk] = useState<null | "remove" | "restore" | "restore-sure">(null);
  const { busy, run } = useSave();

  return (
    <Section id="demo" icon="sparkle" title="Dane demo" summary={total ? `Przykładowych wpisów: ${total}` : "Nie ma już przykładowych wpisów"} open={open} onToggle={onToggle}>
      <p className="text-muted">
        Żeby panel nie był pusty na start, wgraliśmy trochę <b className="text-fg">przykładowych wpisów</b>: kilka rezerwacji, zamówień, opinii, napiwków i wiadomości. To nie są prawdziwi goście — w panelu mają znaczek „demo”. Przykładowe są też osoby z obsługi, karty napiwków i kierowcy; te zmienisz w ich zakładkach.
      </p>

      <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center justify-between gap-3 rounded-2xl bg-fg/4 px-4 py-3">
            <span className="font-semibold">{r.label}</span>
            <span className={`tnum rounded-full px-2.5 py-1 text-sm font-bold ${counts[r.key] ? "bg-saffron/30" : "bg-fg/6 text-muted"}`}>{counts[r.key] ? `${counts[r.key]} demo` : "czysto"}</span>
          </li>
        ))}
      </ul>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl bg-fg/4 p-4">
          <p className="font-bold">Zaczynasz na poważnie?</p>
          <p className="mt-1 text-sm text-muted">Usuń przykładowe rezerwacje, zamówienia, opinie, napiwki i wiadomości. Menu, plan sali, obsługa, karty napiwków i kierowcy zostają.</p>
          <button type="button" className="btn btn-block mt-4" disabled={!total || busy} onClick={() => setAsk("remove")}>
            <Icon name="trash" size={18} /> {total ? "Usuń dane demo" : "Dane demo już usunięte"}
          </button>
        </div>
        <div className="rounded-2xl bg-fg/4 p-4">
          <p className="font-bold">Chcesz zacząć od zera?</p>
          <p className="mt-1 text-sm text-muted">Wszystko wraca do stanu z pierwszego uruchomienia: menu, ceny, godziny, sala i przykładowe wpisy. Twoje zmiany przepadną.</p>
          <button type="button" className="btn btn-ghost btn-block mt-4" disabled={busy} onClick={() => setAsk("restore")}>
            <Icon name="refresh" size={18} /> Przywróć dane startowe
          </button>
        </div>
      </div>

      <div className="mt-5">
        <Callout tone="info">Przed większymi porządkami pobierz kopię danych — znajdziesz ją niżej, w sekcji „Konto”.</Callout>
      </div>

      <ConfirmSheet open={ask === "remove"} onClose={() => setAsk(null)} title="Usunąć dane demo?" confirmLabel="Tak, usuń dane demo" busy={busy} onConfirm={() => run(removeDemoData).then(() => setAsk(null))}>
        Znikną przykładowe rezerwacje, zamówienia, opinie, napiwki i wiadomości ({total}). Prawdziwych wpisów nie ruszamy. Menu, sala, obsługa, karty napiwków i kierowcy zostają. Tego nie da się cofnąć.
      </ConfirmSheet>

      <ConfirmSheet open={ask === "restore"} onClose={() => setAsk(null)} title="Przywrócić dane startowe?" confirmLabel="Dalej" danger={false} onConfirm={() => setAsk("restore-sure")}>
        Skasujemy wszystko, co jest teraz w panelu — także prawdziwe zamówienia, rezerwacje i opinie — i wgramy dane z pierwszego dnia. Zostają tylko połączenia z kasą i ekranem dla obsługi.
      </ConfirmSheet>

      <ConfirmSheet open={ask === "restore-sure"} onClose={() => setAsk(null)} title="Na pewno? To ostatnie pytanie" confirmLabel="Tak, skasuj i przywróć" busy={busy} onConfirm={() => run(restoreStartData).then(() => setAsk(null))} cancelLabel="Nie, zostaw wszystko">
        Twoje menu, ceny, godziny, teksty i wszystkie wpisy zostaną zastąpione danymi startowymi. Tej operacji nie cofniemy — jeśli nie masz kopii danych, pobierz ją najpierw.
      </ConfirmSheet>
    </Section>
  );
}
