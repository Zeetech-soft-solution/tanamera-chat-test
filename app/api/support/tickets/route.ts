/**
 * Support tickets of the logged-in user.
 *   GET  -> { tickets }
 *   POST { subject, description } -> { ticket }   (then add pictures with POST [id]/attachments)
 */
import { NextResponse } from "next/server";
import { NovizError } from "@/lib/noviz/gateway";
import { listTickets, raiseTicket } from "@/lib/noviz/support";
import { currentNovizUser } from "@/lib/currentUser"; // yours: your session

export const runtime = "nodejs";

export async function GET() {
  const user = await currentNovizUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  try {
    return NextResponse.json({ tickets: await listTickets(user) });
  } catch (e) {
    if (e instanceof NovizError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    throw e;
  }
}

export async function POST(request: Request) {
  const user = await currentNovizUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const body: any = await request.json().catch(() => null);
  const subject = typeof body?.subject === "string" ? body.subject.trim() : "";
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  if (!subject || !description) return NextResponse.json({ error: "Subject and description are required." }, { status: 400 });
  try {
    return NextResponse.json({ ticket: await raiseTicket(user, subject, description) }, { status: 201 });
  } catch (e) {
    if (e instanceof NovizError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    throw e;
  }
}
