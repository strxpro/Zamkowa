"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Dots } from "@/components/ui/controls";
import { useToast } from "@/components/ui/toast";

export type ActionResult = void | { error?: string; ok?: string };

/**
 * Button that runs a server action: shows dots while it runs, a toast when it ends, then refreshes
 * the page data. `confirm` turns it into a two-tap button ("Na pewno?") for destructive things.
 */
export function ActionButton({
  action,
  children,
  className = "btn btn-sm",
  confirm,
  done,
  disabled,
  title,
}: {
  action: () => Promise<ActionResult>;
  children: ReactNode;
  className?: string;
  confirm?: string;
  done?: string;
  disabled?: boolean;
  title?: string;
}) {
  const [pending, start] = useTransition();
  const [armed, setArmed] = useState(false);
  const toast = useToast();
  const router = useRouter();
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3500);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="button"
      title={title}
      className={className}
      disabled={disabled || pending}
      onClick={() => {
        if (confirm && !armed) return setArmed(true);
        setArmed(false);
        start(async () => {
          try {
            const r = await action();
            if (r && r.error) toast(r.error, { tone: "bad" });
            else if ((r && r.ok) || done) toast((r && r.ok) || done!);
            router.refresh();
          } catch (e) {
            toast((e as Error).message || "Nie udało się", { tone: "bad" });
          }
        });
      }}
    >
      {pending ? <Dots /> : armed ? confirm : children}
    </button>
  );
}

/** Submit button for <form action={serverAction}>: disables itself and shows dots while sending. */
export function SubmitButton({ children, className = "btn" }: { children: ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button className={className} disabled={pending}>
      {pending ? <Dots /> : children}
    </button>
  );
}

/** iOS-style switch. Controlled; `onChange` may be async (the switch flips at once and rolls back on error). */
export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void | Promise<unknown>; label?: ReactNode; disabled?: boolean }) {
  const [on, setOn] = useState(checked);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => setOn(checked), [checked]);
  return (
    <label className={`inline-flex cursor-pointer items-center gap-3 ${disabled ? "opacity-50" : ""}`}>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        disabled={disabled || busy}
        onClick={async () => {
          const next = !on;
          setOn(next);
          setBusy(true);
          try {
            await onChange(next);
          } catch (e) {
            setOn(!next);
            toast((e as Error).message || "Nie udało się", { tone: "bad" });
          } finally {
            setBusy(false);
          }
        }}
        className={`relative h-8 w-14 shrink-0 rounded-full transition-colors duration-300 ${on ? "bg-ok" : "bg-fg/20"}`}
      >
        <span className={`absolute left-1 top-1 size-6 rounded-full bg-white shadow transition-transform duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] ${on ? "translate-x-6" : ""}`} />
      </button>
      {label && <span className="font-semibold">{label}</span>}
    </label>
  );
}

/** Re-reads the server data of the current page every few seconds (live lists: orders, reservations). */
export function AutoRefresh({ every = 12000 }: { every?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => document.visibilityState === "visible" && router.refresh(), every);
    return () => clearInterval(id);
  }, [every, router]);
  return null;
}
