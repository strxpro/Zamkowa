"use client";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Segmented } from "@/components/ui/controls";
import { CardsPanel } from "./cards";
import { PayoutsPanel } from "./payouts";
import { TeamPanel } from "./team";
import type { CardView, PayoutView, PersonView, TipView } from "./view";

export type DeskTab = "payouts" | "team" | "cards";

/** The three working areas of the tips screen behind one segmented switch. */
export function TipsDesk({ initial, people, cards, recent, history, live }: { initial: DeskTab; people: PersonView[]; cards: CardView[]; recent: TipView[]; history: PayoutView[]; live: boolean }) {
  const [tab, setTab] = useState<DeskTab>(initial);
  const owing = people.filter((p) => p.owed > 0).length;

  const go = (next: DeskTab) => {
    setTab(next);
    // keep the tab in the address so a reload (or coming back from the print page) lands on it
    window.history.replaceState(null, "", next === "payouts" ? "/admin/tips" : `/admin/tips?tab=${next}`);
  };

  return (
    <div>
      <Segmented
        value={tab}
        onChange={go}
        size="sm"
        className="w-full sm:w-auto"
        options={[
          { value: "payouts", label: <>Do wypłaty{owing > 0 && <span className="tnum grid h-5 min-w-5 place-items-center rounded-full bg-tomato px-1.5 text-[11px] font-bold leading-none text-white">{owing}</span>}</> },
          { value: "team", label: <>Zespół <span className="tnum opacity-70">{people.length}</span></> },
          { value: "cards", label: <>Wizytówki <span className="tnum opacity-70">{cards.length}</span></> },
        ]}
      />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={tab} className="mt-4 flex flex-col gap-5" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}>
          {tab === "payouts" && <PayoutsPanel people={people} recent={recent} history={history} live={live} />}
          {tab === "team" && <TeamPanel people={people} />}
          {tab === "cards" && <CardsPanel cards={cards} people={people} />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
