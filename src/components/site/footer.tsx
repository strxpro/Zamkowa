import { Accent } from "@/components/ui/accent";
import Link from "next/link";
import type { Dict } from "@/lib/dict";
import { weekGroups } from "@/lib/hours";
import type { Locale } from "@/lib/i18n";
import type { Settings } from "@/lib/types";
import { prettyPhone, telHref } from "@/lib/util";
import { Icon } from "@/components/ui/icon";
import { LangSwitch } from "./header";
import { Logo } from "./logo";

/** The castle wall at the end of every page: battlements on top. */
export function Footer({ settings, d, locale }: { settings: Settings; d: Dict; locale: Locale }) {
  const c = settings.contact;
  const f = d.common.footer;
  const day = (n: number) => d.common.days.short[n];
  const to = (p: string) => `/${locale}${p}`;
  const social = [
    c.facebook && { href: c.facebook, label: "Facebook", icon: "facebook" as const },
    c.instagram && { href: c.instagram, label: "Instagram", icon: "instagram" as const },
  ].filter(Boolean) as { href: string; label: string; icon: "facebook" | "instagram" }[];

  return (
    <footer data-site-footer data-theme="ink" className="relative z-10 -mt-[clamp(16px,2.6vw,30px)]">
      <div className="battlement brick safe-bottom text-fg">
        <div className="wrap pt-[clamp(4.5rem,10vw,8rem)]">
          <p className="display t-1 max-w-[14ch]" data-reveal>
            <Accent>{f.line}</Accent>
          </p>

          <div className="mt-[clamp(3rem,7vw,5.5rem)] grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
            <div data-reveal>
              <h2 className="eyebrow text-accent">{f.find}</h2>
              <address className="mt-4 text-lg not-italic leading-snug">
                {c.street}
                <br />
                {c.postal} {c.city}
                <br />
                <span className="text-muted">{f.nextTo}</span>
              </address>
              <a href={c.mapsUrl} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm mt-5">
                <Icon name="navigation" size={17} />
                {d.common.cta.route}
              </a>
            </div>

            <div data-reveal style={{ "--i": 1 } as React.CSSProperties}>
              <h2 className="eyebrow text-accent">{d.common.open.hours}</h2>
              <dl className="tnum mt-4 space-y-1.5 text-lg">
                {weekGroups(settings).map((g) => (
                  <div key={g.from} className="flex justify-between gap-6">
                    <dt className="text-muted">{g.from === g.to ? day(g.from) : `${day(g.from)}–${day(g.to)}`}</dt>
                    <dd>{g.closed ? d.common.open.closedDay : `${g.open}–${g.close}`}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 text-sm text-muted">{d.common.open.lastOrder.replace("{time}", settings.delivery.lastOrderTime)}</p>
            </div>

            <div data-reveal style={{ "--i": 2 } as React.CSSProperties}>
              <h2 className="eyebrow text-accent">{f.talk}</h2>
              <ul className="mt-4 space-y-1.5 text-lg">
                <li>
                  <a className="hover:text-accent" href={telHref(c.phone)}>
                    {prettyPhone(c.phone)}
                  </a>
                </li>
                {c.phone2 && (
                  <li>
                    <a className="hover:text-accent" href={telHref(c.phone2)}>
                      {prettyPhone(c.phone2)}
                    </a>
                  </li>
                )}
                <li>
                  <a className="break-all hover:text-accent" href={`mailto:${c.email}`}>
                    {c.email}
                  </a>
                </li>
              </ul>
              {social.length > 0 && (
                <div className="mt-5 flex gap-2">
                  {social.map((s) => (
                    <a key={s.href} href={s.href} target="_blank" rel="noreferrer" aria-label={s.label} className="grid h-11 w-11 place-items-center rounded-full border border-line hover:border-accent hover:text-accent">
                      <Icon name={s.icon} size={20} />
                    </a>
                  ))}
                </div>
              )}
            </div>

            <nav data-reveal style={{ "--i": 3 } as React.CSSProperties} aria-label={f.follow}>
              <h2 className="eyebrow text-accent">{f.follow}</h2>
              <ul className="mt-4 space-y-1.5 text-lg">
                {[
                  [to("/menu"), d.common.nav.menu],
                  [to("/zamow"), d.common.cta.order],
                  [to("/rezerwacja"), d.common.cta.reserve],
                  [to("/opinie"), d.common.nav.reviews],
                ].map(([href, label]) => (
                  <li key={href}>
                    <Link className="hover:text-accent" href={href}>
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </div>

          <div className="mt-[clamp(3rem,7vw,5rem)] flex flex-col gap-6 border-t border-line py-8 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-5">
              <Logo tone="neon" className="h-12 w-auto" />
              <p className="text-sm text-muted">
                © {new Date().getFullYear()} {settings.name}. {f.rights}
                <br />
                {f.allergens}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
              <Link className="text-muted hover:text-fg" href={to("/regulamin")}>
                {f.legal}
              </Link>
              <Link className="text-muted hover:text-fg" href={to("/prywatnosc")}>
                {f.privacy}
              </Link>
              <LangSwitch />
            </div>
          </div>
        </div>
        {/* room at the very end for the mascot, which rises from below the edge with a sign (components/mascot/footer-pet.tsx) */}
        <div aria-hidden className="h-[7.5rem] md:h-[14.5rem]" />
      </div>
      <div data-pet-stage aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[21rem] overflow-hidden md:h-[25rem]" />
    </footer>
  );
}
