import { z } from "zod";
import { addReviewContact } from "@/lib/reviews";

const Body = z.object({ token: z.string().min(8).max(64), contact: z.string().min(5).max(300) });

/** The guest who just sent a review adds a phone / e-mail so the owner can get back to them. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "contact" }, { status: 400 });
  const out = await addReviewContact(id, parsed.data.token, parsed.data.contact);
  if ("error" in out) return Response.json({ error: out.error }, { status: out.error === "contact" ? 400 : 404 });
  return Response.json({ ok: true });
}
