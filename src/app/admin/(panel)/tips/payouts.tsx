"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Dots, Segmented } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { Stars } from "@/components/ui/stars";
import { useToast } from "@/components/ui/toast";
import { money } from "@/lib/util";
import { Avatar, Badge, Callout, Card, Empty, SectionTitle } from "../ui";
import { payOut } from "./actions";
import { useCopyLink } from "./nfc";
import { METHOD_LABEL, payoutLine, when, type PayMethod, type PayoutView, type PersonView, type TipView } from "./view";

const tipsWord = (n: number) => (n === 1 ? "napiwku" : "napiwków");
const PAID_BY: Record<TipView["method"], string> = { blik: "BLIK", card: "karta", demo: "demo" };

/** "Do wypłaty": the ledger. Who is owed what, the button that settles it, and what happened before. */
export function PayoutsPanel({ people, recent, history, live }: { people: PersonView[]; recent: TipView[]; history: PayoutView[]; live: boolean }) {
  const toast = useToast();
  const router = useRouter();
  const copy = useCopyLink();
  const [pending, start] = useTransition();
  const [who, setWho] = useState<PersonView | null>(null);
  const [method, setMethod] = useState<PayMethod>("blik");
  const [note, setNote] = useState("");

  const owing = people.filter((p) => p.owed > 0).sort((a, b) => b.owed - a.owed);
  const square = people.filter((p) => p.owed === 0 && p.active);

  // the sheet shows live numbers: if a new tip arrives while it is open, the amount follows
  const current = who ? (people.find((p) => p.id === who.id) ?? who) : null;
  useEffect(() => {
    if (who) {
      setMethod(who.payout.method);
      setNote("");
    }
  }, [who]);

  const confirm = () =>
    start(async () => {
      if (!current) return;
      try {
        const res = await payOut(current.id, method, note);
        if (res.error) toast(res.error, { tone: "bad" });
        else {
          toast(res.ok ?? "Zapisano wypłatę");
          setWho(null);
          router.refresh();
        }
      } catch (e) {
        toast((e as Error).message || "Nie udało się", { tone: "bad" });
      }
    });

  return (
    <>
      <Card>
        <SectionTitle>Do wypłaty</SectionTitle>
        <p className="-mt-1 mb-4 text-sm text-muted">
          Pieniądze z napiwków wpływają na konto płatnicze restauracji, a Ty wypłacasz je ludziom i odhaczasz to tutaj — w pełni automatyczne, natychmiastowe wypłaty wymagałyby założenia każdemu pracownikowi konta w Stripe Connect.
        </p>

        {owing.length === 0 ? (
          <Empty icon="check" title="Wszyscy rozliczeni" text="Kiedy wpadnie nowy napiwek, kwota do wypłaty pojawi się tutaj przy osobie, do której trafia." />
        ) : (
          <ul className="flex flex-col gap-2.5">
            {owing.map((p) => (
              <li key={p.id} className="rounded-3xl bg-fg/5 p-3.5 sm:p-4">
                <div className="flex items-center gap-3">
                  <Avatar name={p.name} src={p.avatar} accent={p.accent} size={48} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-lg font-semibold leading-tight">{p.name}</p>
                    <p className="truncate text-sm text-muted">
                      {p.role.pl}
                      {!p.active && " · wyłączono"}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="display tnum text-3xl leading-none">{money(p.owed)}</p>
                    <p className="mt-1 text-xs text-muted">
                      z {p.open} {tipsWord(p.open)}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm text-muted">
                    <Icon name={p.payout.method === "cash" ? "cash" : p.payout.method === "blik" ? "phone" : "wallet"} size={16} className="shrink-0" />
                    <span className="truncate">{payoutLine(p.payout)}</span>
                    {p.demo > 0 && <Badge tone="warn">{p.demo === p.owed ? "demo" : `w tym ${money(p.demo)} demo`}</Badge>}
                  </span>
                  <button type="button" className="btn btn-sm" onClick={() => setWho(p)}>
                    <Icon name="check" size={16} /> Wypłacono
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {owing.length > 0 && square.length > 0 && <p className="mt-3 text-sm text-muted">Rozliczeni: {square.map((p) => p.name).join(", ")}.</p>}
      </Card>

      <Card>
        <SectionTitle>Ostatnie napiwki</SectionTitle>
        {recent.length === 0 ? (
          <p className="text-muted">Jeszcze żadnego. Wydrukuj wizytówki w zakładce „Wizytówki” i połóż je na stolikach albo przy kasie.</p>
        ) : (
          <ul className="flex flex-col">
            {recent.map((t) => (
              <li key={t.id} className="border-b border-line py-3.5 first:pt-0 last:border-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <span className="display tnum text-2xl leading-none">{money(t.amount)}</span>
                  {t.rating && <Stars value={t.rating} size={15} className="text-saffron" />}
                  <span className="ml-auto flex items-center gap-1.5">
                    <Badge tone={t.demo ? "warn" : "muted"}>{PAID_BY[t.method]}</Badge>
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-muted">
                  {t.card} · {when(t.at)}
                  {t.fee > 0 && ` · prowizja ${money(t.fee)}`}
                </p>
                {t.message && <p className="mt-1.5 whitespace-pre-line break-words">„{t.message}”</p>}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {t.shares.map((s, i) => (
                    <span key={i} className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${s.paid ? "bg-ok/15 text-fg/70" : "bg-fg/8"}`}>
                      {s.paid && <Icon name="check" size={12} strokeWidth={3} />}
                      {s.name} <span className="tnum">{money(s.amount)}</span>
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
        {recent.some((t) => t.shares.some((s) => s.paid)) && <p className="mt-3 text-xs text-muted">Zielony znaczek = ta część została już wypłacona.</p>}
      </Card>

      <Card>
        <SectionTitle>Historia wypłat</SectionTitle>
        {history.length === 0 ? (
          <p className="text-muted">Tu zapisze się każde „Wypłacono”: kto, ile, jak i kiedy.</p>
        ) : (
          <ul className="flex flex-col">
            {history.map((p) => (
              <li key={p.id} className="flex items-center gap-3 border-b border-line py-3 first:pt-0 last:border-0 last:pb-0">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ok/15">
                  <Icon name={p.method === "cash" ? "cash" : p.method === "blik" ? "phone" : "wallet"} size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">
                    {p.name} · {METHOD_LABEL[p.method]}
                  </p>
                  <p className="text-sm text-muted">
                    {when(p.at)} · {p.tips} {p.tips === 1 ? "napiwek" : p.tips < 5 ? "napiwki" : "napiwków"}
                  </p>
                  {p.note && <p className="break-words text-sm">{p.note}</p>}
                </div>
                <span className="display tnum shrink-0 text-xl">{money(p.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Sheet
        open={Boolean(current)}
        onClose={() => !pending && setWho(null)}
        title={current ? `Wypłata · ${current.name}` : "Wypłata"}
        size="sm"
        footer={
          <button type="button" className="btn btn-lg btn-block" disabled={pending || !current || current.owed <= 0} onClick={confirm}>
            {pending ? (
              <Dots />
            ) : (
              <>
                <Icon name="check" size={20} /> Wypłacono {current ? money(current.owed) : ""}
              </>
            )}
          </button>
        }
      >
        {current && (
          <div className="flex flex-col gap-4 pt-1">
            <div className="flex items-center gap-4 rounded-3xl bg-fg/6 p-4">
              <Avatar name={current.name} src={current.avatar} accent={current.accent} size={56} />
              <div className="min-w-0">
                <p className="display tnum text-4xl leading-none">{money(current.owed)}</p>
                <p className="mt-1.5 text-sm text-muted">
                  z {current.open} {tipsWord(current.open)} · {current.role.pl}
                </p>
              </div>
            </div>

            {current.demo > 0 && (
              <Callout>
                {current.demo === current.owed ? "Cała ta kwota" : `${money(current.demo)} z tej kwoty`} pochodzi z trybu demo — to nie są prawdziwe pieniądze. {live ? "" : "Zapis wypłaty po prostu wyzeruje saldo."}
              </Callout>
            )}

            <div>
              <p className="mb-2 text-sm font-semibold text-muted">Jak wypłacasz?</p>
              <Segmented
                value={method}
                onChange={setMethod}
                className="w-full"
                size="sm"
                options={[
                  { value: "blik", label: "BLIK" },
                  { value: "account", label: "Przelew" },
                  { value: "cash", label: "Gotówka" },
                ]}
              />
              {method !== "cash" &&
                (current.payout.method === method && current.payout.value ? (
                  <button type="button" onClick={() => copy(current.payout.value ?? "")} className="mt-2.5 flex min-h-12 w-full items-center gap-3 rounded-2xl bg-fg/6 px-4 text-left transition active:scale-[0.98]">
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs text-muted">{method === "blik" ? "BLIK na telefon" : "Numer konta"}</span>
                      <span className="tnum block truncate font-semibold">{current.payout.value}</span>
                    </span>
                    <Icon name="copy" size={18} className="shrink-0 text-muted" />
                  </button>
                ) : (
                  <p className="mt-2.5 text-sm text-muted">{method === "blik" ? "Numer telefonu do BLIK-a" : "Numer konta"} tej osoby zapiszesz w zakładce „Zespół” — będzie tu pod ręką do skopiowania.</p>
                ))}
            </div>

            <label className="field">
              <span>Notatka (nie musisz)</span>
              <input className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="np. za tydzień 7–13 grudnia" autoComplete="off" />
            </label>

            <p className="text-sm text-muted">Zapisujesz, że ta kwota została już przekazana. Aplikacja sama niczego nie przelewa.</p>
          </div>
        )}
      </Sheet>
    </>
  );
}
