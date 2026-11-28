/** A picture for the user's ticket: POST with the picture as the body (PNG, JPEG or WebP, 5 MB at most). */
import { NextResponse } from "next/server";
import { NovizError } from "@/lib/noviz/gateway";
import { addPicture } from "@/lib/noviz/support";
import { currentNovizUser } from "@/lib/currentUser"; // yours: your session

export const runtime = "nodejs";

const TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentNovizUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const type = (request.headers.get("content-type") || "").split(";")[0].trim();
  if (!TYPES.includes(type)) return NextResponse.json({ error: "Only pictures can be attached (PNG, JPEG or WebP)." }, { status: 400 });
  if (Number(request.headers.get("content-length") || 0) > MAX_BYTES) return NextResponse.json({ error: "The picture is too large (5 MB at most)." }, { status: 413 });
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_BYTES) return NextResponse.json({ error: "The picture is empty or too large (5 MB at most)." }, { status: 400 });
  try {
    return NextResponse.json({ attachment: await addPicture(user, (await params).id, bytes, type) }, { status: 201 });
  } catch (e) {
    if (e instanceof NovizError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    throw e;
  }
}
