import { connectionStatus, type Check } from "@/lib/bot/status";
import { Icon } from "@/components/ui/icon";
import { Badge, Callout, Card, Page } from "../ui";
import { ActionButton } from "../ui-client";
import { registerBotWebhook, runClockNow, sendTestMessage } from "./actions";
import { Simulator } from "./simulator";

export const metadata = { title: "Połączenia" };
export const dynamic = "force-dynamic";

const DOT: Record<Check["state"], string> = { ok: "bg-ok", warn: "bg-warn", off: "bg-fg/25" };
const STATE: Record<Check["state"], string> = { ok: "działa", warn: "do zrobienia", off: "wyłączone" };

function Line({ c }: { c: Check }) {
  return (
    <li className="flex gap-3 border-b border-line py-3.5 last:border-0">
      <span className={`mt-1.5 size-3 shrink-0 rounded-full ${DOT[c.state]}`} role="img" aria-label={STATE[c.state]} />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{c.title}</p>
        <p className="break-words text-muted">{c.text}</p>
        {c.fix && c.state !== "ok" && (
          <p className={`mt-2 border-l-2 pl-3 text-sm ${c.state === "warn" ? "border-warn" : "border-line"}`}>
            <span className="break-words">{c.fix}</span>
          </p>
        )}
      </div>
    </li>
  );
}

export default async function ConnectAdmin() {
  const s = await connectionStatus();

  return (
    <Page title="Połączenia" subtitle="Co jest podłączone, czego brakuje i jak to naprawić — po jednej linijce.">
      {s.todo === 0 ? (
        <Callout tone="ok" icon="check">
          <b>Wszystko gra.</b> Nic nie wymaga Twojej uwagi.
        </Callout>
      ) : (
        <Callout>
          <b>
            {s.todo} {s.todo === 1 ? "rzecz" : "rzeczy"} do dokończenia.
          </b>{" "}
          Żółta kropka znaczy „działa połowicznie albo wcale”, a pod nią jest jedna linijka, co zrobić. Klucze wpisuje się w ustawieniach serwera (albo w pliku .env.local na komputerze) — lista jest w .env.example.
        </Callout>
      )}

      {s.groups.map((g) => {
        const todo = g.checks.filter((c) => c.state === "warn").length;
        return (
          <Card key={g.title}>
            <div className="mb-1 flex items-center justify-between gap-3">
              <h2 className="display flex items-center gap-2.5 text-2xl">
                <Icon name={g.icon} size={22} className="text-muted" /> {g.title}
              </h2>
              {todo ? <Badge tone="warn">{todo} do zrobienia</Badge> : g.checks.some((c) => c.state === "ok") ? <Badge tone="ok">działa</Badge> : <Badge>wyłączone</Badge>}
            </div>
            <ul>
              {g.checks.map((c) => (
                <Line key={c.id} c={c} />
              ))}
            </ul>

            {g.title === "Telegram" && (
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <ActionButton action={sendTestMessage} className="btn btn-block sm:w-auto" disabled={!s.bot.enabled} title={s.bot.enabled ? undefined : "Najpierw dodaj TELEGRAM_BOT_TOKEN"}>
                  <Icon name="telegram" size={18} /> Wyślij testową wiadomość na Telegram
                </ActionButton>
                <ActionButton action={registerBotWebhook} className="btn btn-soft btn-block sm:w-auto" disabled={!s.bot.enabled}>
                  Zarejestruj webhook
                </ActionButton>
              </div>
            )}
            {g.title === "Telegram" && !s.bot.enabled && <p className="mt-2 text-sm text-muted">Przyciski odblokują się, gdy dodasz token bota. Asystenta możesz wypróbować już teraz — niżej.</p>}
            {g.title === "Zegar" && (
              <div className="mt-3">
                <ActionButton action={runClockNow} className="btn btn-soft btn-block sm:w-auto">
                  <Icon name="refresh" size={18} /> Uruchom zegar teraz
                </ActionButton>
              </div>
            )}
          </Card>
        );
      })}

      <Card>
        <h2 className="display flex items-center gap-2.5 text-2xl">
          <Icon name="chat" size={22} className="text-muted" /> Wypróbuj asystenta
        </h2>
        <p className="mb-4 mt-1 text-muted">Bez Telegrama: napisz polecenie tak, jak powiedziałabyś je botowi. Zobaczysz odpowiedź i plan zmian — nic się nie zmieni, dopóki nie klikniesz „Zastosuj”.</p>
        <Simulator dev={s.dev} />
      </Card>
    </Page>
  );
}
