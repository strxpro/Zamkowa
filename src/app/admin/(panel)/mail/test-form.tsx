"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Dots } from "@/components/ui/controls";
import { useToast } from "@/components/ui/toast";
import { Field } from "../ui";
import { injectTest } from "./actions";

type Sample = { label: string; name: string; email: string; subject: string; text: string };

const SAMPLES: Sample[] = [
  {
    label: "Pytanie o godziny",
    name: "Marta Wiśniewska",
    email: "marta@example.com",
    subject: "Godziny otwarcia w niedzielę",
    text: "Dzień dobry,\n\ndo której jesteście otwarci w niedzielę i czy dowozicie do Ustronia?\n\nPozdrawiam\nMarta",
  },
  {
    label: "Urodziny na 12 osób",
    name: "Tomasz Krawczyk",
    email: "tomasz@example.com",
    subject: "Urodziny — stół na 12 osób",
    text: "Dzień dobry,\n\nchciałbym zorganizować u Państwa urodziny żony w sobotę za dwa tygodnie, około 18:00, na 12 osób. Czy jest taka możliwość? Czy możemy przynieść własny tort?\n\nZ góry dziękuję\nTomasz Krawczyk\ntel. 600 100 200",
  },
  {
    label: "Reklamacja",
    name: "Anna Lis",
    email: "anna@example.com",
    subject: "Zimna pizza w dostawie",
    text: "Dzień dobry,\n\nwczoraj zamówiłam dwie pizze z dowozem. Czekałam ponad półtorej godziny, a pizza przyjechała zimna. Proszę o informację, jak zamierzają Państwo to rozwiązać.\n\nAnna Lis",
  },
  {
    label: "Po angielsku",
    name: "Emily Carter",
    email: "emily@example.com",
    subject: "Table for two on Friday?",
    text: "Hello,\n\nwe are visiting Skoczów this weekend. Do you have vegetarian options, and can we book a table for two on Friday evening?\n\nThanks,\nEmily",
  },
  {
    label: "Oferta hurtowni",
    name: "Hurtownia Smak",
    email: "biuro@example.com",
    subject: "Nowy cennik serów",
    text: "Szanowni Państwo,\n\nw załączniku przesyłamy aktualny cennik serów i wędlin obowiązujący od przyszłego miesiąca.\n\nZ poważaniem\nDział handlowy",
  },
];

/** Inject a sample incoming mail to see the whole path: summary, draft, Telegram card. */
export function TestForm() {
  const [form, setForm] = useState<Omit<Sample, "label">>(SAMPLES[0]);
  const [picked, setPicked] = useState(0);
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => {
    setPicked(-1);
    setForm((f) => ({ ...f, [k]: e.target.value }));
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          try {
            const r = await injectTest(form);
            if (r.error) return toast(r.error, { tone: "bad" });
            toast(r.ok ?? "Gotowe");
            if (r.id) router.push(`/admin/mail/${r.id}`);
          } catch (err) {
            toast((err as Error).message || "Nie udało się", { tone: "bad" });
          }
        });
      }}
    >
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
        {SAMPLES.map((s, i) => (
          <button
            key={s.label}
            type="button"
            onClick={() => {
              setPicked(i);
              setForm(s);
            }}
            className={`chip min-h-11 shrink-0 px-4 ${picked === i ? "chip-accent" : ""}`}
          >
            {s.label}
          </button>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Od kogo">
          <input className="input" value={form.name} onChange={set("name")} autoComplete="off" placeholder="Imię i nazwisko" />
        </Field>
        <Field label="E-mail nadawcy">
          <input className="input" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" value={form.email} onChange={set("email")} placeholder="gosc@example.com" />
        </Field>
      </div>
      <Field label="Temat">
        <input className="input" value={form.subject} onChange={set("subject")} autoComplete="off" />
      </Field>
      <Field label="Treść">
        <textarea className="input" rows={8} value={form.text} onChange={set("text")} />
      </Field>
      <button className="btn btn-lg btn-block" disabled={pending}>
        {pending ? <Dots /> : "Wpuść testową wiadomość"}
      </button>
    </form>
  );
}
