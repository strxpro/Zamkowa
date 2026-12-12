"use client";
/**
 * /admin/settings — a stack of collapsible cards, each with its own "Zapisz". On a phone it reads
 * like the settings of an app (tap a row, it opens); on desktop a sticky list on the left jumps
 * between the cards. `#kontakt`, `#godziny`, `#dostawa`, `#platnosci`, `#teksty`, `#demo`, `#konto`
 * open the matching card.
 */
import { useCallback, useEffect, useState } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import type { Settings } from "@/lib/types";
import { Page } from "../ui";
import { AccountSection } from "./account";
import { ContactSection } from "./contact";
import { DeliverySection } from "./delivery";
import { DemoSection } from "./demo";
import type { DemoCounts } from "./demo-ops";
import { HoursSection } from "./hours";
import { PaymentsSection } from "./payments";
import { TextsSection } from "./texts";

export type SettingsViewProps = { settings: Settings; counts: DemoCounts; stripe: boolean; keyed: boolean; demoPassword: boolean; storage: "file" | "supabase" };

const sections: { id: string; icon: IconName; label: string }[] = [
  { id: "kontakt", icon: "phone", label: "Kontakt i adres" },
  { id: "godziny", icon: "clock", label: "Godziny otwarcia" },
  { id: "dostawa", icon: "scooter", label: "Dostawa i odbiór" },
  { id: "platnosci", icon: "wallet", label: "Płatności" },
  { id: "teksty", icon: "edit", label: "Teksty na stronie" },
  { id: "demo", icon: "sparkle", label: "Dane demo" },
  { id: "konto", icon: "lock", label: "Konto" },
];
const known = (id: string) => sections.some((s) => s.id === id);

export function SettingsView({ settings, counts, stripe, keyed, demoPassword, storage }: SettingsViewProps) {
  const [open, setOpen] = useState<string[]>([]);

  const [target, setTarget] = useState<{ id: string; smooth: boolean } | null>(null);

  const show = useCallback((id: string, smooth: boolean) => {
    setOpen((list) => (list.includes(id) ? list : [...list, id]));
    setTarget({ id, smooth });
  }, []);

  // runs after the card has opened (the page is tall enough by then): bring its header to the top
  useEffect(() => {
    if (!target) return;
    const frame = requestAnimationFrame(() => document.getElementById(target.id)?.scrollIntoView({ block: "start", behavior: target.smooth ? "smooth" : "auto" }));
    return () => cancelAnimationFrame(frame);
  }, [target]);

  useEffect(() => {
    const fromHash = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (known(id)) show(id, false);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, [show]);

  const toggle = (id: string) => () => {
    const opening = !open.includes(id);
    setOpen((list) => (opening ? [...list, id] : list.filter((x) => x !== id)));
    window.history.replaceState(null, "", opening ? `#${id}` : window.location.pathname);
  };
  const jump = (id: string) => {
    window.history.replaceState(null, "", `#${id}`);
    show(id, true);
  };
  const props = (id: string) => ({ open: open.includes(id), onToggle: toggle(id) });

  return (
    <Page title="Ustawienia" subtitle="Dotknij sekcji, żeby ją otworzyć. Każda zapisuje się osobno.">
      <div className="lg:grid lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:items-start lg:gap-8">
        <nav aria-label="Sekcje ustawień" className="sticky top-6 hidden flex-col gap-1 lg:flex">
          {sections.map((s) => (
            <button key={s.id} type="button" onClick={() => jump(s.id)} className={`flex min-h-11 items-center gap-3 rounded-2xl px-3 text-left text-[0.95rem] font-semibold transition-colors hover:bg-fg/6 ${open.includes(s.id) ? "text-fg" : "text-muted"}`}>
              <Icon name={s.icon} size={18} className="shrink-0" />
              <span className="min-w-0 flex-1 truncate">{s.label}</span>
              {open.includes(s.id) && <span className="dot" />}
            </button>
          ))}
        </nav>
        <div className="flex min-w-0 flex-col gap-3 lg:gap-4">
          <ContactSection settings={settings} {...props("kontakt")} />
          <HoursSection settings={settings} keyed={keyed} {...props("godziny")} />
          <DeliverySection settings={settings} {...props("dostawa")} />
          <PaymentsSection settings={settings} stripe={stripe} {...props("platnosci")} />
          <TextsSection settings={settings} keyed={keyed} {...props("teksty")} />
          <DemoSection counts={counts} {...props("demo")} />
          <AccountSection demoPassword={demoPassword} storage={storage} {...props("konto")} />
        </div>
      </div>
    </Page>
  );
}
