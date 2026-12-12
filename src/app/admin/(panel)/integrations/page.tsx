import QRCode from "qrcode";
import { Icon } from "@/components/ui/icon";
import { db } from "@/lib/db";
import { posStatusLine } from "@/lib/pos";
import { abs } from "@/lib/site";
import type { PosEvent } from "@/lib/types";
import { local } from "@/lib/util";
import { Badge, Card, Empty, Page, SectionTitle, type Tone } from "../ui";
import { ActionButton, AutoRefresh } from "../ui-client";
import { approveEvent, newScreenToken, refuseEvent } from "./actions";
import { PosDocs } from "./docs";
import { CopyButton, PosForm } from "./parts";

export const metadata = { title: "Integracje" };
export const dynamic = "force-dynamic";

const statusWord: Record<PosEvent["status"], string> = { applied: "zastosowane", pending: "czeka", rejected: "odrzucone", delivered: "dostarczone", failed: "błąd" };
const statusTone: Record<PosEvent["status"], Tone> = { applied: "ok", pending: "warn", rejected: "muted", delivered: "ok", failed: "bad" };
const lineTone = { ok: "text-ok", warn: "text-warn", bad: "text-bad", muted: "text-muted" } as const;
const stamp = (iso: string) => {
  const l = local(iso);
  return `${l.date.slice(8, 10)}.${l.date.slice(5, 7)} ${l.time}`;
};
const preview = (payload: unknown) => {
  const text = JSON.stringify(payload) ?? "";
  return text.length > 160 ? `${text.slice(0, 160)}…` : text;
};

/** The staff screen link, the till connection, events waiting for a ✅, the journal, the API reference. */
export default async function IntegrationsAdmin() {
  const [settings, all] = await Promise.all([db.settings(), db.list("posEvents")]);
  const { pos, screenToken } = settings.integrations;
  const events = [...all].sort((a, b) => b.at.localeCompare(a.at));
  const pending = events.filter((e) => e.status === "pending");
  const journal = events.slice(0, 100);
  const status = posStatusLine(pos, events);
  const screenUrl = abs(`/screen/${screenToken}`);
  const qr = await QRCode.toDataURL(screenUrl, { margin: 1, width: 480, errorCorrectionLevel: "M" });

  return (
    <Page title="Integracje" subtitle="Ekran dla obsługi działa od ręki. Kasę podłączysz, kiedy serwisant dostanie klucz i dokumentację z tej strony.">
      <AutoRefresh every={20000} />

      {/* staff screen */}
      <Card theme="ink">
        <div className="grid gap-5 sm:grid-cols-[1fr_auto] sm:items-center">
          <div className="min-w-0">
            <p className="eyebrow text-muted">Ekran dla obsługi</p>
            <h2 className="display mt-1 text-3xl leading-tight">Sala i kuchnia na tablecie</h2>
            <p className="mt-2 text-fg/80">Otwórz ten link na tablecie przy barze albo w kuchni (lub zeskanuj kod telefonem). Bez logowania: sam link jest kluczem, więc nie wysyłaj go dalej niż do swojej ekipy.</p>
            <p className="mt-3 break-all rounded-2xl bg-fg/10 px-3.5 py-3 font-mono text-[0.92rem]">{screenUrl}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <CopyButton text={screenUrl} label="Kopiuj link" className="btn btn-sm" />
              <a href={screenUrl} target="_blank" rel="noreferrer" className="btn btn-sm btn-soft">
                <Icon name="external" size={16} /> Otwórz ekran
              </a>
              <ActionButton className="btn btn-sm btn-ghost" confirm="Stary link przestanie działać. Na pewno?" action={newScreenToken}>
                <Icon name="refresh" size={16} /> Nowy link
              </ActionButton>
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="Kod QR z linkiem do ekranu obsługi" width={200} height={200} className="mx-auto size-44 rounded-3xl bg-paper p-2 sm:size-48" />
        </div>
      </Card>

      {/* the till */}
      <Card>
        <SectionTitle>Kasa / POS</SectionTitle>
        <p className={`mb-4 flex items-start gap-2.5 rounded-2xl bg-fg/[0.05] p-3.5 font-semibold ${lineTone[status.tone]}`} role="status">
          <span className={`dot mt-1.5 shrink-0 ${status.tone === "ok" ? "dot-live" : ""}`} />
          <span className="text-fg">{status.text}</span>
        </p>
        <PosForm pos={pos} />
      </Card>

      {/* waiting for a decision */}
      <Card theme={pending.length ? "saffron" : undefined}>
        <SectionTitle action={pending.length ? <Badge tone="warn">{pending.length}</Badge> : undefined}>Do potwierdzenia</SectionTitle>
        {pending.length === 0 ? (
          <p className="text-muted">Nic nie czeka. Zmiany menu z kasy (i Twoje zmiany dla kasy) pojawią się tutaj z przyciskami ✅ i ❌ — te same pytania dostajesz na Telegramie.</p>
        ) : (
          <ul className="space-y-2.5">
            {pending.map((e) => (
              <li key={e.id} className="rounded-3xl bg-card/70 p-3.5">
                <p className="text-sm font-semibold">
                  {e.direction === "in" ? "Kasa prosi o zmianę u nas" : "Wysłać do kasy?"} · <span className="tnum">{stamp(e.at)}</span>
                </p>
                <p className="mt-1 text-lg font-semibold leading-snug [overflow-wrap:anywhere]">{e.summary || e.type}</p>
                {e.note && <p className="mt-1 text-sm">{e.note}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <ActionButton className="btn btn-sm min-w-32" action={approveEvent.bind(null, e.id)}>
                    <Icon name="check" size={18} /> {e.direction === "in" ? "Zastosuj" : "Wyślij"}
                  </ActionButton>
                  <ActionButton className="btn btn-sm btn-ghost" action={refuseEvent.bind(null, e.id)}>
                    <Icon name="x" size={18} /> {e.direction === "in" ? "Odrzuć" : "Nie wysyłaj"}
                  </ActionButton>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* journal */}
      <Card>
        <SectionTitle action={<span className="text-sm text-muted">ostatnie {journal.length}</span>}>Dziennik</SectionTitle>
        {journal.length === 0 ? (
          <Empty icon="plug" title="Jeszcze cisza" text="Tu zobaczysz każde wywołanie kasy i każdą naszą wysyłkę — z godziną i wynikiem." />
        ) : (
          <ul className="divide-y divide-line">
            {journal.map((e) => (
              <li key={e.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 py-2.5">
                <span className="tnum w-24 shrink-0 text-sm text-muted">{stamp(e.at)}</span>
                <span className="min-w-0 flex-1 basis-56">
                  <span className="font-semibold">
                    {e.direction === "in" ? "Kasa → my" : "My → kasa"} · <code className="font-normal">{e.type}</code>
                  </span>
                  <span className="block text-sm text-muted [overflow-wrap:anywhere]">{e.summary || preview(e.payload)}</span>
                  {e.note && <span className="block text-sm [overflow-wrap:anywhere]">{e.note}</span>}
                </span>
                <Badge tone={statusTone[e.status]}>{statusWord[e.status]}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <PosDocs base={abs("/api/pos")} />
    </Page>
  );
}
