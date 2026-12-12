"use client";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Dots } from "@/components/ui/controls";
import { Icon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { Callout, Card, Field, SectionTitle } from "../ui";
import { saveReviewSettings } from "./actions";

/** Five equal thumbs-wide buttons, 1★ … 5★; the highlight slides between them. */
function StarPick({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  const id = useId();
  return (
    <div role="radiogroup" aria-label={label} className="mt-2.5 grid grid-cols-5 gap-1 rounded-full bg-fg/8 p-1">
      {[1, 2, 3, 4, 5].map((n) => {
        const on = n === value;
        return (
          <button key={n} type="button" role="radio" aria-checked={on} onClick={() => onChange(n)} className={`tnum relative min-h-11 rounded-full font-semibold transition-colors ${on ? "text-on-accent" : "text-fg/75 hover:text-fg"}`}>
            {on && <motion.span layoutId={`pick-${id}`} className="absolute inset-0 rounded-full bg-accent" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
            <span className="relative z-10">{n}★</span>
          </button>
        );
      })}
    </div>
  );
}

const span = (from: number, to: number) => (from === to ? `${from}★` : `${from}–${to}★`);

/**
 * The owner's two thresholds and the Google details. The Google score is typed in by hand — there
 * is no Google Cloud connection — and the site labels it "wg Google".
 */
export function ReviewRules(props: { publishMinStars: number; googleMinStars: number; googleReviewUrl: string; googleRating: number | null; googleCount: number | null }) {
  const toast = useToast();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [p, setP] = useState(props.publishMinStars);
  const [g, setG] = useState(props.googleMinStars);
  const [url, setUrl] = useState(props.googleReviewUrl);
  const [rating, setRating] = useState(props.googleRating == null ? "" : String(props.googleRating).replace(".", ","));
  const [count, setCount] = useState(props.googleCount == null ? "" : String(props.googleCount));

  const ratingValue = rating.trim() === "" ? null : Number(rating.replace(",", "."));
  const ratingBad = ratingValue !== null && !(ratingValue >= 1 && ratingValue <= 5);
  const urlBad = !/^https:\/\/\S+$/.test(url.trim());

  const save = () =>
    start(async () => {
      try {
        const res = await saveReviewSettings({ publishMinStars: p, googleMinStars: g, googleReviewUrl: url.trim(), googleRating: ratingValue, googleCount: count.trim() === "" ? null : Number(count) });
        if (res.error) toast(res.error, { tone: "bad" });
        else {
          toast(res.ok ?? "Zapisano");
          router.refresh();
        }
      } catch (e) {
        toast((e as Error).message || "Nie udało się", { tone: "bad" });
      }
    });

  return (
    <Card>
      <SectionTitle>Zasady</SectionTitle>
      <div className="flex flex-col gap-6">
        <div>
          <p className="font-semibold">Od ilu gwiazdek opinia trafia na stronę od razu?</p>
          <StarPick value={p} onChange={setP} label="Próg publikacji" />
          <p className="mt-2 text-sm text-muted">
            {p <= 1 ? "Każda ocena publikuje się sama." : `Oceny ${span(1, p - 1)} czekają w „Do decyzji” — gość widzi podziękowanie, a na stronie pojawią się dopiero, gdy je opublikujesz. Oceny ${span(p, 5)} publikują się same.`}
          </p>
        </div>

        <div>
          <p className="font-semibold">Od ilu gwiazdek zapraszać do powtórzenia opinii w Google?</p>
          <StarPick value={g} onChange={setG} label="Próg zaproszenia do Google" />
          <p className="mt-2 text-sm text-muted">Po wysłaniu oceny {span(g, 5)} gość widzi swój tekst i przycisk „Skopiuj i otwórz Google”.</p>
        </div>

        <Callout tone="info">
          Przycisk „Opinie w Google” widzi każdy gość, także po niskiej ocenie, a przy liście opinii stoi zdanie „Pokazujemy opinie zatwierdzone przez restaurację” — Google nie pozwala zapraszać do siebie tylko zadowolonych, a goście mają prawo wiedzieć, że
          opinie na stronie są wybrane.
        </Callout>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Link „napisz opinię” z Google"
            className="sm:col-span-2"
            hint={urlBad ? <span className="font-semibold text-bad">Link musi zaczynać się od https://</span> : "Profil firmy w Google → „Poproś o opinie” → skopiuj link."}
          >
            <input className="input" type="url" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://g.page/r/…/review" />
          </Field>
          <Field label="Ocena w Google" hint={ratingBad ? <span className="font-semibold text-bad">Liczba od 1 do 5, np. 4,6</span> : "Przepisz z profilu, np. 4,6. Puste = nie pokazujemy."}>
            <input className="input tnum" inputMode="decimal" autoComplete="off" value={rating} onChange={(e) => setRating(e.target.value.replace(/[^\d.,]/g, "").slice(0, 4))} placeholder="4,6" />
          </Field>
          <Field label="Liczba opinii w Google" hint="Na stronie z dopiskiem „wg Google”. Aktualizujesz ręcznie.">
            <input className="input tnum" inputMode="numeric" autoComplete="off" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, "").slice(0, 7))} placeholder="900" />
          </Field>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn" disabled={pending || ratingBad || urlBad} onClick={save}>
            {pending ? (
              <Dots />
            ) : (
              <>
                <Icon name="check" size={18} /> Zapisz zasady
              </>
            )}
          </button>
          {!urlBad && (
            <a href={url.trim()} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">
              <Icon name="external" size={18} /> Sprawdź link
            </a>
          )}
        </div>
      </div>
    </Card>
  );
}
