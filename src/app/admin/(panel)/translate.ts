import "server-only";
import { aiProviders, translateAll } from "@/lib/ai";
import { same, type L10n } from "@/lib/i18n";

/** True when a real AI key is configured (the keyless last-resort model is slow and often refuses). */
export const aiKeyed = () => aiProviders().some((name) => name !== "pollinations");

const timeout = (ms: number) => new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms));

/**
 * Polish → pl / en / it for a handful of short texts. Never throws and never hangs: when the AI is
 * missing, slow or wrong, every key falls back to the same Polish text in all three languages
 * (`translated: false`), so saving in the panel always works.
 */
export async function translatePl(items: Record<string, string>, maxMs = aiKeyed() ? 25_000 : 12_000): Promise<{ texts: Record<string, L10n>; translated: boolean }> {
  const clean = Object.fromEntries(
    Object.entries(items)
      .map(([k, v]) => [k, v.trim()] as const)
      .filter(([, v]) => v),
  );
  const fallback = Object.fromEntries(Object.entries(clean).map(([k, v]) => [k, same(v)]));
  if (!Object.keys(clean).length) return { texts: {}, translated: true };
  try {
    const out = await Promise.race([translateAll(clean, "pl"), timeout(maxMs)]);
    return { texts: { ...fallback, ...out }, translated: true };
  } catch (e) {
    console.warn("[panel] translation skipped:", (e as Error).message.slice(0, 160));
    return { texts: fallback, translated: false };
  }
}
