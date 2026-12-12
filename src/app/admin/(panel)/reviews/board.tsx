"use client";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Dots, Segmented } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { PhotoThumb } from "@/components/ui/photo-lightbox";
import { Sheet } from "@/components/ui/sheet";
import { Stars } from "@/components/ui/stars";
import { useToast } from "@/components/ui/toast";
import type { Review, ReviewStatus } from "@/lib/types";
import { clock, local, longDate, prettyPhone, telHref } from "@/lib/util";
import { Badge, Callout, Empty } from "../ui";
import { ActionButton } from "../ui-client";
import { hideReview, publishReview, removePhoto, removeReview, saveReply, suggestReply } from "./actions";

const SOURCE: Record<Review["source"], string> = { site: "ze strony", order: "po zamówieniu", tip: "po napiwku", qr: "z kodu QR" };
const REPLY_MAX = 1500;

const when = (iso: string) => `${longDate(local(iso).date, "pl", { day: "numeric", month: "short", year: "numeric" })}, ${clock(iso)}`;

/** A phone number becomes a tap-to-call link, an e-mail a mailto link, anything else stays text. */
function Contact({ value }: { value: string }) {
  const isMail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  const isPhone = !isMail && value.replace(/\D/g, "").length >= 7;
  const cls = "inline-flex min-h-11 max-w-full items-center gap-2 rounded-full bg-fg/8 px-4 font-semibold";
  if (isMail)
    return (
      <a href={`mailto:${value}`} className={cls}>
        <Icon name="mail" size={18} className="shrink-0" />
        <span className="truncate">{value}</span>
      </a>
    );
  if (isPhone)
    return (
      <a href={telHref(value)} className={cls}>
        <Icon name="phone" size={18} className="shrink-0" />
        <span className="truncate">{prettyPhone(value)}</span>
      </a>
    );
  return (
    <span className={cls}>
      <Icon name="chat" size={18} className="shrink-0" />
      <span className="truncate">{value}</span>
    </span>
  );
}

/**
 * The moderation list: three tabs, one card per review, every action one tap away.
 * "Do decyzji" shows the lowest ratings first — those are the guests worth calling back.
 */
