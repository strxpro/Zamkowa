import Link from "next/link";
import { Logo } from "@/components/site/logo";
import { Accent } from "@/components/ui/accent";
import { Icon } from "@/components/ui/icon";
import { Mark } from "@/components/ui/mark";
import { appLocale } from "@/lib/app-locale";
import { db } from "@/lib/db";
import { getDict } from "@/lib/dict";
import { telHref } from "@/lib/util";

/**
 * A wrong or expired secret link (/track, /r, /t, /driver, /screen). The guest came here from a text
 * message or an e-mail, so the way out is a phone call, not a search: one sentence, one button.
 */
export default async function AppNotFound() {
  const [locale, settings] = await Promise.all([appLocale(), db.settings()]);
  const d = getDict(locale, settings.texts);
  const L = d.common.lost;
  return (
    <main data-theme="cream" className="flex min-h-dvh flex-col bg-bg text-fg">
      <header className="wrap-narrow pt-6">
        <Link href={`/${locale}`} aria-label={d.common.nav.home} className="inline-block">
          <Logo className="h-11 w-auto" />
        </Link>
      </header>
      <div className="wrap-narrow flex flex-1 flex-col justify-center pb-10 pt-8">
        <p className="display tnum text-[clamp(6.5rem,36vw,13rem)] !leading-[0.8] text-accent" aria-hidden>
          4
          {/* the zero: a ring as tall as the figures. `overflow-hidden` puts its baseline on its bottom edge. */}
          <span className="mx-[0.03em] inline-block w-[0.68em] overflow-hidden align-baseline">
            <Mark mood="oops" className="!max-w-none !border-[0.05em] !border-accent" />
          </span>
          4
        </p>
        <h1 className="display t-2 mt-9">
          <Accent>{L.link}</Accent>
        </h1>
        <p className="lead mt-4 max-w-[32ch] text-muted">{L.linkLead}</p>
        <div className="safe-bottom mt-9 flex flex-col gap-3 sm:flex-row">
          <a href={telHref(settings.contact.phone)} className="btn btn-lg btn-block sm:w-auto">
            <Icon name="phone" size={20} /> {L.call}
          </a>
          <Link href={`/${locale}`} className="btn btn-lg btn-ghost btn-block sm:w-auto">
            {L.home}
          </Link>
        </div>
      </div>
    </main>
  );
}
