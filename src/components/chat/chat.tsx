"use client";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { useI18n } from "@/components/i18n";
import { DishZoom, type Zoomed } from "@/components/menu/dish-zoom";
import { useAddToCart } from "@/components/order/cart-ui";
import { DishThumb } from "@/components/site/dish-art";
import { Icon, type IconName } from "@/components/ui/icon";
import type { ChatAction, ChatReply } from "@/lib/chat";
import { fill } from "@/lib/fill";
import type { MenuItem } from "@/lib/types";
import { api } from "@/lib/use-live";
import { telHref } from "@/lib/util";
import "./chat.css";

/** the same limits as CHAT_TURNS / CHAT_MAX in lib/chat.ts (a server module: only its types come here) */
const TURNS = 10;
const MAX = 600;
/** the conversation lives in this tab only, and only as long as the tab */
const KEY = "zk_chat";
const KEEP = 30;

type Msg = { id: string; role: "user" | "assistant"; content: string; actions?: ChatAction[]; failed?: true };

let seq = 0;
const newId = () => `${Date.now().toString(36)}-${(seq++).toString(36)}`;

function stored(raw: string | null): Msg[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v
      .filter((m): m is Msg => !!m && typeof m === "object" && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      .slice(-KEEP)
      .map((m) => ({ ...m, id: typeof m.id === "string" ? m.id : newId() }));
  } catch {
    return [];
  }
}

/**
 * "Zapytaj nas": the guest chat in the bottom-right corner of every public page (mounted once in
 * the site layout). It answers from live data through POST /api/chat (lib/chat.ts): an AI model
 * when one answers, keyword rules when none does, so a question is never left without a reply.
 * Under an answer come the ways on: order, book, the menu (or one category of it), call, the way
 * here, a dish that opens like it does on the menu.
 *
 * On a phone the window is a sheet nearly as tall as the screen (it follows the keyboard); from
 * 768px a card above the launcher that leaves the page usable. The launcher rises above the dock
 * while `html[data-dock]` is set, hides while `html[data-menu]` is, and stays off the ordering and
 * booking pages below 1024px, where their own bottom bars stand in its corner.
 */
