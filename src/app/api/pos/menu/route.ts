import { db } from "@/lib/db";
import { byOrder } from "@/lib/menu";
import { applyIncoming, posError, posGuard, posJson, posLog, posRead, resolveMenuChanges } from "@/lib/pos";
import type { PosEvent } from "@/lib/types";

export const dynamic = "force-dynamic";

/** GET /api/pos/menu — categories and items with ids, Polish names, prices in grosze, availability. */
export async function GET(request: Request) {
  const g = await posGuard(request);
  if (g instanceof Response) return g;
  const [categories, items] = await Promise.all([db.list("categories"), db.list("items")]);
  await posRead("read.menu");
  return posJson({
    categories: categories.sort(byOrder).map((c) => ({ id: c.id, name: c.name.pl ?? c.slug, order: c.order, hidden: !!c.hidden })),
    items: items.sort(byOrder).map((i) => ({
      id: i.id,
      categoryId: i.categoryId,
      name: i.name.pl ?? i.id,
      price: i.price,
      variants: (i.variants ?? []).map((v) => ({ id: v.id, name: v.label.pl ?? v.id, price: v.price })),
      available: i.available,
      orderable: i.orderable,
      updatedAt: i.updatedAt,
    })),
  });
}

/**
 * POST /api/pos/menu { changes: [{ itemId | name, variantId?, available?, price? }] }
 * With `requireConfirm` (or when a price moves by more than half) the changes become ONE pending
 * event the owner confirms in the panel or on Telegram; otherwise they are applied at once.
 */
export async function POST(request: Request) {
  const g = await posGuard(request);
  if (g instanceof Response) return g;
  const input = (g.body as { changes?: unknown } | undefined)?.changes;
  if (!Array.isArray(input) || !input.length) return posError(400, "bad_request", "Oczekujemy { changes: [{ itemId | name, available?, price? }] }.");
  const { changes, skipped, summary, risky } = await resolveMenuChanges(input);
  if (!changes.length) {
    await posLog("menu.update", g.body, "rejected", { note: skipped.map((s) => `#${s.index}: ${s.reason}`).join("; ").slice(0, 400) });
    return posError(422, "no_valid_changes", "Żadna z przesłanych zmian nie dała się zastosować.", { skipped });
  }
  const { pos } = g.settings.integrations;
  const note = skipped.length ? `pominięto ${skipped.length}: ${skipped.map((s) => `#${s.index} ${s.reason}`).join("; ")}`.slice(0, 400) : undefined;

  if (pos.requireConfirm || risky) {
    const event = await posLog("menu.update", { changes }, "pending", { summary, note: risky && !pos.requireConfirm ? "duża zmiana ceny — wymaga potwierdzenia" : note });
    const { notifyAdmins, esc } = await import("@/lib/bot/telegram");
    await notifyAdmins(`🖥 <b>Kasa prosi o zmianę w menu</b>\n${esc(summary)}${risky ? "\n⚠️ Cena zmienia się o ponad połowę." : ""}`, [
      [
        { text: "✅ Zastosuj", data: `p:${event.id}:ok` },
        { text: "❌ Odrzuć", data: `p:${event.id}:no` },
      ],
    ]).catch((e) => console.error("[pos] notify", e));
    return posJson({ ok: true, status: "pending", eventId: event.id, summary, skipped }, 202);
  }

  const event: PosEvent = { id: "", at: new Date().toISOString(), direction: "in", type: "menu.update", payload: { changes }, status: "applied", summary };
  const applied = await applyIncoming(event);
  await posLog("menu.update", { changes }, "error" in applied ? "failed" : "applied", { summary, note: "error" in applied ? applied.error : note });
  if ("error" in applied) return posError(409, "not_applied", applied.error, { skipped });
  return posJson({ ok: true, status: "applied", summary, skipped });
}
