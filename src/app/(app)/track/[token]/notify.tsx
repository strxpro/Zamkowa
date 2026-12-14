"use client";
/**
 * "Powiadom mnie": a system notification when the order arrives (or a pickup is ready) while this
 * tab is in the background. The browser's own Notification, no service worker and no push service:
 * it works while the tab is open, on desktop browsers (phones only show notifications through a
 * service worker, so the switch is not offered there). The choice is kept per order in this browser.
 */
import { useCallback, useEffect, useState } from "react";
import { useI18n } from "@/components/i18n";
import { Icon } from "@/components/ui/icon";

type State = "off" | "on" | "blocked";
const key = (code: string) => `zk_notify:${code}`;

/** null until the browser has said whether it can (and on phones, where it cannot) */
export function useNotify(code: string) {
  const [state, setState] = useState<State | null>(null);
  useEffect(() => {
    if (typeof Notification === "undefined" || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) return;
    let saved = false;
    try {
      saved = window.localStorage.getItem(key(code)) === "1";
    } catch {}
    setState(Notification.permission === "denied" ? "blocked" : saved && Notification.permission === "granted" ? "on" : "off");
  }, [code]);

  const toggle = useCallback(async () => {
    if (state === null || state === "blocked") return;
    let next: State = state === "on" ? "off" : "on";
    if (next === "on" && Notification.permission !== "granted") {
      const answer = await Notification.requestPermission().catch(() => "denied" as const);
      next = answer === "granted" ? "on" : answer === "denied" ? "blocked" : "off";
    }
    try {
      if (next === "on") window.localStorage.setItem(key(code), "1");
      else window.localStorage.removeItem(key(code));
    } catch {}
    setState(next);
  }, [state, code]);

  return { state, toggle };
}

/** Show it, only when nobody is looking at the page. */
export function notifyNow(title: string, body: string, tag: string) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted" || document.visibilityState === "visible") return;
  try {
    const n = new Notification(title, { body, tag, icon: "/icon.png" });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    /* a browser that only notifies through a service worker */
  }
}

export function NotifySwitch({ state, toggle, pickup }: { state: State; toggle: () => void; pickup: boolean }) {
  const { d } = useI18n();
  const N = d.track.notify;
  const on = state === "on";
  return (
    <div className="trk-box items-center">
      <Icon name="bell" size={22} className="shrink-0" />
      <div className="min-w-0 flex-1 leading-snug">
        <p className="font-semibold">{pickup ? N.labelPickup : N.label}</p>
        {state === "blocked" && <p className="text-muted">{N.blocked}</p>}
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={pickup ? N.labelPickup : N.label} disabled={state === "blocked"} onClick={toggle} className={`trk-switch ${on ? "is-on" : ""}`}>
        <i aria-hidden />
      </button>
    </div>
  );
}
