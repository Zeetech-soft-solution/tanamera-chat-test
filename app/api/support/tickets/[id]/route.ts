/** One support ticket of the logged-in user: GET -> { ticket } with its status, solution and pictures' ids. */
import { NextResponse } from "next/server";
import { NovizError } from "@/lib/noviz/gateway";
import { getTicket } from "@/lib/noviz/support";
import { currentNovizUser } from "@/lib/currentUser"; // yours: your session

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentNovizUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  try {
    return NextResponse.json({ ticket: await getTicket(user, (await params).id) });
  } catch (e) {
    if (e instanceof NovizError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    throw e;
  }
}