export function ReviewsBoard({ reviews }: { reviews: Review[] }) {
  const toast = useToast();
  const router = useRouter();
  const counts = useMemo(() => ({ pending: reviews.filter((r) => r.status === "pending").length, published: reviews.filter((r) => r.status === "published").length, hidden: reviews.filter((r) => r.status === "hidden").length }), [reviews]);
  const [tab, setTab] = useState<ReviewStatus>(counts.pending ? "pending" : "published");
  const [replyTo, setReplyTo] = useState<Review | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<"" | "ai" | "save" | "clear">("");
  const [aiError, setAiError] = useState("");

  const list = useMemo(() => {
    const rows = reviews.filter((r) => r.status === tab);
    if (tab === "pending") return rows.sort((a, b) => a.rating - b.rating || b.createdAt.localeCompare(a.createdAt));
    return rows.sort((a, b) => (b.publishedAt ?? b.createdAt).localeCompare(a.publishedAt ?? a.createdAt));
  }, [reviews, tab]);

  const openReply = (r: Review) => {
    setReplyTo(r);
    setDraft(r.reply?.text ?? "");
    setAiError("");
  };

  async function propose() {
    if (!replyTo || busy) return;
    setBusy("ai");
    setAiError("");
    try {
      const res = await suggestReply(replyTo.id);
      if (res.text) setDraft(res.text);
      else setAiError(res.error ?? "AI teraz nie odpowiada.");
    } catch {
      setAiError("AI teraz nie odpowiada. Napisz odpowiedź samodzielnie albo spróbuj za chwilę.");
    } finally {
      setBusy("");
    }
  }

  async function store(text: string) {
    if (!replyTo || busy) return;
    setBusy(text ? "save" : "clear");
    try {
      const res = await saveReply(replyTo.id, text);
      if (res.error) toast(res.error, { tone: "bad" });
      else {
        toast(res.ok ?? "Zapisano");
        setReplyTo(null);
        router.refresh();
      }
    } catch (e) {
      toast((e as Error).message || "Nie udało się", { tone: "bad" });
    } finally {
      setBusy("");
    }
  }

  return (
    <div>
      <Segmented
        value={tab}
        onChange={setTab}
        size="sm"
        className="w-full sm:w-auto"
        options={[
          { value: "pending", label: <>Do decyzji{counts.pending > 0 && <span className="tnum grid h-5 min-w-5 place-items-center rounded-full bg-tomato px-1.5 text-[11px] font-bold leading-none text-white">{counts.pending}</span>}</> },
          { value: "published", label: <>Opublikowane <span className="tnum opacity-70">{counts.published}</span></> },
          { value: "hidden", label: <>Ukryte <span className="tnum opacity-70">{counts.hidden}</span></> },
        ]}
      />

      <div className="mt-4 flex flex-col gap-3">
        {list.length === 0 && (
          <Empty
            icon={tab === "pending" ? "check" : tab === "published" ? "star" : "eyeOff"}
            title={tab === "pending" ? "Nic nie czeka" : tab === "published" ? "Jeszcze żadnej opinii na stronie" : "Nic nie jest ukryte"}
            text={tab === "pending" ? "Każda nowa niska ocena pojawi się tutaj i na Telegramie." : tab === "published" ? "Opinie pojawią się tu, gdy goście zaczną oceniać." : "Tu lądują opinie, których nie chcesz pokazywać na stronie."}
          />
        )}
        <AnimatePresence initial={false} mode="popLayout">
          {list.map((r) => (
            <motion.article
              key={r.id}
              layout
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 380, damping: 34 }}
              className="rounded-[1.75rem] bg-card p-4 shadow-[0_1px_0_var(--line),0_18px_40px_-30px_rgb(26_19_23/0.35)] sm:p-6"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="flex items-center gap-2">
                  <span className="display tnum text-3xl leading-none">{r.rating}</span>
                  <Stars value={r.rating} size={18} className={r.rating <= 3 ? "text-tomato" : "text-saffron"} />
                </span>
                <span className="min-w-0 flex-1 truncate font-semibold">{r.name || "Gość"}</span>
                {r.demo && <Badge tone="warn">przykład</Badge>}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm text-muted">
                <Badge>{SOURCE[r.source]}</Badge>
                <Badge>{r.locale.toUpperCase()}</Badge>
                <span className="ml-0.5">{when(r.createdAt)}</span>
              </div>

              <p className={`mt-3 whitespace-pre-line break-words ${r.text ? "" : "italic text-muted"}`}>{r.text || "Bez komentarza — same gwiazdki."}</p>

              {r.photo && (
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <PhotoThumb src={r.photo} label={`Zdjęcie od gościa: ${r.name || "Gość"}`} openLabel="Powiększ zdjęcie" closeLabel="Zamknij" className="h-28" />
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="text-sm text-muted">{r.status === "published" ? "Zdjęcie od gościa — widać je na stronie przy tej opinii." : "Zdjęcie od gościa — na stronie pojawi się dopiero razem z opinią."}</p>
                    <ActionButton action={() => removePhoto(r.id)} confirm="Na pewno usunąć zdjęcie?" className="btn btn-ghost btn-sm mt-2">
                      <Icon name="trash" size={16} /> Usuń zdjęcie
                    </ActionButton>
                  </div>
                </div>
              )}

              {r.contact && (
                <div className="mt-3">
                  <Contact value={r.contact} />
                </div>
              )}

              {r.reply && (
                <div className="mt-3 rounded-2xl bg-fg/6 p-3.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted">Odpowiedź restauracji · {when(r.reply.at)}</p>
                  <p className="mt-1.5 whitespace-pre-line break-words">{r.reply.text}</p>
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                {r.status !== "published" && (
                  <ActionButton action={() => publishReview(r.id)} className="btn btn-sm">
                    <Icon name="check" size={16} /> Opublikuj
                  </ActionButton>
                )}
                {r.status !== "hidden" && (
                  <ActionButton action={() => hideReview(r.id)} className="btn btn-soft btn-sm">
                    <Icon name="eyeOff" size={16} /> {r.status === "pending" ? "Ukryj" : "Zdejmij ze strony"}
                  </ActionButton>
                )}
                <button type="button" className="btn btn-soft btn-sm" onClick={() => openReply(r)}>
                  <Icon name="chat" size={16} /> {r.reply ? "Zmień odpowiedź" : "Odpowiedz"}
                </button>
                <ActionButton action={() => removeReview(r.id)} confirm="Na pewno usunąć?" className="btn btn-ghost btn-sm">
                  <Icon name="trash" size={16} /> Usuń
                </ActionButton>
              </div>
            </motion.article>
          ))}
        </AnimatePresence>
      </div>

      <Sheet
        open={Boolean(replyTo)}
        onClose={() => !busy && setReplyTo(null)}
        title="Odpowiedź restauracji"
        footer={
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn flex-1" disabled={Boolean(busy) || !draft.trim()} onClick={() => store(draft)}>
              {busy === "save" ? <Dots /> : "Zapisz odpowiedź"}
            </button>
            {replyTo?.reply && (
              <button type="button" className="btn btn-ghost" disabled={Boolean(busy)} onClick={() => store("")}>
                {busy === "clear" ? <Dots /> : "Usuń odpowiedź"}
              </button>
            )}
          </div>
        }
      >
        {replyTo && (
          <div className="flex flex-col gap-4 pt-1">
            <div className="rounded-2xl bg-fg/6 p-3.5">
              <div className="flex items-center gap-2">
                <Stars value={replyTo.rating} size={16} className={replyTo.rating <= 3 ? "text-tomato" : "text-saffron"} />
                <span className="truncate text-sm font-semibold">{replyTo.name || "Gość"}</span>
              </div>
              <p className={`mt-1.5 max-h-40 overflow-y-auto whitespace-pre-line break-words ${replyTo.text ? "" : "italic text-muted"}`}>{replyTo.text || "Bez komentarza — same gwiazdki."}</p>
            </div>

            <label className="field">
              <span className="flex items-baseline justify-between gap-3">
                Twoja odpowiedź
                <span className="tnum font-normal">
                  {draft.length} / {REPLY_MAX}
                </span>
              </span>
              <textarea className="input" rows={6} maxLength={REPLY_MAX} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Dziękujemy za opinię…" />
            </label>

            <button type="button" className="btn btn-soft self-start" disabled={Boolean(busy)} onClick={propose}>
              {busy === "ai" ? (
                <>
                  <Dots /> AI pisze…
                </>
              ) : (
                <>
                  <Icon name="sparkle" size={18} /> Zaproponuj odpowiedź
                </>
              )}
            </button>
            {aiError && <Callout icon="alert">{aiError}</Callout>}

            <p className="text-sm text-muted">
              {replyTo.status === "published"
                ? "Odpowiedź pojawi się na stronie pod tą opinią, z podpisem „Odpowiedź restauracji”."
                : "Ta opinia nie jest teraz na stronie, więc odpowiedź zobaczą goście dopiero po jej opublikowaniu. Jeśli gość zostawił kontakt, najlepiej odezwać się bezpośrednio."}
            </p>
          </div>
        )}
      </Sheet>
    </div>
  );
}
