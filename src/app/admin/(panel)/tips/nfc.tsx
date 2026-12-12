"use client";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { CheckMark } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { isLocalLink } from "./view";

/** Copy text to the clipboard; falls back to a hidden textarea where the async API is not allowed. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

/** "Skopiuj link" with a toast. */
export function useCopyLink() {
  const toast = useToast();
  return async (url: string) => {
    if (await copyText(url)) toast("Link skopiowany", { icon: "copy" });
    else toast("Nie udało się skopiować — przytrzymaj link i skopiuj ręcznie.", { tone: "bad" });
  };
}

export function LocalLinkNote() {
  return (
    <p className="rounded-2xl bg-saffron/25 px-4 py-3 text-sm">
      Ten link prowadzi na <b>localhost</b>, czyli tylko na ten komputer. Zanim wydrukujesz wizytówki albo zapiszesz naklejki, ustaw prawdziwy adres strony w zmiennej <code>NEXT_PUBLIC_SITE_URL</code>.
    </p>
  );
}

/** The part of Web NFC this screen uses (Chrome on Android); not in TypeScript's DOM types. */
type NdefWriter = { write(message: { records: { recordType: "url"; data: string }[] }, options?: { signal?: AbortSignal }): Promise<void> };
const ndefWriter = (): (new () => NdefWriter) | undefined => (typeof window === "undefined" ? undefined : (window as unknown as { NDEFReader?: new () => NdefWriter }).NDEFReader);

type Phase = "idle" | "waiting" | "done" | "error";

/**
 * "Zapisz na NFC": writes the card's link to an NFC sticker straight from the browser where that
 * is possible (Chrome on Android), and says plainly what to do everywhere else.
 */
export function NfcSheet({ target, onClose }: { target: { label: string; url: string } | null; onClose: () => void }) {
  const copy = useCopyLink();
  const [supported, setSupported] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [problem, setProblem] = useState("");
  const abort = useRef<AbortController | null>(null);

  useEffect(() => setSupported(Boolean(ndefWriter())), []);
  useEffect(() => {
    // a fresh start for every card; an unfinished write is cancelled when the sheet closes
    setPhase("idle");
    setProblem("");
    return () => abort.current?.abort();
  }, [target]);

  async function write() {
    const Writer = ndefWriter();
    if (!Writer || !target) return;
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setPhase("waiting");
    setProblem("");
    try {
      await new Writer().write({ records: [{ recordType: "url", data: target.url }] }, { signal: ctrl.signal });
      setPhase("done");
    } catch (e) {
      if (ctrl.signal.aborted) return;
      const name = (e as Error).name;
      setProblem(
        name === "NotAllowedError"
          ? "Chrome nie dostał zgody na NFC. Zezwól na nie w okienku przeglądarki i spróbuj jeszcze raz."
          : name === "NotSupportedError" || name === "NotReadableError"
            ? "NFC w telefonie jest wyłączone albo ta naklejka nie daje się zapisać. Włącz NFC w ustawieniach i spróbuj z inną naklejką."
            : "Zapis się nie udał. Przytrzymaj naklejkę nieruchomo przy tylnej ściance telefonu i spróbuj ponownie.",
      );
      setPhase("error");
    }
  }

  const cancel = () => {
    abort.current?.abort();
    setPhase("idle");
  };

  return (
    <Sheet open={Boolean(target)} onClose={onClose} title="Zapisz na NFC" size="sm">
      {target && (
        <div className="flex flex-col gap-4 pt-1">
          <p className="text-muted">
            Naklejka NFC z tym linkiem działa jak kod QR: gość przykłada telefon i od razu widzi stronę napiwku „{target.label}”.
          </p>

          <button type="button" onClick={() => copy(target.url)} className="flex min-h-12 items-center gap-3 rounded-2xl bg-fg/6 px-4 text-left transition active:scale-[0.98]">
            <span className="min-w-0 flex-1 truncate font-semibold">{target.url.replace(/^https?:\/\//, "")}</span>
            <Icon name="copy" size={18} className="shrink-0 text-muted" />
          </button>

          {isLocalLink(target.url) && <LocalLinkNote />}

          {supported ? (
            <>
              {phase === "waiting" && (
                <div className="grid place-items-center gap-3 rounded-3xl bg-fg/6 px-5 py-8 text-center">
                  <motion.span className="grid size-20 place-items-center rounded-full bg-accent text-on-accent" animate={{ scale: [1, 1.08, 1] }} transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}>
                    <Icon name="nfc" size={36} />
                  </motion.span>
                  <p className="display text-2xl">Przyłóż naklejkę</p>
                  <p className="text-muted">Do tylnej ścianki telefonu, na 1–2 sekundy.</p>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={cancel}>
                    Anuluj
                  </button>
                </div>
              )}
              {phase === "done" && (
                <div className="grid place-items-center gap-3 rounded-3xl bg-fg/6 px-5 py-8 text-center">
                  <CheckMark size={72} />
                  <p className="display text-2xl">Zapisane</p>
                  <p className="text-muted">Sprawdź: przyłóż do naklejki inny telefon — powinna otworzyć się strona napiwku.</p>
                </div>
              )}
              {phase === "error" && <p className="rounded-2xl bg-bad/12 px-4 py-3 text-sm font-semibold text-bad">{problem}</p>}
              {phase !== "waiting" && (
                <button type="button" className="btn btn-lg btn-block" onClick={write}>
                  <Icon name="nfc" size={20} /> {phase === "done" ? "Zapisz kolejną naklejkę" : "Zapisz na naklejkę NFC"}
                </button>
              )}
              <p className="text-sm text-muted">Wystarczą zwykłe naklejki NTAG213. Poprzednia zawartość naklejki zostanie zastąpiona.</p>
            </>
          ) : (
            <>
              <div className="rounded-3xl bg-fg/6 p-4">
                <p className="font-semibold">Ta przeglądarka nie zapisuje NFC ze strony. Masz dwie proste drogi:</p>
                <ol className="mt-3 flex flex-col gap-3">
                  <li className="flex gap-3">
                    <span className="tnum grid size-7 shrink-0 place-items-center rounded-full bg-accent text-sm font-bold text-on-accent">1</span>
                    <span>
                      <b>Telefon z Androidem:</b> otwórz ten panel w Chrome i dotknij tutaj „Zapisz na naklejkę NFC” — przyłożysz naklejkę i gotowe.
                    </span>
                  </li>
                  <li className="flex gap-3">
                    <span className="tnum grid size-7 shrink-0 place-items-center rounded-full bg-accent text-sm font-bold text-on-accent">2</span>
                    <span>
                      <b>iPhone:</b> zainstaluj darmową aplikację „NFC Tools”, wybierz Write (Pisz) → Add a record (Dodaj rekord) → URL, wklej skopiowany link, dotknij Write i przyłóż naklejkę.
                    </span>
                  </li>
                </ol>
              </div>
              <button type="button" className="btn btn-lg btn-block" onClick={() => copy(target.url)}>
                <Icon name="copy" size={20} /> Skopiuj link
              </button>
              <p className="text-sm text-muted">Wystarczą zwykłe naklejki NTAG213.</p>
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}
