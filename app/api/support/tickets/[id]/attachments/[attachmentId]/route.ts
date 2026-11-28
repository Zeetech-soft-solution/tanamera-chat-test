/** A picture of the user's ticket: GET -> the image. */
import { NextResponse } from "next/server";
import { NovizError } from "@/lib/noviz/gateway";
import { picture } from "@/lib/noviz/support";
import { currentNovizUser } from "@/lib/currentUser"; // yours: your session

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; attachmentId: string }> }) {
  const user = await currentNovizUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { id, attachmentId } = await params;
  try {
    const { bytes, contentType } = await picture(user, id, attachmentId);
    if (!["image/png", "image/jpeg", "image/webp"].includes(contentType)) return NextResponse.json({ error: "No such picture." }, { status: 404 });
    return new Response(bytes, {
      headers: { "Content-Type": contentType, "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    if (e instanceof NovizError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    throw e;
  }
}
