import Link from "next/link";
import { byLabel } from "@/components/floor/logic";
import { Icon } from "@/components/ui/icon";
import { staffBoard } from "@/lib/availability";
import { db } from "@/lib/db";
import { holdsTable } from "@/lib/reservations";
import { local } from "@/lib/util";
import { Page } from "../ui";
import { AutoRefresh } from "../ui-client";
import { Editor } from "./editor";
import { LiveFloor } from "./live";

export const metadata = { title: "Sala" };
export const dynamic = "force-dynamic";

/** "Na żywo": what is happening at each table right now. "Układ": the floor-plan editor. */
export default async function FloorAdmin({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const q = await searchParams;
  const editing = (Array.isArray(q.tab) ? q.tab[0] : q.tab) === "uklad";
  const tabs = [
    { href: "/admin/floor", label: "Na żywo", icon: "eye" as const, on: !editing },
    { href: "/admin/floor?tab=uklad", label: "Układ sali", icon: "edit" as const, on: editing },
  ];
  return (
    <Page
      title="Sala"
      subtitle={editing ? "Przesuwaj stoliki palcem. Goście zobaczą ten plan przy rezerwacji." : "Dotknij stolika, żeby oznaczyć go jako zajęty, wolny albo zablokowany. To samo widzi ekran obsługi."}
      actions={
        <nav className="flex gap-1 rounded-full bg-fg/8 p-1" aria-label="Widok">
          {tabs.map((t) => (
            <Link key={t.href} href={t.href} aria-current={t.on ? "page" : undefined} className={`inline-flex h-11 items-center gap-2 rounded-full px-4 font-semibold ${t.on ? "bg-accent text-on-accent" : "text-fg/80"}`}>
              <Icon name={t.icon} size={18} /> {t.label}
            </Link>
          ))}
        </nav>
      }
    >
      {editing ? <EditorTab /> : <LiveTab />}
    </Page>
  );
}

async function LiveTab() {
  const board = await staffBoard();
  return (
    <>
      <AutoRefresh every={8000} />
      <LiveFloor board={board} />
    </>
  );
}

async function EditorTab() {
  const [tables, settings, reservations] = await Promise.all([db.list("tables"), db.settings(), db.list("reservations")]);
  // tables with guests still to come cannot be removed (savePlan refuses too): the editor says so at once
  const today = local().date;
  const held = [...new Set(reservations.filter((r) => holdsTable(r) && r.date >= today).flatMap((r) => r.tableIds))];
  return (
    <Editor
      floor={settings.floor}
      held={held}
      tables={[...tables].sort(byLabel).map((t) => ({ id: t.id, label: t.label, seats: t.seats, minSeats: t.minSeats, zoneId: t.zoneId, shape: t.shape, x: t.x, y: t.y, w: t.w, h: t.h, rotation: t.rotation, active: t.active }))}
    />
  );
}
