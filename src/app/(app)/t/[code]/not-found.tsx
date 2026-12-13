import { Logo } from "@/components/site/logo";
import { Mark } from "@/components/ui/mark";
import { Icon } from "@/components/ui/icon";
import { appLocale } from "@/lib/app-locale";
import { db } from "@/lib/db";
import { getDict } from "@/lib/dict";
import { prettyPhone, telHref } from "@/lib/util";

/** An unknown, switched-off or empty tip card: a friendly dead end with two ways out. */
export default async function TipCardMissing() {
  const locale = await appLocale();
  const settings = await db.settings();
  const m = getDict(locale, settings.texts).tips.missing;
  return (
    <main lang={locale} data-theme="ink" className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-bg px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[calc(1rem+env(safe-area-inset-top))] text-fg">
      <Logo tone="mono" className="h-9 w-auto self-start opacity-90" />
      <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
        <p className="display tnum text-[clamp(6.5rem,36vw,11rem)] !leading-[0.8] text-accent" aria-hidden>
          4
          {/* the zero: a ring as tall as the figures. `overflow-hidden` puts its baseline on its bottom edge. */}
          <span className="mx-[0.03em] inline-block w-[0.68em] overflow-hidden align-baseline">
            <Mark mood="oops" className="!max-w-none !border-[0.05em] !border-accent" />
          </span>
          4
        </p>
        <h1 className="display t-2 mt-9">{m.title}</h1>
        <p className="lead mt-4 max-w-sm text-muted">{m.text}</p>
      </div>
      <div className="grid gap-2.5">
        <a href={`/${locale}`} className="btn btn-lg btn-block">
          {m.home}
          <Icon name="arrow" size={20} />
        </a>
        <a href={telHref(settings.contact.phone)} className="btn btn-ghost btn-block">
          <Icon name="phone" size={18} />
          {m.call} · {prettyPhone(settings.contact.phone)}
        </a>
      </div>
    </main>
  );
}
