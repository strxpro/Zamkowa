"use server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, checkPassword, createToken, sessionCookieOptions } from "@/lib/auth";
import { rateHit, rateOk } from "@/lib/orders";

const WINDOW = 10 * 60_000;
/** wrong passwords allowed per address, and for everybody together, in ten minutes */
const PER_ADDRESS = 6;
const OVERALL = 40;

export async function login(_: { error?: string } | undefined, form: FormData): Promise<{ error?: string }> {
  // counted per caller address in the shared store, so a new cookie or another server instance does not reset it
  const h = await headers();
  const who = `login:${h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "local"}`;
  if (!(await rateOk(who, PER_ADDRESS, WINDOW)) || !(await rateOk("login:all", OVERALL, WINDOW))) return { error: "Za dużo prób. Odczekaj kilka minut." };
  if (!checkPassword(String(form.get("password") ?? ""))) {
    await Promise.all([rateHit(who, WINDOW), rateHit("login:all", WINDOW)]);
    return { error: "To nie to hasło." };
  }
  (await cookies()).set(SESSION_COOKIE, createToken(), sessionCookieOptions);
  redirect("/admin");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/admin/login");
}
