"use client";
import { useActionState, useState } from "react";
import { Mascot } from "@/components/site/mascot";
import { Dots } from "@/components/ui/controls";
import { login } from "../actions";

/** The knight covers his eyes while the password is being typed. */
export function LoginForm({ demo }: { demo: boolean }) {
  const [state, action, pending] = useActionState(login, undefined);
  const [typing, setTyping] = useState(false);
  return (
    <form action={action} className="w-full max-w-sm text-center">
      <div className="mx-auto w-40">
        <Mascot mood={state?.error ? "oops" : typing ? "shy" : "idle"} />
      </div>
      <h1 className="display t-2 mt-2">Zamkowa</h1>
      <p className="mt-2 text-muted">Panel restauracji</p>
      <label className="field mt-8 text-left">
        <span>Hasło</span>
        <input name="password" type="password" autoComplete="current-password" required autoFocus className="input" onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} />
      </label>
      {state?.error && <p className="mt-3 text-sm font-semibold text-accent">{state.error}</p>}
      <button className="btn btn-lg btn-block mt-5" disabled={pending}>
        {pending ? <Dots /> : "Wejdź"}
      </button>
      {demo && <p className="mt-5 rounded-2xl bg-fg/10 px-4 py-3 text-sm">Wersja demo — hasło: <b>demo</b></p>}
    </form>
  );
}
