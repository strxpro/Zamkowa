"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Poll a JSON endpoint while the tab is visible: const { data, error, refresh } = useLive<Order>("/api/…", 4000)
 * Pass `null` as the URL to pause. The first load is immediate; later loads never flash `data` away.
 */
export function useLive<T>(url: string | null, everyMs = 5000, initial?: T) {
  const [data, setData] = useState<T | undefined>(initial);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!initial);
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    if (!url) return;
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const json = (await res.json()) as T;
      if (alive.current) {
        setData(json);
        setError(null);
      }
    } catch (e) {
      if (alive.current) setError((e as Error).message);
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    alive.current = true;
    if (!url) return;
    void refresh();
    const tick = () => document.visibilityState === "visible" && void refresh();
    const id = setInterval(tick, everyMs);
    document.addEventListener("visibilitychange", tick);
    return () => {
      alive.current = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [url, everyMs, refresh]);

  return { data, error, loading, refresh, setData };
}

/** POST / PATCH JSON and parse the answer; throws Error(message from { error }) on a non-2xx. */
export async function api<T = unknown>(url: string, body?: unknown, method = "POST"): Promise<T> {
  const res = await fetch(url, { method, headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json;
}
