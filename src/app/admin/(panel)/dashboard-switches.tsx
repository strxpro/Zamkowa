"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Dots, Segmented } from "@/components/ui/controls";
import { Icon, type IconName } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { saveNotice, setKitchenDelay, setNoticeActive, setOrdersOnline, setReservationsOnline, type Result } from "./actions";
import type { DashboardData } from "./dashboard-types";
import { Card, SectionTitle } from "./ui";
import { Toggle } from "./ui-client";

const DELAYS = [0, 15, 30, 45];

function Line({ icon, title, text, children, stack }: { icon: IconName; title: string; text?: ReactNode; children: ReactNode; stack?: boolean }) {
  return (
    <div className={`flex gap-3 border-b border-line py-3.5 last:border-0 last:pb-0 ${stack ? "flex-col" : "items-center"}`}>
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-fg/6">
          <Icon name={icon} size={20} />
        </span>
        <div className="min-w-0">
          <p className="font-semibold leading-tight">{title}</p>
          {text && <p className="mt-0.5 text-sm text-muted">{text}</p>}
        </div>
      </div>
      <div className={stack ? "min-w-0 pl-14" : "shrink-0"}>{children}</div>
    </div>
  );
}

/** The things an owner flips during service. Every control is one tap, answers with a toast and is saved at once. */
export function QuickSwitches({ data, keyed, refresh }: { data: DashboardData["switches"]; keyed: boolean; refresh: () => Promise<void> }) {
  const toast = useToast();
  const [delay, setDelay] = useState<number | null>(null);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const shownDelay = delay ?? data.delayMin;

  /** Runs an action for a <Toggle>: a toast on success, an Error (→ the switch rolls back) on failure. */
  const flip = (action: (on: boolean) => Promise<Result>) => async (on: boolean) => {
    const r = await action(on);
    if ("error" in r) throw new Error(r.error);
    toast(r.ok, on ? undefined : { tone: "info", icon: "pause" });
    await refresh();
  };

  const changeDelay = async (min: number) => {
    setDelay(min);
    try {
      const r = await setKitchenDelay(min);
      if ("error" in r) toast(r.error, { tone: "bad" });
      else toast(r.ok, { icon: "clock", tone: min ? "info" : "ok" });
      await refresh();
    } catch {
      toast("Nie udało się zapisać. Spróbuj jeszcze raz.", { tone: "bad" });
    } finally {
      setDelay(null);
    }
  };

  return (
    <Card>
      <SectionTitle>Szybkie przełączniki</SectionTitle>
      <Line icon="bag" title="Zamówienia online" text={data.ordersOnline ? "Przyjmujemy dostawy i odbiory ze strony." : "Wstrzymane — goście widzą, że chwilowo nie przyjmujemy."}>
        <Toggle checked={data.ordersOnline} onChange={flip(setOrdersOnline)} />
      </Line>
      <Line icon="clock" title="Opóźnienie kuchni" text={shownDelay ? `Do każdego czasu doliczamy ${shownDelay} min.` : "Czasy bez doliczania."} stack>
        <Segmented
          size="sm"
          value={String(shownDelay)}
          onChange={(v) => void changeDelay(Number(v))}
          options={[...new Set([...DELAYS, shownDelay])].sort((a, b) => a - b).map((m) => ({ value: String(m), label: <span className="tnum">+{m}</span> }))}
        />
      </Line>
      <Line icon="calendar" title="Rezerwacje online" text={data.reservationsOnline ? "Goście rezerwują stoliki na stronie." : "Wyłączone — zostaje rezerwacja telefoniczna."}>
        <Toggle checked={data.reservationsOnline} onChange={flip(setReservationsOnline)} />
      </Line>
      <Line
        icon="bell"
        title="Komunikat na stronie"
        text={
          data.notice.text ? (
            <button type="button" className="text-left underline decoration-line underline-offset-4" onClick={() => setNoticeOpen(true)}>
              „{data.notice.text}” — zmień
            </button>
          ) : (
            "Pasek na górze strony, np. „Kuchnia dziś do 20:00”."
          )
        }
      >
        {data.notice.text ? (
          <Toggle checked={data.notice.active} onChange={flip(setNoticeActive)} />
        ) : (
          <button type="button" className="btn btn-soft btn-sm" onClick={() => setNoticeOpen(true)}>
            Napisz
          </button>
        )}
      </Line>
      <NoticeSheet open={noticeOpen} onClose={() => setNoticeOpen(false)} notice={data.notice} keyed={keyed} refresh={refresh} />
    </Card>
  );
}

function NoticeSheet({ open, onClose, notice, keyed, refresh }: { open: boolean; onClose: () => void; notice: DashboardData["switches"]["notice"]; keyed: boolean; refresh: () => Promise<void> }) {
  const toast = useToast();
  const [text, setText] = useState(notice.text);
  const [tone, setTone] = useState(notice.tone);
  const [busy, setBusy] = useState(false);
  // every opening starts from what is saved now
  useEffect(() => {
    if (!open) return;
    setText(notice.text);
    setTone(notice.tone);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const save = async (next: { text: string; active: boolean }) => {
    setBusy(true);
    try {
      const r = await saveNotice({ text: next.text, tone, active: next.active });
      if ("error" in r) return toast(r.error, { tone: "bad" });
      toast(r.ok);
      onClose();
      await refresh();
    } catch {
      toast("Nie udało się zapisać. Spróbuj jeszcze raz.", { tone: "bad" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Komunikat na stronie"
      footer={
        <div className="flex flex-col gap-2">
          <button type="button" className="btn btn-lg btn-block" disabled={busy || !text.trim()} onClick={() => void save({ text, active: true })}>
            {busy ? <Dots /> : "Pokaż na stronie"}
          </button>
          {notice.text && (
            <button type="button" className="btn btn-ghost btn-block" disabled={busy} onClick={() => void save({ text: "", active: false })}>
              Usuń komunikat
            </button>
          )}
        </div>
      }
    >
      <label className="field mt-1">
        <span>Treść po polsku</span>
        <textarea className="input" rows={3} maxLength={240} value={text} onChange={(e) => setText(e.target.value)} placeholder="np. Kuchnia dziś czynna do 20:00" />
        <small className="text-sm text-muted">{keyed ? "Wersję angielską i włoską dopiszemy sami." : "Tłumacz nie jest podłączony — komunikat pokaże się po polsku we wszystkich językach."}</small>
      </label>
      <p className="label mt-5">Jak ma wyglądać</p>
      <Segmented
        className="mt-2"
        value={tone}
        onChange={setTone}
        options={[
          { value: "info", label: "Zwykła informacja" },
          { value: "warn", label: "Ważne" },
        ]}
      />
      <div data-theme={tone === "warn" ? "saffron" : "plum"} className="mt-4 flex items-center gap-2.5 rounded-2xl bg-bg px-4 py-3 text-sm font-semibold text-fg">
        <Icon name={tone === "warn" ? "alert" : "info"} size={18} className="shrink-0" />
        <span className="min-w-0 break-words">{text.trim() || "Tak będzie wyglądał pasek na stronie."}</span>
      </div>
    </Sheet>
  );
}
