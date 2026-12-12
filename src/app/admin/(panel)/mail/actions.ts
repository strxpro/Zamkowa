"use server";
/**
 * Server actions of the mail screen. They call the same functions as the Telegram buttons
 * (lib/bot/mailbox.ts), so an answer sent here and one sent with ✅ in Telegram behave the same.
 */
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { ignoreMail, receiveMail, redraft, sendReply, summarise } from "@/lib/bot/mailbox";
import { db } from "@/lib/db";
import { mailSummarised } from "@/lib/hooks";
import { ownerEmail } from "@/lib/mail";

export type MailResult = { ok?: string; error?: string; /** done, but not the way the owner expects (the toast is shown as a notice) */ warn?: boolean; draft?: string; id?: string };

const refresh = () => revalidatePath("/admin/mail", "layout");

/** "Wyślij": the text of the box goes out in the branded template; the mail becomes "replied". */
export async function sendAnswer(id: string, text: string): Promise<MailResult> {
  await requireAdmin();
  const r = await sendReply(String(id), String(text ?? ""));
  refresh();
  if ("error" in r) return { error: r.error };
  return r.status === "sent" ? { ok: r.ok } : { ok: "Zapisane, ale nie wysłane — poczta wychodząca nie jest podłączona.", warn: true };
}

/**
 * "Zaproponuj ponownie": with a hint the AI rewrites the answer along the owner's words; without
 * one it reads the mail again (new summary, category and draft).
 */
export async function proposeAgain(id: string, hint: string): Promise<MailResult> {
  await requireAdmin();
  const words = String(hint ?? "").trim().slice(0, 2000);
  if (words) {
    const r = await redraft(String(id), words);
    refresh();
    if ("error" in r) return { error: r.error };
    return r.ai ? { ok: "Nowa propozycja gotowa.", draft: r.mail.draft ?? "" } : { ok: "AI teraz nie odpowiada — wstawiłem Twoje słowa bez zmian.", warn: true, draft: r.mail.draft ?? "" };
  }
  const mail = await db.get("mails", String(id));
  if (!mail || mail.direction !== "in") return { error: "Nie ma takiej wiadomości." };
  const r = await summarise(mail);
  refresh();
  if (!r.ai) return { error: "AI teraz nie odpowiada. Spróbuj za chwilę albo napisz odpowiedź samodzielnie." };
  return r.mail.draft ? { ok: "Nowa propozycja gotowa.", draft: r.mail.draft } : { ok: "AI uznało, że ta wiadomość nie wymaga odpowiedzi. Możesz napisać ją samodzielnie.", draft: "" };
}

/** "Bez odpowiedzi": the mail leaves the waiting list. */
export async function leaveUnanswered(id: string): Promise<MailResult> {
  await requireAdmin();
  const r = await ignoreMail(String(id));
  refresh();
  return "error" in r ? { error: r.error } : { ok: "Zostawione bez odpowiedzi." };
}

/**
 * "Test": put a sample incoming mail through the real path — stored, summarised, drafted, announced
 * on Telegram. It is marked as a sample and is never answered automatically.
 */
export async function injectTest(input: { name: string; email: string; subject: string; text: string }): Promise<MailResult> {
  await requireAdmin();
  const email = String(input.email ?? "").trim().toLowerCase();
  const text = String(input.text ?? "").trim();
  const subject = String(input.subject ?? "").trim();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(email)) return { error: "Podaj adres e-mail nadawcy." };
  if (!text && !subject) return { error: "Wpisz temat albo treść wiadomości." };
  const name = String(input.name ?? "").trim().replace(/[<>"]/g, "").slice(0, 80);
  const { mail } = await receiveMail({ from: name ? `${name} <${email}>` : email, to: await ownerEmail(), subject: subject.slice(0, 200), text: text.slice(0, 8000) }, { demo: true });
  const r = await summarise(mail);
  await mailSummarised(r.mail);
  refresh();
  return { ok: r.ai ? "Wiadomość przeszła całą drogę: streszczenie i propozycja gotowe." : "Wiadomość zapisana. AI teraz nie odpowiada, więc streszczenie to początek treści.", id: mail.id };
}
