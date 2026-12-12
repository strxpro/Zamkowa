"use server";
/**
 * Server actions of the reviews screen. Status changes and replies go through lib/reviews.ts, the
 * same functions the Telegram buttons call, so both places always agree.
 */
import { z } from "zod";
import { ask } from "@/lib/ai";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { deleteReview, removeReviewPhoto, replyToReview, setReviewStatus } from "@/lib/reviews";
import { prettyPhone } from "@/lib/util";

type Result = { ok?: string; error?: string };

export async function publishReview(id: string): Promise<Result> {
  await requireAdmin();
  const r = await setReviewStatus(id, "published");
  return "error" in r ? r : { ok: "Opinia jest na stronie." };
}

export async function hideReview(id: string): Promise<Result> {
  await requireAdmin();
  const r = await setReviewStatus(id, "hidden");
  return "error" in r ? r : { ok: "Opinia ukryta — nie widać jej na stronie." };
}

export async function saveReply(id: string, text: string): Promise<Result> {
  await requireAdmin();
  const r = await replyToReview(id, String(text ?? ""));
  if ("error" in r) return r;
  return { ok: r.reply ? "Odpowiedź zapisana." : "Odpowiedź usunięta." };
}

/** "Usuń zdjęcie": the picture goes (field and file), the rating and the words stay. */
export async function removePhoto(id: string): Promise<Result> {
  await requireAdmin();
  const r = await removeReviewPhoto(id);
  return "error" in r ? r : { ok: "Zdjęcie usunięte. Opinia została." };
}

export async function removeReview(id: string): Promise<Result> {
  await requireAdmin();
  await deleteReview(id);
  return { ok: "Opinia usunięta." };
}

const LANG = { pl: "po polsku", en: "po angielsku", it: "po włosku" } as const;

/**
 * "Zaproponuj odpowiedź": a draft from the AI chain (lib/ai.ts). The owner always reads and edits it
 * before saving; when no AI answers (no key, no network) the screen simply says so.
 */
export async function suggestReply(id: string): Promise<{ text?: string; error?: string }> {
  await requireAdmin();
  const [review, settings] = await Promise.all([db.get("reviews", id), db.settings()]);
  if (!review) return { error: "Nie ma takiej opinii." };
  const system = [
    "Jesteś właścicielką restauracji Zamkowa w Skoczowie (pizza, makarony, burgery) i odpowiadasz publicznie na opinię gościa.",
    "Napisz 2–4 zdania: ciepło, konkretnie, po ludzku. Bez korporacyjnych formułek, bez emoji, bez wykrzykników w co drugim zdaniu.",
    "Podziękuj za opinię i odnieś się do tego, co gość naprawdę napisał. Przy krytyce: przeproś, nie tłumacz się i nie zrzucaj winy, zaproś do kontaktu.",
    `Nie obiecuj rabatów ani darmowych dań i nie wymyślaj faktów. Telefon restauracji: ${prettyPhone(settings.contact.phone)}.`,
    `Odpowiedz ${LANG[review.locale] ?? LANG.pl}. Podpisz się „Zamkowa”. Zwróć sam tekst odpowiedzi, bez cudzysłowów i bez komentarza.`,
  ].join("\n");
  const user = `Ocena: ${review.rating}/5\nImię gościa: ${review.name || "(nie podano)"}\nTreść opinii: ${review.text || "(gość nie napisał komentarza)"}`;
  try {
    const answer = await Promise.race([
      ask(
        [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        { maxTokens: 400 },
      ),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 30_000)),
    ]);
    const text = answer.text
      .trim()
      .replace(/^["„“”']+|["„“”']+$/g, "")
      .trim()
      .slice(0, 1500);
    if (!text) throw new Error("empty");
    return { text };
  } catch (e) {
    console.warn("[reviews] suggestReply", (e as Error).message);
    return { error: "AI teraz nie odpowiada. Napisz odpowiedź samodzielnie albo spróbuj za chwilę — darmowy klucz GROQ_API_KEY lub GEMINI_API_KEY w ustawieniach serwera rozwiązuje to na stałe." };
  }
}

const settingsSchema = z.object({
  publishMinStars: z.number().int().min(1).max(5),
  googleMinStars: z.number().int().min(1).max(5),
  googleReviewUrl: z
    .string()
    .trim()
    .max(600)
    .regex(/^https:\/\/\S+$/, "Link do opinii Google musi zaczynać się od https://"),
  /** empty = do not show a score next to the button */
  googleRating: z.number().min(1, "Ocena Google to liczba od 1 do 5.").max(5, "Ocena Google to liczba od 1 do 5.").nullable(),
  googleCount: z.number().int().min(0).max(1_000_000).nullable(),
});
export type ReviewSettingsInput = z.infer<typeof settingsSchema>;

export async function saveReviewSettings(input: ReviewSettingsInput): Promise<Result> {
  await requireAdmin();
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Coś się nie zgadza w formularzu." };
  const v = parsed.data;
  await db.updateSettings((s) => {
    s.reviews = { publishMinStars: v.publishMinStars, googleMinStars: v.googleMinStars };
    s.contact.googleReviewUrl = v.googleReviewUrl;
    if (v.googleRating === null) delete s.contact.googleRating;
    else s.contact.googleRating = Math.round(v.googleRating * 10) / 10;
    if (v.googleCount === null) delete s.contact.googleCount;
    else s.contact.googleCount = v.googleCount;
  });
  return { ok: "Zasady zapisane." };
}
