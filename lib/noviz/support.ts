/**
 * Support tickets, through Noviz AI's chat gateway, as the logged-in user.
 * Server only. The gateway reads the user from their ERPNext session and files
 * the ticket under your company; your app never says who the user is.
 *
 *   raise: subject + description, then pictures one by one (PNG, JPEG or WebP, 5 MB each, 5 per ticket)
 *   read:  the user's own tickets, their status (open, in_progress, resolved) and Noviz support's solution
 */
import "server-only";
import { gatewayRequest, NovizError, NovizUser } from "./gateway";

export type TicketStatus = "open" | "in_progress" | "resolved";

export interface SupportTicket {
  id: string;
  number: number;
  subject: string;
  description: string;
  status: TicketStatus;
  solution: string | null;
  userName: string;
  createdAt: string;
  updatedAt: string;
  attachmentCount: number;
  attachments?: { id: string; contentType: string; size: number; createdAt: string }[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function ticketPath(id: string) {
  if (!UUID.test(id)) throw new NovizError(404, "not_found", "No such ticket.");
  return `/v1/support/tickets/${id}`;
}

async function json(responsePromise: ReturnType<typeof gatewayRequest>) {
  const response = await responsePromise;
  const body: any = await response.json().catch(() => ({}));
  if (!response.ok) throw new NovizError(response.status, body.error?.code || "error", body.error?.message || `Noviz AI answered ${response.status}`);
  return body;
}

export async function listTickets(user: NovizUser): Promise<SupportTicket[]> {
  return (await json(gatewayRequest(user, "/v1/support/tickets"))).tickets;
}

export async function raiseTicket(user: NovizUser, subject: string, description: string): Promise<SupportTicket> {
  return (await json(gatewayRequest(user, "/v1/support/tickets", { method: "POST", json: { subject, description } }))).ticket;
}

export async function getTicket(user: NovizUser, id: string): Promise<SupportTicket> {
  return (await json(gatewayRequest(user, ticketPath(id)))).ticket;
}

export async function addPicture(user: NovizUser, id: string, bytes: Uint8Array, contentType: string) {
  return (await json(gatewayRequest(user, `${ticketPath(id)}/attachments`, { method: "POST", body: bytes, contentType }))).attachment;
}

/** The picture's bytes and type, for the user who raised the ticket. */
export async function picture(user: NovizUser, id: string, attachmentId: string): Promise<{ bytes: ArrayBuffer; contentType: string }> {
  if (!UUID.test(attachmentId)) throw new NovizError(404, "not_found", "No such picture.");
  const response = await gatewayRequest(user, `${ticketPath(id)}/attachments/${attachmentId}`);
  if (!response.ok) {
    const body: any = await response.json().catch(() => ({}));
    throw new NovizError(response.status, body.error?.code || "error", body.error?.message || `Noviz AI answered ${response.status}`);
  }
  return { bytes: await response.arrayBuffer(), contentType: response.headers.get("content-type") || "application/octet-stream" };
}
