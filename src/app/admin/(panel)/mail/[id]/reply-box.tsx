"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Dots } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { leaveUnanswered, proposeAgain, sendAnswer, type MailResult } from "../actions";

/**
 * The answer to one incoming mail: the AI draft in an editable box, then
 * Wyślij / Zaproponuj ponownie / Bez odpowiedzi.
 */
export function ReplyBox({ id, to, draft, ignored, outgoingReady }: { id: string; to: string; draft: string; ignored: boolean; outgoingReady: boolean }) {
  const [text, setText] = useState(draft);
  const [hint, setHint] = useState("");
  const [busy, setBusy] = useState<"send" | "again" | "skip" | null>(null);
  const [, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const box = useRef<HTMLTextAreaElement>(null);

  // grow with the text, so the whole answer is readable without scrolling inside the box
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(Math.max(el.scrollHeight + 2, 200), 720)}px`;
  }, [text]);

  const run = (kind: "send" | "again" | "skip", job: () => Promise<MailResult>, after?: (r: MailResult) => void) => {
    setBusy(kind);
    start(async () => {
      try {
        const r = await job();
        if (r.error) toast(r.error, { tone: "bad" });
        else {
          if (r.ok) toast(r.ok, r.warn ? { tone: "info", icon: "alert" } : undefined);
          after?.(r);
        }
        router.refresh();
      } catch (e) {
        toast((e as Error).message || "Nie udało się", { tone: "bad" });
      } finally {
        setBusy(null);
      }
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <label className="field">
        <span>Odpowiedź do {to}</span>
        <textarea ref={box} className="input" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder="Napisz odpowiedź albo poproś AI o propozycję poniżej." />
        <small className="text-xs text-muted">{outgoingReady ? "Wyjdzie w szablonie Zamkowej, z Twoim adresem do odpowiedzi." : "Poczta wychodząca nie jest podłączona: „Wyślij” tylko zapisze odpowiedź w „Wysłane”."}</small>
      </label>

      <button type="button" className="btn btn-lg btn-block" disabled={busy !== null || !text.trim()} onClick={() => run("send", () => sendAnswer(id, text))}>
        {busy === "send" ? (
          <Dots />
        ) : (
          <>
            <Icon name="mail" size={20} /> Wyślij
          </>
        )}
      </button>

      <div className="rounded-2xl bg-fg/5 p-3.5">
        <label className="field">
          <span>Wskazówka dla AI (niekoniecznie)</span>
          <input className="input" value={hint} onChange={(e) => setHint(e.target.value)} placeholder="np. sala jest wolna, zadatek 200 zł" autoComplete="off" enterKeyHint="go" />
        </label>
        <button
          type="button"
          className="btn btn-soft btn-block mt-3"
          disabled={busy !== null}
          onClick={() =>
            run(
              "again",
              () => proposeAgain(id, hint),
              (r) => {
                if (r.draft !== undefined) setText(r.draft);
                setHint("");
              },
            )
          }
        >
          {busy === "again" ? (
            <Dots />
          ) : (
            <>
              <Icon name="sparkle" size={18} /> Zaproponuj ponownie
            </>
          )}
        </button>
      </div>

      {!ignored && (
        <button type="button" className="btn btn-ghost btn-block" disabled={busy !== null} onClick={() => run("skip", () => leaveUnanswered(id), () => router.push("/admin/mail"))}>
          {busy === "skip" ? <Dots /> : "Bez odpowiedzi"}
        </button>
      )}
    </div>
  );
}
