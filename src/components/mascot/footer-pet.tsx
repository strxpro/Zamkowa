"use client";
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion } from "motion/react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "@/components/i18n";
import { calmDown, offend, pick, tease, temper, TEASE_LIMIT } from "./brain";
import { PetBody, type Face } from "./pet-body";

/**
 * The end of every page: when the guest reaches the bottom of the footer, Baszta rises from below
 * its edge holding a sign on a stick ("Smacznego!", "Do zobaczenia!"…, the next one each time).
 * A tap on the sign turns it to the next line; the tower itself can be tapped and dragged like the
 * form pet, and answers on its sign. Teased too often it turns its back and walks off the wall.
 * It stands left of the middle, clear of the round "back to top" button (bottom centre) and of the
 * chat button (bottom right). Rendered into the footer's stage (footer.tsx, [data-pet-stage]);
 * not on the ordering and booking pages, whose own bars hold the bottom of the screen.
 */
export function FooterPet() {
  const { d } = useI18n();
  const m = d.mascot;
  const pathname = usePathname();
  const reduce = useReducedMotion();
  const own = /\/(zamow|rezerwacja)(\/|$)/.test(pathname);
  const [stage, setStage] = useState<HTMLElement | null>(null);
  const [on, setOn] = useState(false);
  const [up, setUp] = useState(false);
  const [away, setAway] = useState(false);
  const [sign, setSign] = useState("");
  const [say, setSay] = useState<string | null>(null);
  const [face, setFace] = useState<Face>({ mood: "idle", pose: "sign", look: "up" });
  const wx = useMotionValue(0);
  const timers = useRef<number[]>([]);
  // offended and on its way out: it no longer answers
  const leaving = useRef(false);

  const clear = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };
  const later = (ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  useEffect(() => {
    setStage(document.querySelector<HTMLElement>("[data-pet-stage]"));
  }, [pathname]);

  // the stage almost all on screen: the page has reached its end
  useEffect(() => {
    if (!stage || own) return;
    const io = new IntersectionObserver(([e]) => setOn(e.intersectionRatio >= 0.85), { threshold: [0, 0.85, 1] });
    io.observe(stage);
    return () => io.disconnect();
  }, [stage, own]);

  useEffect(() => {
    if (on) {
      if (up || away) return;
      if (temper() === "sulky") return setAway(true);
      clear();
      wx.set(0);
      leaving.current = false;
      setSign(pick(m.signs, "sign"));
      setSay(null);
      setFace({ mood: "happy", pose: "sign-wave", look: "ahead" });
      setUp(true);
      later(2600, () => setFace({ mood: "idle", pose: "sign", look: "up" }));
    } else if (up || away) {
      // out of sight: down it goes, to rise again next time (unless it is still sulking)
      clear();
      setUp(false);
      setAway(false);
    }
  }, [on]);
  useEffect(() => clear, []);

  if (!stage || own) return null;

  const offended = () => {
    clear();
    leaving.current = true;
    offend();
    calmDown();
    setSay(pick(m.offended, "offended"));
    setFace({ mood: "offended", pose: "sign", look: "ahead" });
    later(1500, () => {
      setFace({ mood: "offended", pose: "sign", facing: "back", walk: true, look: "left" });
      const box = stage.getBoundingClientRect();
      const to = -(box.width * 0.5 + 220);
      if (reduce) {
        setAway(true);
        return;
      }
      void animate(wx, to, { duration: 2.4, ease: "linear" }).then(() => setAway(true));
    });
  };

  const back = (ms: number) =>
    later(ms, () => {
      setSay(null);
      setFace({ mood: "idle", pose: "sign", look: "up" });
    });

  const onHit = () => {
    if (leaving.current) return;
    clear();
    if (temper() === "sulky") {
      offend();
      setSay(m.noTouch);
      setFace({ mood: "offended", pose: "sign" });
      return back(1800);
    }
    if (tease() >= TEASE_LIMIT) return offended();
    setSay(pick(m.hit, "hit"));
    setFace({ mood: "hurt", pose: "sign" });
    back(1400);
  };
  const onGrab = () => {
    if (leaving.current) return;
    clear();
    setSay(pick(m.drag, "drag"));
    setFace({ mood: "happy", pose: "sign", look: "ahead" });
  };
  const onDrop = () => {
    if (leaving.current) return;
    if (tease() >= TEASE_LIMIT) return offended();
    setFace({ mood: "dizzy", pose: "sign" });
    back(1500);
  };
  const nextSign = () => {
    if (leaving.current) return;
    clear();
    setSay(null);
    setSign(pick(m.signs, "sign"));
    setFace({ mood: "talk", pose: "sign", look: "up" });
    later(900, () => setFace({ mood: "idle", pose: "sign", look: "up" }));
  };

  const text = say ?? sign;
  return createPortal(
    <motion.div
      aria-hidden
      className={`pet-stand tw-on-dark ${on ? "" : "pet-off"}`}
      style={{ x: wx }}
      initial={false}
      animate={up && !away ? { y: 0, opacity: 1 } : { y: "180%", opacity: 0 }}
      transition={up && !away ? { type: "spring", stiffness: 190, damping: 13, delay: 0.08 } : { duration: 0 }}
    >
      <PetBody
        face={face}
        limits={(self) => {
          const box = stage.getBoundingClientRect();
          // the sign stands above the tower: keep it inside the stage too
          return { left: box.left + 4 - self.left, right: box.right - 4 - self.right, top: box.top + self.height * 0.78 - self.top, bottom: 0 };
        }}
        onHit={onHit}
        onGrab={onGrab}
        onDrop={onDrop}
        onTapOther={nextSign}
      >
        <span className="pet-stick" />
        <span className="pet-sign" data-pet-own="">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={text}
              className="pet-sign-board"
              data-tone={say ? "wine" : undefined}
              initial={{ rotateX: -85, opacity: 0 }}
              animate={{ rotateX: 0, opacity: 1 }}
              exit={{ rotateX: 85, opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            >
              {text}
            </motion.span>
          </AnimatePresence>
        </span>
      </PetBody>
    </motion.div>,
    stage,
  );
}
