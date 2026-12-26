/**
 * The chat's open line: GET -> text/event-stream. Open it when the chat opens
 * and keep it open; the user sends nothing. A `message` event is something
 * Noviz AI says by itself: a report ERPNext has finished preparing for an
 * earlier question (conversationId, reply, html, document, as an answer).
 * Send can_wait with your questions (lib/noviz/gateway.ts does) only while
 * your page keeps this line open.
 */
import { NextResponse } from "next/server";
import { NovizError, novizEvents } from "@/lib/noviz/gateway";
import { currentNovizUser } from "@/lib/currentUser"; // yours: your session + the key you assigned

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await currentNovizUser();
  if (!user) return NextResponse.json({ error: "Not signed in, or no ERPNext access set up" }, { status: 401 });
  try {
    const upstream = await novizEvents(user, request.signal);
    return new Response(upstream.body as unknown as ReadableStream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
        "Content-Encoding": "none",
      },
    });
  } catch (e) {
    if (e instanceof NovizError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    throw e;
  }
}
