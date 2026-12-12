"use client";
/** Ustawienia → Płatności: which ways of paying a guest can choose when ordering. */
import { Icon, type IconName } from "@/components/ui/icon";
import type { PaymentMethod, Settings } from "@/lib/types";
import { Callout } from "../ui";
import { savePayments } from "./actions";
import { SaveBar, Section, useDraft, useSave } from "./kit";

type Props = { settings: Settings; stripe: boolean; open: boolean; onToggle: () => void };

const methods: { id: PaymentMethod; icon: IconName; title: string; short: string; text: string }[] = [
  { id: "cash", icon: "cash", title: "Gotówka", short: "gotówka", text: "Gość płaci kierowcy albo przy odbiorze." },
  { id: "card_on_delivery", icon: "card", title: "Karta przy odbiorze", short: "karta przy odbiorze", text: "Kierowca albo obsługa ma terminal." },
  { id: "online", icon: "globe", title: "Karta online", short: "karta online", text: "Gość płaci od razu na stronie, przy składaniu zamówienia." },
];

export function PaymentsSection({ settings, stripe, open, onToggle }: Props) {
  const { draft, replace, dirty, reset, commit } = useDraft<PaymentMethod[]>(methods.map((m) => m.id).filter((id) => settings.delivery.payments.includes(id)));
  const { busy, run } = useSave();
  const flip = (id: PaymentMethod) => replace(draft.includes(id) ? draft.filter((m) => m !== id) : methods.map((m) => m.id).filter((m) => m === id || draft.includes(m)));
  const summary = methods.filter((m) => settings.delivery.payments.includes(m.id)).map((m) => m.short).join(", ") || "nic nie wybrano";

  return (
    <Section id="platnosci" icon="wallet" title="Płatności" summary={summary} open={open} onToggle={onToggle} dirty={dirty}>
      <ul className="grid gap-2 lg:grid-cols-3">
        {methods.map((m) => {
          const on = draft.includes(m.id);
          return (
            <li key={m.id}>
              <button type="button" role="checkbox" aria-checked={on} onClick={() => flip(m.id)} className={`flex min-h-[4.5rem] w-full items-center gap-3 rounded-2xl p-4 text-left transition active:scale-[0.99] lg:h-full lg:items-start ${on ? "bg-ok/12 shadow-[inset_0_0_0_2px_var(--c-ok)]" : "bg-fg/4"}`}>
                <Icon name={m.icon} size={24} className="shrink-0 lg:mt-0.5" />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{m.title}</span>
                  <span className="block text-sm text-muted">{m.text}</span>
                </span>
                <span className={`grid size-7 shrink-0 place-items-center rounded-lg transition-colors ${on ? "bg-ok text-paper" : "shadow-[inset_0_0_0_2px_var(--line)]"}`}>{on && <Icon name="check" size={18} />}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {draft.length === 0 && <p className="mt-3 text-sm font-semibold text-bad">Zostaw przynajmniej jeden sposób płatności.</p>}

      <div className="mt-5">
        {stripe ? (
          <Callout tone="ok" icon="check">
            <b>Płatności online działają.</b> Wpłaty z „karty online” trafiają na konto Stripe restauracji.
          </Callout>
        ) : (
          <Callout tone="warn" icon="alert">
            <b>Karta online działa w trybie pokazowym.</b> Zamówienie przechodzi i wygląda na opłacone, ale żadne pieniądze nie wpływają. Zanim podłączysz Stripe, najlepiej wyłącz „kartę online”. Prawdziwe płatności włącza klucz <span className="whitespace-nowrap font-semibold">STRIPE_SECRET_KEY</span> ustawiony na serwerze — zrobi to osoba, która opiekuje się stroną.
          </Callout>
        )}
      </div>

      <SaveBar dirty={dirty} busy={busy} onSave={() => run(() => savePayments(draft), commit)} onReset={reset} label="Zapisz płatności" />
    </Section>
  );
}
