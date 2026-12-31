/** The matches of a form's link field while the user types: GET ?doctype=&text=. */
import { NextResponse } from "next/server";
import { novizLinkSearch, NovizError } from "@/lib/noviz/gateway";
import { currentNovizUser } from "@/lib/currentUser"; // yours: your session + the key you assigned

export const runtime = "nodejs";

export async function GET(request: Request) {
  const user = await currentNovizUser();
  if (!user) return NextResponse.json({ error: "Not signed in, or no ERPNext access set up" }, { status: 401 });
  const query = new URL(request.url).searchParams;
  const doctype = query.get("doctype");
  if (!doctype) return NextResponse.json({ error: "doctype is required" }, { status: 400 });
  try {
    return NextResponse.json(await novizLinkSearch(user, doctype, query.get("text") || ""));
  } catch (e) {
    if (e instanceof NovizError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    throw e;
  }
}
