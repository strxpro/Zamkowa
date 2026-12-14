import { NextResponse } from "next/server";
import { answerChat, CHAT_TURNS, chatLimited, chatSchema } from "@/lib/chat";
import { underLimit, visitorKey } from "@/lib/reviews";

/** How many questions one visitor may send in ten minutes. */
const PER_TEN_MIN = 20;

/**
 * The guest chat. Nothing of the conversation is stored or logged: the browser sends the last
 * turns with every question and keeps them itself. A visitor over the limit gets a polite answer
 * with the phone number, not an error.
 * In development `x-chat-rules: 1` skips the model and answers from the keyword rules alone.
 */
export async function POST(req: Request) {
  const body: unknown = await req.json().catch(() => null);
  const parsed = chatSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const { locale, messages } = parsed.data;
  if (messages[messages.length - 1]?.role !== "user") return NextResponse.json({ error: "bad request" }, { status: 400 });

  const slot = Math.floor(Date.now() / 600_000);
  if (!(await underLimit(`rl:chat:${visitorKey(req.headers)}:${slot}`, PER_TEN_MIN))) {
    return NextResponse.json(await chatLimited(locale), { headers: { "cache-control": "no-store" } });
  }

  const rulesOnly = process.env.NODE_ENV !== "production" && req.headers.get("x-chat-rules") === "1";
  const reply = await answerChat({ locale, messages: messages.slice(-CHAT_TURNS) }, { rulesOnly });
  return NextResponse.json(reply, { headers: { "cache-control": "no-store" } });
}
