import Link from "next/link";
import { notFound } from "next/navigation";
import { addressOf, mailCategoryLabel, senderName } from "@/lib/bot/mailbox";
import { htmlToText } from "@/lib/bot/mime";
import { db } from "@/lib/db";
import { mailReady } from "@/lib/mail";
import type { Mail } from "@/lib/types";
import { Badge, Callout, Card, Page } from "../../ui";
import { categoryTone, statusBadge, templateLabel, when, whenFull } from "../format";
import { ReplyBox } from "./reply-box";

export const metadata = { title: "Wiadomość" };

const bodyOf = (m: Mail) => m.text?.trim() || (m.html ? htmlToText(m.html) : "") || "(bez treści)";

function Letter({ text }: { text: string }) {
  return <div className="max-h-[70vh] overflow-y-auto whitespace-pre-wrap break-words rounded-2xl bg-fg/5 p-4 leading-relaxed">{text}</div>;
}

export default async function MailThread({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const mail = await db.get("mails", decodeURIComponent(id));
  if (!mail) notFound();
  const all = await db.list("mails");
  const status = statusBadge(mail);
  const back = { href: mail.direction === "out" ? "/admin/mail?tab=out" : "/admin/mail", label: "Poczta" };

  /* ── a message the site sent ── */
  if (mail.direction === "out") {
    const original = mail.replyToId ? all.find((m) => m.id === mail.replyToId) : undefined;
    return (
      <Page title={templateLabel(mail.template)} subtitle={`do ${mail.to} · ${whenFull(mail.at)}`} back={back}>
        {mail.status === "logged" && (
          <Callout>
            <b>Ta wiadomość nie wyszła.</b> Została tylko zapisana, bo poczta wychodząca nie jest podłączona — zrobisz to w{" "}
            <Link href="/admin/connect" className="font-semibold underline">
              Połączeniach
            </Link>
            .
          </Callout>
        )}
        {mail.status === "failed" && (
          <Callout>
            <b>Wysyłka się nie udała.</b> Adresat nie dostał tej wiadomości — sprawdź pocztę wychodzącą w{" "}
            <Link href="/admin/connect" className="font-semibold underline">
              Połączeniach
            </Link>
            .
          </Callout>
        )}
        <Card>
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            <Badge tone={status.tone}>{status.label}</Badge>
            {mail.locale && <Badge>{mail.locale.toUpperCase()}</Badge>}
          </div>
          <h2 className="display mb-3 text-2xl">{mail.subject}</h2>
          <Letter text={bodyOf(mail)} />
          {original && (
            <Link href={`/admin/mail/${original.id}`} className="btn btn-soft btn-block mt-4">
              Zobacz wiadomość, na którą to odpowiedź
            </Link>
          )}
        </Card>
      </Page>
    );
  }

  /* ── a message somebody sent to the restaurant ── */
  const address = addressOf(mail.from);
  const replies = all.filter((m) => m.direction === "out" && m.replyToId === mail.id).sort((a, b) => a.at.localeCompare(b.at));
  const earlier = all
    .filter((m) => m.id !== mail.id && m.direction === "in" && address && addressOf(m.from) === address)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 6);
  const waitingAi = mail.status === "new";
  // answered, but the answer never left the server (no mail provider yet): offer to send it again
  const undelivered = mail.status === "replied" && replies.length > 0 && replies.every((r) => r.status !== "sent");

  return (
    <Page title={senderName(mail.from)} subtitle={`${address} · ${whenFull(mail.at)}`} back={back}>
      <Card>
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <Badge tone={status.tone}>{status.label}</Badge>
          {mail.category && <Badge tone={categoryTone[mail.category]}>{mailCategoryLabel[mail.category]}</Badge>}
          {mail.demo && <Badge>przykład</Badge>}
        </div>
        <h2 className="display text-2xl">{mail.subject || "(bez tematu)"}</h2>
        {mail.summary && (
          <p className="mt-3 rounded-2xl bg-saffron/20 px-4 py-3">
            <span className="eyebrow mb-1 block">W skrócie</span>
            {mail.summary}
          </p>
        )}
        {waitingAi && <p className="mt-3 text-muted">Czytam tę wiadomość — streszczenie pojawi się za chwilę.</p>}
        <h3 className="mb-2 mt-5 text-sm font-bold text-muted">Cała wiadomość</h3>
        <Letter text={bodyOf(mail)} />
      </Card>

      {replies.length > 0 && (
        <Card>
          <h2 className="display mb-3 text-2xl">{replies.length === 1 ? "Twoja odpowiedź" : "Twoje odpowiedzi"}</h2>
          <div className="flex flex-col gap-4">
            {replies.map((r) => {
              const s = statusBadge(r);
              return (
                <div key={r.id}>
                  <div className="mb-2 flex flex-wrap items-center gap-1.5">
                    <Badge tone={s.tone}>{s.label}</Badge>
                    {r.template === "auto_reply" && <Badge tone="info">Autoodpowiedź</Badge>}
                    <span className="tnum text-xs text-muted">{whenFull(r.at)}</span>
                  </div>
                  <Letter text={bodyOf(r)} />
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {(mail.status !== "replied" || undelivered) && (
        <Card>
          <h2 className="display mb-3 text-2xl">{undelivered ? "Wyślij jeszcze raz" : mail.draft ? "Propozycja odpowiedzi" : "Odpowiedz"}</h2>
          {undelivered && <p className="-mt-1 mb-4 text-muted">Odpowiedź została zapisana, ale nie dotarła do adresata. Gdy podłączysz pocztę wychodzącą, wyślij ją stąd ponownie.</p>}
          <ReplyBox key={mail.draft ?? ""} id={mail.id} to={address || mail.from} draft={mail.draft ?? ""} ignored={mail.status === "ignored" || undelivered} outgoingReady={mailReady()} />
        </Card>
      )}

      {earlier.length > 0 && (
        <Card>
          <h2 className="display mb-1 text-2xl">Wcześniej od tej osoby</h2>
          {earlier.map((m) => (
            <Link key={m.id} href={`/admin/mail/${m.id}`} className="-mx-2 flex items-baseline justify-between gap-3 rounded-xl border-b border-line px-2 py-3 last:border-0 hover:bg-fg/4">
              <span className="min-w-0 truncate">{m.subject || "(bez tematu)"}</span>
              <time className="tnum shrink-0 text-xs text-muted">{when(m.at)}</time>
            </Link>
          ))}
        </Card>
      )}
    </Page>
  );
}
