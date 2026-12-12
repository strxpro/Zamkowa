import "server-only";
import { db } from "../db";
import { t } from "../i18n";

/**
 * Voice notes → text. GROQ_API_KEY (free, Whisper large v3) or OPENAI_API_KEY. The prompt carries
 * the restaurant's own words (dish names, order and booking codes) so they come out spelled right.
 */
export const canTranscribe = () => Boolean(process.env.GROQ_API_KEY || process.env.OPENAI_API_KEY);
export const NO_VOICE_KEY = "Do głosówek potrzebny jest klucz GROQ_API_KEY (darmowy, console.groq.com) — dopisz go w ustawieniach serwera. Tekstem działam bez niego.";

export async function transcribe(audio: ArrayBuffer, filename = "voice.ogg"): Promise<string> {
  const groq = process.env.GROQ_API_KEY;
  const key = groq || process.env.OPENAI_API_KEY;
  if (!key) throw new Error(NO_VOICE_KEY);
  const url = groq ? "https://api.groq.com/openai/v1/audio/transcriptions" : "https://api.openai.com/v1/audio/transcriptions";
  const models = groq ? ["whisper-large-v3", "whisper-large-v3-turbo"] : ["gpt-4o-transcribe", "whisper-1"];
  const names = [...new Set((await db.list("items").catch(() => [])).map((i) => t(i.name, "pl")))].join(", ");
  // Whisper reads only the end of the prompt: the dish names go last
  const prompt = `Restauracja Zamkowa, Skoczów. Zamówienie Z-318, rezerwacja ZK-4821, stolik, dostawa, odbiór, baner, opinia, napiwki, cena, złotych, wyłącz, włącz, cofnij. ø 30 cm, ø 40 cm. ${names}.`.slice(-900);
  const type = /\.mp3$/i.test(filename) ? "audio/mpeg" : /\.(m4a|mp4)$/i.test(filename) ? "audio/mp4" : /\.wav$/i.test(filename) ? "audio/wav" : "audio/ogg";
  let last = 0;
  for (const model of models) {
    const form = new FormData();
    form.append("file", new Blob([audio], { type }), filename);
    form.append("model", model);
    form.append("language", "pl");
    form.append("temperature", "0");
    form.append("prompt", prompt);
    const res = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(45_000) }).catch(() => null);
    if (res?.ok) {
      const text = (((await res.json()) as { text?: string }).text ?? "").trim();
      if (text) return text;
      throw new Error("Nic nie usłyszałem w tej głosówce — nagraj ją jeszcze raz, bliżej telefonu.");
    }
    last = res?.status ?? 0;
  }
  throw new Error(`Nie udało się rozpoznać głosówki (${last || "brak połączenia"}). Spróbuj jeszcze raz albo napisz to samo tekstem.`);
}
