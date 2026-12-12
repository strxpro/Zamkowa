import Link from "next/link";
import { mailCategoryLabel, senderName } from "@/lib/bot/mailbox";
import { db } from "@/lib/db";
import { mailReady } from "@/lib/mail";
import type { Mail } from "@/lib/types";
import { Badge, Callout, Card, Empty, Page } from "../ui";
import { AutoRefresh } from "../ui-client";
import { categoryTone, initials, isWaiting, statusBadge, templateLabel, when } from "./format";
import { MailTabs, type MailTab } from "./tabs";
import { TestForm } from "./test-form";

export const metadata = { title: "Poczta" };

const byNewest = (a: Mail, b: Mail) => b.at.localeCompare(a.at);

function Incoming({ m }: { m: Mail }) {
  const waiting = isWaiting(m);
  const status = statusBadge(m);
  return (
    <Link href={`/admin/mail/${m.id}`} className="-mx-2 flex gap-3 rounded-2xl border-b border-line px-2 py-3.5 transition last:border-0 hover:bg-fg/4 active:bg-fg/6">
      <span className={`grid size-11 shrink-0 place-items-center rounded-full text-sm font-bold ${waiting ? "bg-accent text-on-accent" : "bg-fg/8 text-muted"}`}>{initials(senderName(m.from))}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className={`truncate ${waiting ? "font-bold" : "font-semibold"}`}>{senderName(m.from)}</span>
          <time className="tnum shrink-0 text-xs text-muted">{when(m.at)}</time>
        </span>
        <span className="block truncate text-sm">{m.subject || "(bez tematu)"}</span>
        <span className="mt-1 line-clamp-2 block text-sm text-muted">{m.summary ?? m.text}</span>
        <span className="mt-2 flex flex-wrap gap-1.5">
          <Badge tone={status.tone}>{status.label}</Badge>
          {m.category && <Badge tone={categoryTone[m.category]}>{mailCategoryLabel[m.category]}</Badge>}
          {m.demo && <Badge>przykład</Badge>}
        </span>
      </span>
    </Link>
  );
}

function Outgoing({ m }: { m: Mail }) {
  const status = statusBadge(m);
  return (
    <Link href={`/admin/mail/${m.id}`} className="-mx-2 flex gap-3 rounded-2xl border-b border-line px-2 py-3.5 transition last:border-0 hover:bg-fg/4 active:bg-fg/6">
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className="truncate font-semibold">{m.to}</span>
          <time className="tnum shrink-0 text-xs text-muted">{when(m.at)}</time>
        </span>
        <span className="block truncate text-sm text-muted">{m.subject}</span>
        <span className="mt-2 flex flex-wrap gap-1.5">
          <Badge tone={status.tone}>{status.label}</Badge>
          <Badge>{templateLabel(m.template)}</Badge>
        </span>
      </span>
    </Link>
  );
}

export default async function MailAdmin({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab: given } = await searchParams;
  const tab: MailTab = given === "out" || given === "test" ? given : "in";
  const mails = await db.list("mails");
  const incoming = mails.filter((m) => m.direction === "in");
  const waiting = incoming.filter(isWaiting).sort(byNewest);
  const handled = incoming.filter((m) => !isWaiting(m)).sort(byNewest);
  const outgoing = mails.filter((m) => m.direction === "out").sort(byNewest);
  const stuck = outgoing.filter((m) => m.status === "logged").length;
  const ready = mailReady();
  const auto = process.env.MAIL_AUTOREPLY === "1";

  return (
    <Page title="Poczta" subtitle="AI czyta każdą wiadomość, streszcza ją i proponuje odpowiedź. Ty decydujesz, co wychodzi.">
      <AutoRefresh every={20000} />
      <MailTabs tab={tab} waiting={waiting.length} sent={outgoing.length} />

      {tab === "in" && (
        <>
          {auto && (
            <Callout tone="info" icon="sparkle">
              Autoodpowiedzi są włączone: na proste pytania (godziny, adres, menu) odpisuję sam i daję Ci znać na Telegramie. Reklamacje, oferty i podania o pracę zawsze czekają na Ciebie.
            </Callout>
          )}
          {incoming.length === 0 ? (
            <Empty icon="mail" title="Skrzynka jest pusta" text="Gdy przekierujesz pocztę restauracji na tę stronę, wiadomości pojawią się tutaj razem ze streszczeniem. Zakładka „Test” pokaże, jak to wygląda." />
          ) : (
            <>
              <Card>
                <h2 className="display mb-1 text-2xl">Czekają na Ciebie{waiting.length ? ` · ${waiting.length}` : ""}</h2>
                {waiting.length ? waiting.map((m) => <Incoming key={m.id} m={m} />) : <p className="py-3 text-muted">Wszystko załatwione. Nowe wiadomości pojawią się tutaj.</p>}
              </Card>
              {handled.length > 0 && (
                <Card>
                  <h2 className="display mb-1 text-2xl">Załatwione</h2>
                  {handled.slice(0, 60).map((m) => (
                    <Incoming key={m.id} m={m} />
                  ))}
                </Card>
              )}
            </>
          )}
        </>
      )}

      {tab === "out" && (
        <>
          {!ready && (
            <Callout>
              <b>Poczta wychodząca nie jest podłączona.</b> Wiadomości z plakietką „Tylko zapisane” nie dotarły do adresatów{stuck ? ` (${stuck})` : ""}. Podłączysz ją w{" "}
              <Link href="/admin/connect" className="font-semibold underline">
                Połączeniach
              </Link>
              .
            </Callout>
          )}
          {outgoing.length === 0 ? (
            <Empty icon="mail" title="Jeszcze nic nie wyszło" text="Tu zobaczysz każdy e-mail wysłany przez stronę: potwierdzenia zamówień i rezerwacji, przypomnienia, odpowiedzi." />
          ) : (
            <Card>
              <h2 className="display mb-1 text-2xl">Wszystko, co wysłała strona</h2>
              {outgoing.slice(0, 100).map((m) => (
                <Outgoing key={m.id} m={m} />
              ))}
            </Card>
          )}
        </>
      )}

      {tab === "test" && (
        <Card>
          <h2 className="display text-2xl">Wypróbuj na przykładzie</h2>
          <p className="mb-4 mt-1 text-muted">Wpuść przykładową wiadomość, a przejdzie tę samą drogę co prawdziwa: streszczenie, propozycja odpowiedzi, powiadomienie na Telegramie. Na testy nigdy nie odpisuję sam.</p>
          <TestForm />
        </Card>
      )}
    </Page>
  );
}
