import { Icon } from "@/components/ui/icon";
import { db } from "@/lib/db";
import { t, type Locale } from "@/lib/i18n";
import { legal } from "@/lib/legal";

/** Terms / privacy as one long, calm page: numbered headings, wide line spacing, nothing else. */
export async function LegalPage({ locale, kind }: { locale: Locale; kind: "terms" | "privacy" }) {
  const settings = await db.settings();
  const l = legal(locale);
  const doc = l[kind];
  // the owner's company details, typed in the panel or dictated to the bot (settings.texts → "legal.seller")
  const own = t(settings.texts["legal.seller"], locale);
  const seller = own || l.seller;

  return (
    <section data-theme="paper" className="section page-top">
      <div className="wrap-narrow">
        <p className="eyebrow text-accent">{doc.updated}</p>
        <h1 className="display t-1 mt-3">{doc.title}</h1>
        <p className="lead mt-6 max-w-[44ch] text-muted">{doc.intro}</p>
        {!own && (
          <p data-theme="saffron" className="mt-8 flex items-start gap-3 rounded-2xl bg-bg p-4 text-fg">
            <Icon name="info" size={20} className="mt-0.5 shrink-0" />
            {l.draft}
          </p>
        )}
        <ol className="mt-12 grid gap-12 md:mt-16">
          {doc.sections.map((s, i) => (
            <li key={s.h} className="grid gap-4 border-t border-line pt-6 md:grid-cols-[5rem_1fr]">
              <span className="display tnum text-[2.4rem] leading-none text-accent">{String(i + 1).padStart(2, "0")}</span>
              <div>
                <h2 className="display t-3">{s.h}</h2>
                {s.p.map((p) => (
                  <p key={p} className="mt-4 max-w-[68ch] text-[1.08rem] leading-[1.65]">
                    {p.replace("{seller}", seller)}
                  </p>
                ))}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