export function Chat({ phone, mapUrl }: { phone: string; mapUrl: string }) {
  const { d, t, money, href, locale } = useI18n();
  const u = d.chat.ui;
  const pathname = usePathname();
  const own = /\/(zamow|rezerwacja)(\/|$)/.test(pathname);
  const [open, setOpen] = useState(false);
  const [modal, setModal] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const [zoomed, setZoomed] = useState<Zoomed | null>(null);
  const addToCart = useAddToCart();
  const launch = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  // the conversation of this tab (read after the first render, so the server's markup is kept)
  useEffect(() => {
    try {
      setMsgs(stored(sessionStorage.getItem(KEY)));
    } catch {
      /* storage blocked: the chat still works, it only forgets */
    }
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    try {
      if (msgs.length) sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-KEEP)));
      else sessionStorage.removeItem(KEY);
    } catch {
      /* full or blocked */
    }
  }, [msgs, ready]);

  useEffect(() => {
    const phoneWide = matchMedia("(max-width: 767px)");
    const set = () => setModal(phoneWide.matches);
    set();
    phoneWide.addEventListener("change", set);
    return () => phoneWide.removeEventListener("change", set);
  }, []);

  const close = useCallback((refocus = true) => {
    setOpen(false);
    if (refocus) launch.current?.focus({ preventScroll: true });
  }, []);

  // a phone sheet holds the page still under it and follows the keyboard
  useEffect(() => {
    if (!open || !modal) return;
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    html.classList.add("lenis-stopped");
    const vv = window.visualViewport;
    const el = panel.current;
    const fit = () => {
      if (!vv || !el) return;
      el.style.setProperty("--vv-h", `${vv.height}px`);
      el.style.setProperty("--vv-top", `${vv.offsetTop}px`);
    };
    fit();
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    return () => {
      html.style.overflow = prev;
      html.classList.remove("lenis-stopped");
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
    };
  }, [open, modal]);

  // opening puts the caret in the line (a touch screen gets the window first, not a keyboard over it)
  useEffect(() => {
    if (!open) return;
    const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
    (fine ? input.current : panel.current)?.focus({ preventScroll: true });
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // a dish opened from the chat closes first, by itself
      if (e.key === "Escape" && !zoomed) close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, zoomed, close]);

  // every new line and the bricks of "writing" scroll into view
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ top: el.scrollHeight, behavior: still ? "auto" : "smooth" });
  }, [msgs, busy]);

  /** `id` again when a failed question is sent once more: it stays where it stands */
  const send = async (text: string, base: Msg[] = msgs, id = newId()) => {
    const q = text.trim().slice(0, MAX);
    if (!q || busy) return;
    const prior = base.filter((m) => !m.failed);
    const asked: Msg = { id, role: "user", content: q };
    const next: Msg[] = [...prior, asked];
    setMsgs(next);
    setDraft("");
    setBusy(true);
    try {
      const turns = next.slice(-TURNS).map((m) => ({ role: m.role, content: m.content.slice(0, MAX) }));
      const r = await api<Partial<ChatReply>>("/api/chat", { locale, messages: turns });
      if (typeof r.text !== "string" || !r.text.trim()) throw new Error("empty");
      setMsgs([...next, { id: newId(), role: "assistant", content: r.text, actions: Array.isArray(r.actions) ? r.actions : [] }]);
    } catch {
      // answered in place, under the question, with a way to try again
      setMsgs([...prior, { ...asked, failed: true }]);
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void send(draft);
  };

  const clear = () => {
    setMsgs([]);
    setDraft("");
    input.current?.focus({ preventScroll: true });
  };

  // a phone sheet keeps Tab inside itself
  const trap = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!modal || e.key !== "Tab" || !panel.current) return;
    const all = [...panel.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled])")];
    if (!all.length) return;
    const first = all[0];
    const last = all[all.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  // leaving for another page or a part of this one: the phone sheet steps aside
  const away = () => {
    if (modal) close(false);
  };

  const zoom = (item: MenuItem, e: MouseEvent<HTMLButtonElement>) => setZoomed({ item, from: e.currentTarget.querySelector<HTMLElement>(".chat-dish-pic") ?? e.currentTarget });

  const act = (a: ChatAction, i: number) => {
    const pill = (icon: IconName, label: string): ReactNode => (
      <>
        <Icon name={icon} size={18} />
        {label}
      </>
    );
    switch (a.type) {
      case "order":
        return (
          <Link key={i} href={href("/zamow")} onClick={away} className="chat-act" data-main="">
            {pill("bag", u.actions.order)}
          </Link>
        );
      case "reserve":
        return (
          <Link key={i} href={href("/rezerwacja")} onClick={away} className="chat-act" data-main="">
            {pill("calendar", u.actions.reserve)}
          </Link>
        );
      case "menu":
        return (
          <Link key={i} href={href(`/menu${a.category ? `#${encodeURIComponent(a.category.id)}` : ""}`)} onClick={away} className="chat-act">
            {pill("utensils", a.category ? fill(u.actions.menuOf, { name: a.category.name }) : u.actions.menu)}
          </Link>
        );
      case "call":
        return (
          <a key={i} href={telHref(phone)} className="chat-act">
            {pill("phone", u.actions.call)}
          </a>
        );
      case "map":
        return (
          <a key={i} href={mapUrl} target="_blank" rel="noopener noreferrer" className="chat-act">
            {pill("pin", u.actions.map)}
          </a>
        );
      case "dish": {
        const item = a.item;
        const price = (item.variants?.length ?? 0) > 1 ? fill(u.from, { price: money(item.price) }) : money(item.price);
        return (
          <button key={i} type="button" onClick={(e) => zoom(item, e)} aria-haspopup="dialog" className="chat-dish">
            <span className="chat-dish-pic">
              <DishThumb item={item} size={52} sizes="52px" view="render" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold leading-tight">{t(item.name)}</span>
              <span className="tnum mt-0.5 block text-[0.9rem] text-muted">{price}</span>
            </span>
            <Icon name="chevron" size={18} className="shrink-0 text-muted" />
          </button>
        );
      }
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <button
        ref={launch}
        type="button"
        className="chat-launch"
        data-open={open ? "" : undefined}
        data-modal-open={open && modal ? "" : undefined}
        data-own={own ? "" : undefined}
        aria-expanded={open}
        aria-controls="zk-chat"
        aria-haspopup="dialog"
        aria-label={open ? d.common.cta.close : u.open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <Icon name="chatKeep" size={26} strokeWidth={2} className="chat-launch-icon" />
        <Icon name="x" size={24} strokeWidth={2.2} className="chat-launch-x" />
      </button>

      <AnimatePresence>
        {open && modal && (
          <motion.div key="veil" aria-hidden="true" className="chat-veil" onClick={() => close()} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} />
        )}
        {open && (
          <motion.div
            key="panel"
            ref={panel}
            id="zk-chat"
            role="dialog"
            aria-modal={modal || undefined}
            aria-labelledby="zk-chat-title"
            tabIndex={-1}
            data-theme="paper"
            data-lenis-prevent=""
            className="chat-panel"
            onKeyDown={trap}
            initial={modal ? { y: "100%", opacity: 0.6 } : { opacity: 0, y: 14, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={modal ? { y: "100%", opacity: 0.6 } : { opacity: 0, y: 10, scale: 0.97 }}
            transition={modal ? { type: "spring", stiffness: 360, damping: 36, opacity: { duration: 0.15 } } : { type: "spring", stiffness: 480, damping: 34, opacity: { duration: 0.18 } }}
          >
            <div data-theme="navy" className="wall chat-head">
              <div className="min-w-0 flex-1">
                <h2 id="zk-chat-title" className="display chat-title">
                  {u.title}
                </h2>
                <p className="chat-note">{u.note}</p>
              </div>
              {msgs.length > 0 && (
                <button type="button" onClick={clear} aria-label={u.clear} title={u.clear} className="chat-round">
                  <Icon name="refresh" size={20} />
                </button>
              )}
              <button type="button" onClick={() => close()} aria-label={d.common.cta.close} className="chat-round">
                <Icon name="x" size={22} />
              </button>
            </div>

            <div ref={list} className="chat-list" aria-live="polite" aria-relevant="additions" data-lenis-prevent="">
              <div className="chat-msg chat-us">
                <span className="sr-only">{u.us}: </span>
                <p className="chat-bubble">{u.hello}</p>
              </div>
              {ready && msgs.length === 0 && (
                <div className="chat-starters">
                  {u.starters.map((s) => (
                    <button key={s} type="button" onClick={() => void send(s)} disabled={busy} className="chat-starter">
                      {s}
                    </button>
                  ))}
                </div>
              )}
              <AnimatePresence initial={false}>
                {msgs.map((m) => (
                  <motion.div
                    key={m.id}
                    className={`chat-msg ${m.role === "user" ? "chat-you" : "chat-us"}`}
                    data-failed={m.failed ? "" : undefined}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <span className="sr-only">{m.role === "user" ? u.you : u.us}: </span>
                    <p className="chat-bubble">{m.content}</p>
                    {m.failed && (
                      <p className="chat-fail">
                        {u.failed}
                        <button type="button" onClick={() => void send(m.content, msgs.filter((x) => x !== m), m.id)} disabled={busy} className="chat-retry">
                          <Icon name="refresh" size={16} />
                          {u.retry}
                        </button>
                      </p>
                    )}
                    {m.actions && m.actions.length > 0 && (
                      <div className={m.actions.some((a) => a.type === "dish") ? "flex w-full flex-col gap-1.5" : "chat-acts"}>
                        {m.actions.some((a) => a.type === "dish") ? (
                          <>
                            {m.actions.filter((a) => a.type === "dish").map(act)}
                            {m.actions.some((a) => a.type !== "dish") && <div className="chat-acts">{m.actions.filter((a) => a.type !== "dish").map(act)}</div>}
                          </>
                        ) : (
                          m.actions.map(act)
                        )}
                      </div>
                    )}
                  </motion.div>
                ))}
                {busy && (
                  <motion.div key="typing" className="chat-msg chat-us" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
                    <div className="chat-bubble chat-typing">
                      <span className="chat-bricks" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                      </span>
                      <span className="sr-only">{u.typing}</span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <form className="chat-compose" onSubmit={submit}>
              <div className="chat-field">
                <input
                  ref={input}
                  type="text"
                  name="q"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={MAX}
                  enterKeyHint="send"
                  autoComplete="off"
                  autoCorrect="on"
                  spellCheck
                  placeholder={u.placeholder}
                  aria-label={u.placeholder}
                  aria-busy={busy || undefined}
                  className="chat-input"
                />
                <button type="submit" disabled={busy || !draft.trim()} aria-label={u.send} className="chat-send">
                  <Icon name="send" size={20} strokeWidth={2.2} />
                </button>
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      <DishZoom zoomed={zoomed} onClose={() => setZoomed(null)} onAdd={addToCart} />
    </MotionConfig>
  );
}
