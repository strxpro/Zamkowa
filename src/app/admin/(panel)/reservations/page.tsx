import { staffBoard } from "@/lib/availability";
import { db } from "@/lib/db";
import { addDays, local } from "@/lib/util";
import { Page } from "../ui";
import { AutoRefresh } from "../ui-client";
import { ReservationsBoard } from "./board";
import { RulesForm } from "./rules";

export const metadata = { title: "Rezerwacje" };
export const dynamic = "force-dynamic";

/** One day of bookings: the list with one-tap actions, the room at a chosen hour, the booking rules. */
export default async function ReservationsAdmin({ searchParams }: { searchParams: Promise<{ date?: string | string[] }> }) {
  const q = await searchParams;
  const asked = Array.isArray(q.date) ? q.date[0] : q.date;
  const today = local().date;
  const date = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked)) ? asked : today;
  const [board, settings, all] = await Promise.all([staffBoard(date), db.settings(), db.list("reservations")]);
  const waiting = all.filter((r) => r.status === "pending" && r.date >= today).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  return (
    <Page title="Rezerwacje" subtitle={settings.reservations.enabled ? "Goście rezerwują online i sami wybierają stolik. Tu widzisz wszystko, co wpada." : "Rezerwacje online są wyłączone — goście widzą prośbę o telefon."}>
      <AutoRefresh every={15000} />
      <ReservationsBoard
        board={board}
        today={today}
        tomorrow={addDays(today, 1)}
        waiting={waiting.filter((r) => r.date !== date).map((r) => ({ id: r.id, date: r.date, time: r.time, name: r.name, guests: r.guests }))}
      />
      <RulesForm rules={settings.reservations} />
    </Page>
  );
}
