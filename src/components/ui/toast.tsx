"use client";
import { AnimatePresence, motion } from "motion/react";
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { Icon, type IconName } from "./icon";

type Toast = { id: number; text: string; icon?: IconName; tone?: "ok" | "bad" | "info" };
const Ctx = createContext<(text: string, opts?: Omit<Toast, "id" | "text">) => void>(() => {});

/** const toast = useToast(); toast("Dodano do zamówienia", { icon: "check" }) */
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const n = useRef(0);
  const push = useCallback((text: string, opts: Omit<Toast, "id" | "text"> = {}) => {
    const id = ++n.current;
    setList((l) => [...l.slice(-2), { id, text, ...opts }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), 2800);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[120] flex flex-col items-center gap-2 px-4" aria-live="polite">
        <AnimatePresence>
          {list.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ y: -30, opacity: 0, scale: 0.9 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: -20, opacity: 0, scale: 0.95 }}
              transition={{ type: "spring", stiffness: 420, damping: 30 }}
              className="pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-full bg-ink px-4 py-3 text-sm font-semibold text-paper shadow-xl"
            >
              <span className={`grid size-6 place-items-center rounded-full ${t.tone === "bad" ? "bg-bad" : t.tone === "info" ? "bg-saffron text-ink" : "bg-ok"}`}>
                <Icon name={t.icon ?? (t.tone === "bad" ? "x" : "check")} size={14} strokeWidth={2.6} />
              </span>
              {t.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  );
}
