import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { abs } from "@/lib/site";
import { cardRecipients, recipientPercents } from "@/lib/tips";
import { Callout, Card, Page, SectionTitle } from "../../../ui";
import { CARD_CSS, CardFace } from "../../card-face";
import { LocalLinkNote } from "../../nfc";
import { qrPath } from "../../qr";
import { isLocalLink, splitWords } from "../../view";
import { Fit } from "./fit";
import { PrintTools } from "./tools";

export const metadata: Metadata = { title: "Wizytówka do druku" };

const A4 = { width: 210, height: 296 };
const CARD = { width: 85, height: 55 };

export default async function PrintCardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [card, staff] = await Promise.all([db.get("tipCards", id), db.list("staff")]);
  if (!card) notFound();

  const url = abs(`/t/${card.code}`);
  const qr = qrPath(url);
  const who = cardRecipients(card, staff);
  const solo = card.mode === "person" ? who[0]?.staff : undefined;
  const name = solo ? solo.name : "Zespół Zamkowej";
  const eyebrow = solo ? (solo.role.pl ?? "Napiwek") : "Napiwek dla zespołu";
  const words = splitWords(card.mode, recipientPercents(card, staff).map((r) => ({ name: r.staff.name, percent: r.percent })));
  const face = <CardFace design={card.design} name={name} eyebrow={eyebrow} qr={qr} />;

  return (
    <Page title="Do druku" subtitle={card.label} back={{ href: "/admin/tips?tab=cards", label: "Napiwki" }}>
      <style dangerouslySetInnerHTML={{ __html: CARD_CSS }} />

      {(!card.active || who.length === 0) && (
        <Callout icon="alert">
          {!card.active ? "Ta wizytówka jest wyłączona" : "Nikt aktywny nie jest przypisany do tej wizytówki"} — po zeskanowaniu gość zobaczy, że jest nieaktywna. Włącz ją, zanim rozłożysz wydruki.
        </Callout>
      )}

      {isLocalLink(url) && <LocalLinkNote />}

      <PrintTools label={card.label} url={url} />

      <Card>
        <SectionTitle>Awers · 85 × 55 mm</SectionTitle>
        <div className="mx-auto w-full max-w-[32rem]">
          <Fit width={CARD.width} height={CARD.height} max={1.6} className="tc-solo">
            {face}
          </Fit>
        </div>
        <dl className="mt-4 flex flex-col gap-2 text-sm">
          <div className="flex gap-3">
            <dt className="w-24 shrink-0 text-muted">Kod QR</dt>
            <dd className="min-w-0 break-all font-semibold">{url}</dd>
          </div>
          <div className="flex gap-3">
            <dt className="w-24 shrink-0 text-muted">Napiwek dla</dt>
            <dd className="min-w-0 font-semibold">{words || "—"}</dd>
          </div>
        </dl>
      </Card>

      <Card>
        <SectionTitle>Arkusz A4 · 8 sztuk</SectionTitle>
        <div className="overflow-hidden rounded-2xl border border-line">
          <Fit width={A4.width} height={A4.height}>
            <div className="tc-sheet">
              {Array.from({ length: 8 }, (_, i) => (
                <CardFace key={i} design={card.design} name={name} eyebrow={eyebrow} qr={qr} />
              ))}
            </div>
          </Fit>
        </div>
        <ul className="mt-4 flex flex-col gap-2 text-sm text-muted">
          <li className="flex gap-2.5">
            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />W oknie drukowania ustaw skalę 100% („rozmiar rzeczywisty”), marginesy „brak” i włącz grafikę tła — wtedy karta ma dokładnie 85 × 55 mm.
          </li>
          <li className="flex gap-2.5">
            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
            Najlepiej wygląda na kartonie 250–300 g. Tnij wzdłuż cienkich znaczników w rogach; kolor wychodzi 2 mm poza linię cięcia, więc nie zostanie biała ramka.
          </li>
          <li className="flex gap-2.5">
            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
            Wolisz drukarnię? W oknie drukowania wybierz „Zapisz jako PDF” i wyślij jej ten plik.
          </li>
        </ul>
      </Card>
    </Page>
  );
}
