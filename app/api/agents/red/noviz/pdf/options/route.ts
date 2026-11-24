/** The print formats to choose from before "Download PDF" of one document: GET ?doctype=. */
import { NextResponse } from "next/server";
import { novizPrintOptions, NovizError } from "@/lib/noviz/gateway";
import { currentNovizUser } from "@/lib/currentUser"; // yours: your session + the key you assigned

export const runtime = "nodejs";

export async function GET(request: Request) {
  const user = await currentNovizUser();
  if (!user) return NextResponse.json({ error: "Not signed in, or no ERPNext access set up" }, { status: 401 });
  const doctype = new URL(request.url).searchParams.get("doctype");
  if (!doctype) return NextResponse.json({ error: "doctype is required" }, { status: 400 });
  try {
    return NextResponse.json(await novizPrintOptions(user, doctype));
  } catch (e) {
    if (e instanceof NovizError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    throw e;
  }
}
