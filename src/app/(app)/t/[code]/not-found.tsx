import { Logo } from "@/components/site/logo";
import { Mascot } from "@/components/site/mascot";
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
        <div className="relative w-40">
          <span aria-hidden="true" className="absolute inset-x-1 bottom-1 top-6 rounded-full bg-fg/10" />
          <div className="relative">
            <Mascot mood="oops" />
          </div>
        </div>
        <p className="display tnum mt-6 text-[5rem] leading-[0.8] text-accent">404</p>
        <h1 className="display t-2 mt-4">{m.title}</h1>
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
