"use client";
/** Ustawienia → Konto: password how-to (never the password itself), backup, log out. */
import { Icon } from "@/components/ui/icon";
import { logout } from "@/app/admin/actions";
import { Callout } from "../ui";
import { SubmitButton } from "../ui-client";
import { Section } from "./kit";

type Props = { demoPassword: boolean; storage: "file" | "supabase"; open: boolean; onToggle: () => void };

export function AccountSection({ demoPassword, storage, open, onToggle }: Props) {
  return (
    <Section id="konto" icon="lock" title="Konto" summary="Hasło, kopia danych, wylogowanie" open={open} onToggle={onToggle}>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl bg-fg/4 p-4">
          <p className="flex items-center gap-2 font-bold">
            <Icon name="lock" size={20} /> Hasło do panelu
          </p>
          {demoPassword && (
            <div className="mt-3">
              <Callout tone="warn" icon="alert">
                Panel działa teraz na haśle próbnym. Zanim strona trafi do gości, ustaw własne.
              </Callout>
            </div>
          )}
          <p className="mt-3 text-sm text-muted">Hasła nie zmienia się w panelu i nigdzie go tu nie pokazujemy — jest zapisane w ustawieniach serwera, żeby nikt go nie podejrzał.</p>
          <ol className="mt-3 flex list-decimal flex-col gap-1.5 pl-5 text-sm">
            <li>
              Otwórz ustawienia serwera, na którym działa strona (np. Vercel → Settings → Environment Variables; lokalnie plik <span className="font-semibold">.env.local</span>).
            </li>
            <li>
              Ustaw zmienną <span className="whitespace-nowrap font-semibold">ADMIN_PASSWORD</span> na nowe, długie hasło.
            </li>
            <li>Uruchom stronę ponownie (na Vercelu: Redeploy). Stare hasło przestaje działać od razu.</li>
          </ol>
          <p className="mt-3 text-sm text-muted">Nie czujesz się z tym pewnie? Poproś osobę, która opiekuje się stroną — to dwie minuty.</p>
        </div>

        <div className="flex flex-col gap-4">
          <div className="rounded-2xl bg-fg/4 p-4">
            <p className="flex items-center gap-2 font-bold">
              <Icon name="download" size={20} /> Kopia danych
            </p>
            <p className="mt-2 text-sm text-muted">Jeden plik z całym menu, ustawieniami, zamówieniami, rezerwacjami i opiniami. Trzymaj go w bezpiecznym miejscu — są w nim dane gości.</p>
            <a className="btn btn-block mt-4" href="/api/admin/backup" download>
              <Icon name="download" size={18} /> Pobierz kopię danych (JSON)
            </a>
            <p className="mt-3 text-sm text-muted">{storage === "supabase" ? "Dane są w bazie Supabase." : "Dane są w pliku na tym serwerze (.data/db.json)."}</p>
          </div>

          <form action={logout} className="rounded-2xl bg-fg/4 p-4">
            <p className="flex items-center gap-2 font-bold">
              <Icon name="logout" size={20} /> Wylogowanie
            </p>
            <p className="mt-2 text-sm text-muted">Na cudzym telefonie albo wspólnym komputerze wyloguj się po pracy.</p>
            <SubmitButton className="btn btn-ghost btn-block mt-4">
              <Icon name="logout" size={18} /> Wyloguj się
            </SubmitButton>
          </form>
        </div>
      </div>
    </Section>
  );
}
