import { isAdmin } from "@/lib/auth";
import { execute, hasAiKey, interpret, notePlan, promptFor, propose, remember, savePlan, takePlan, think, undo, type Thought } from "@/lib/bot/agent";
import { isDev } from "@/lib/bot/guard";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/** The simulator's own conversation: its memory, plans and undo live next to the Telegram chats'. */
const CHAT = "panel";

type Body = { text?: unknown; raw?: unknown; photo?: unknown; dry?: unknown; apply?: unknown; cancel?: unknown; undo?: unknown };

/**
 * The assistant without Telegram — used by the simulator on /admin/connect (admin session required).
 *
 *   { text }           what the owner would say → { reply, lines, problems, actions, planId }
 *   { apply: planId }  the ✅ button            → { notes, failed, undoId }
 *   { cancel: planId } the ❌ button
 *   { undo: true }     /cofnij                  → { text }
 *   { raw: { reply, actions }, photo? }  development only: skip the model and check / plan
 *                      hand-written actions (how the validator and the appliers are tested offline);
 *                      `photo` is the URL an attached picture would have for `item.photo`
 *   { text, dry: true }  development only: return the prompt that would go to the model, without asking it
 *
 * Nothing changes before `apply`, also for the operations the Telegram bot carries out at once.
 */
export async function POST(req: Request) {
  if (!(await isAdmin())) return Response.json({ ok: false, error: "Zaloguj się do panelu." }, { status: 401 });
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return Response.json({ ok: false, error: "Nieczytelne zapytanie." }, { status: 400 });
  }

  try {
    if (typeof body.apply === "string") {
      const plan = await takePlan(body.apply);
      if (!plan || plan.chat !== CHAT) return Response.json({ ok: false, error: "Ten plan wygasł — wpisz polecenie jeszcze raz." });
      const done = await execute(plan.actions, { chat: CHAT, by: "panel", lines: plan.lines, photo: plan.photo });
      await notePlan(CHAT, "applied");
      return Response.json({ ok: true, applied: plan.actions.length - done.failed, ...done });
    }
    if (typeof body.cancel === "string") {
      await takePlan(body.cancel);
      await notePlan(CHAT, "cancelled");
      return Response.json({ ok: true });
    }
    if (body.undo) return Response.json({ ok: true, text: await undo(CHAT, typeof body.undo === "string" ? body.undo : undefined) });

    let thought: Thought;
    let said: string;
    if (body.raw !== undefined) {
      if (!isDev()) return Response.json({ ok: false, error: "Tryb „raw” działa tylko lokalnie." }, { status: 403 });
      thought = interpret(typeof body.raw === "string" ? JSON.parse(body.raw) : body.raw, "raw");
      said = "(raw)";
    } else {
      said = typeof body.text === "string" ? body.text.trim().slice(0, 2000) : "";
      if (!said) return Response.json({ ok: false, error: "Wpisz, co mam zrobić." }, { status: 400 });
      if (body.dry && isDev()) return Response.json({ ok: true, ...(await promptFor(said, CHAT, { photo: Boolean(body.photo) })) });
      try {
        thought = await think(said, CHAT);
      } catch (e) {
        console.error("[simulate] think", (e as Error).message);
        return Response.json({
          ok: false,
          error: hasAiKey() ? "AI teraz nie odpowiada. Spróbuj za chwilę." : "Nie ma jeszcze klucza AI, więc asystent nie rozumie poleceń pisanych własnymi słowami. Dodaj GROQ_API_KEY (darmowy, console.groq.com) i spróbuj ponownie.",
        });
      }
    }

    const p = await propose(thought);
    const photo = body.raw !== undefined && typeof body.photo === "string" ? body.photo.slice(0, 500) : undefined;
    const plan = p.actions.length ? await savePlan({ chat: CHAT, actions: p.actions, lines: p.lines, reply: p.reply, photo }) : null;
    if (body.raw === undefined) await remember(CHAT, said, p.reply, p.actions, plan ? "waiting" : undefined);
    return Response.json({ ok: true, reply: p.reply, lines: p.lines, problems: p.problems, actions: p.actions, instant: p.instant, by: p.by, planId: plan?.id ?? null });
  } catch (e) {
    console.error("[simulate]", e);
    return Response.json({ ok: false, error: `Coś poszło nie tak: ${String((e as Error).message ?? e).slice(0, 300)}` }, { status: 500 });
  }
}
