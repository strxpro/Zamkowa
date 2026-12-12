"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, checkPassword, createToken, sessionCookieOptions } from "@/lib/auth";

// a few wrong passwords from one browser → short pause (kept in a cookie-free in-memory map per server instance)
const tries = new Map<string, { n: number; until: number }>();

export async function login(_: { error?: string } | undefined, form: FormData): Promise<{ error?: string }> {
  const jar = await cookies();
  const who = jar.get("zk_dev")?.value ?? "anon";
  const t = tries.get(who);
  if (t && t.until > Date.now()) return { error: "Za dużo prób. Odczekaj minutę." };
  if (!checkPassword(String(form.get("password") ?? ""))) {
    const n = (t?.n ?? 0) + 1;
    tries.set(who, { n, until: n >= 5 ? Date.now() + 60_000 : 0 });
    return { error: "To nie to hasło." };
  }
  tries.delete(who);
  jar.set(SESSION_COOKIE, createToken(), sessionCookieOptions);
  redirect("/admin");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/admin/login");
}
