# tanamera-chat-test

A small Next.js chat that uses Noviz AI through the **Tanamera chat gateway**. It is our
test site, and the template for adding Noviz AI to Tanamera's own chat (Next.js App
Router, same request as their agent routes: `POST { message, conversationId }`).

## Combined files: check the `noviz-sample-combined/` folder

To view the whole integration combined in one folder, open
**[`noviz-sample-combined/`](noviz-sample-combined/)**. It does the same as this project in
four files:

| File | What it is |
|---|---|
| [`route.ts`](noviz-sample-combined/route.ts) | Every route in one file (chat, stream, show more, menu, report PDF, document PDF), one commented section each |
| [`Noviz.tsx`](noviz-sample-combined/Noviz.tsx) | Everything the browser needs: stream reader, steps, answer |
| [`noviz.css`](noviz-sample-combined/noviz.css) | Your colours |
| [`noviz-chat.css`](noviz-sample-combined/noviz-chat.css) | Noviz AI's shared result styles |

Step-by-step guide: **[`noviz-sample-combined/README.md`](noviz-sample-combined/README.md)**.

The rest of this README describes the project with separate route folders (the test site).

## What goes into your chat

| File | What it is | You change |
|---|---|---|
| `lib/noviz/gateway.ts` | Calls the gateway from your server (the tenant key and the user's ERPNext session never reach the browser); continues long answers | nothing |
| `app/api/agents/red/noviz/route.ts` | Noviz AI as one of your agents: `POST { message, conversationId }` → an assistant message in your message shape, plus `html` | nothing |
| `app/api/agents/red/noviz/stream/route.ts` | The same agent answered as a stream: the steps while Noviz AI works, then the answer (see "Steps while it works") | nothing |
| `components/noviz/NovizSteps.tsx` + `noviz-steps.css` | "Working… 3.1s" with the current step, then "Worked 9.4s · 5 steps ▾" above the reply | the colours, to your theme |
| `app/api/agents/red/noviz/next-page/route.ts` | "Show me more" under a result | nothing |
| `app/api/agents/red/noviz/menu/route.ts` | The + menu items (My work, Mail). An item with `query` runs through the next-page route without the AI (see `app/chat/page.tsx`); one with `prompt` is sent as a question | nothing |
| `app/api/agents/red/noviz/companies/route.ts` | The company selection: the companies the user may work in and the one to start in (see "Company") | nothing |
| `app/api/agents/red/noviz/pdf/route.ts` | "Download PDF" under an answer (the gateway builds it from your ERPNext) | nothing |
| `app/api/agents/red/noviz/pdf/document/route.ts` | "Download PDF" of one document (a quotation, an invoice): ERPNext's own print, through the gateway, in the chosen format and letter head | nothing |
| `app/api/agents/red/noviz/pdf/options/route.ts` | The print choice for a document type: its print formats (ERPNext's default first, the user's last one preselected) and letter heads (see "Print") | nothing |
| `components/noviz/NovizAnswer.tsx` | Shows Noviz AI's tables, cards and charts under the message text; record IDs and next steps ask their follow-up | nothing |
| `components/noviz/noviz-chat.css` | Noviz AI's result styles | never (same copy as every Noviz app) |
| `components/noviz/noviz-answer.css` | Those results in your dark style | the colours, to your theme |
| `lib/noviz/support.ts` + `app/api/support/*` + `app/support/page.tsx` | Support tickets: the user raises a ticket (subject, description, pictures) and follows its status and Noviz support's solution (see "Support tickets") | the page, to your design |
| `lib/currentUser.ts` | **The one function you replace**: return the signed-in chat user and the ERPNext session of their login | yes |
| `app/login`, `app/api/auth/*`, `middleware.ts`, `components/AppNav.tsx` | This test site's own login (ERPNext user name and password, through the gateway), logout and menu | your chat has its own |

You manage your users and their sessions. `currentNovizUser()` returns who is chatting and
their ERPNext access, one of the two; Noviz AI stores none of it:

```ts
return { chatUser, erpSessionId };   // the user's ERPNext login session (novizLogin)
```

This test site logs the user in with their ERPNext user name and password
(`novizLogin` -> gateway `POST /v1/auth/login` -> ERPNext `POST /api/method/login`) and keeps
the session in an HttpOnly cookie until ERPNext ends it; Logout calls `novizLogout`.

In your chat page, under an assistant message:

```tsx
<YourMarkdown>{message.content}</YourMarkdown>
{message.html && (
  <NovizAnswer html={message.html} onAsk={(text, hidden) => send(text, { hidden })}
               onNextPage={(tool, args) => nextPage(tool, args)} erpBaseUrl={ERP_URL} />
)}
```

## Settings (`.env`)

```
NOVIZ_GATEWAY_URL=https://tanamera-gateway.noviz.in
NOVIZ_TENANT_KEY=tnt_...
NEXT_PUBLIC_ERP_BASE_URL=https://your-erpnext   # other ERPNext links in results open there
```

## The gateway call (`lib/noviz/gateway.ts`)

Server to server, every request:

```
POST https://tanamera-gateway.noviz.in/v1/chat
Authorization: Bearer tnt_<Noviz AI tenant key>
X-Chat-User: <your chat user id>
X-ERP-Session: <the user's ERPNext session id>
Content-Type: application/json

{ "message": "How many open sales orders?", "conversationId": "c1", "company": "Tanamera Kopi Indonesia", "can_continue": true }
```

Answer: `{ conversationId, status: "final", turnId, reply, html, document }` (`reply` is
markdown, `html` goes to `NovizAnswer`), or `{ status: "working", turnId }`: call
`/v1/chat/continue` until final. Errors: `{ error: { code, message } }`.

## Company

A user works in one company at a time. The chat shows a selection of the companies that
user may work in, and every answer is for the selected one.

```
GET https://tanamera-gateway.noviz.in/v1/chat/companies      (same three headers)

{ "companies": ["Tanamera Holding", "Tanamera Kopi Indonesia", "Tanamera Mitra Sentosa"],
  "selected": "Tanamera Kopi Indonesia" }
```

- `companies`: the companies ERPNext lets this user see (its own permissions), by name.
  One entry: show it as plain text, no selection needed.
- `selected`: the company the chat starts in (the site's default company when the user
  may work in it, else the first of `companies`).
- Send the selected company as `"company": "<name>"` in the body of `/v1/chat`,
  `/v1/chat/stream` and `/v1/chat/next-page`, and as the header `X-Company: <name>`
  (URL-encoded) with `/v1/chat/scan`.
- Lists, totals, reports and PDFs are then of that company only, and a new document is
  created in it. Records shared by every company (customers, items) are not narrowed.
- Left out, or a company the user may not work in: the answer is for `selected`.
- There is no "all companies". When the user changes the company, start a new
  conversation (a new `conversationId`): the earlier answers were for the other company.

In the template: `novizCompanies()` in `lib/noviz/gateway.ts`, the route
`app/api/agents/red/noviz/companies/route.ts`, and the selection in the header of
`app/page.tsx` (it remembers the last choice in the browser).

## Print

A document's answer (one purchase order, one invoice) has a **Download PDF** link. When that
document type has more than one print format (or the ERP has letter heads), `NovizAnswer`
shows a **Print** card under the answer, as ERPNext's own print view offers it:

```
┌ PRINT ─────────────────────────────────────────┐
│ Format       [ Purchase Order V2 (default) ▾ ] │
│ Letter head  [ Document's letter head      ▾ ] │  ← only when the ERP has letter heads
│                               [ Download PDF ] │
└────────────────────────────────────────────────┘
```

1. `GET /api/agents/red/noviz/pdf/options?doctype=Purchase Order` (gateway `GET /v1/chat/print-options`):
   ```json
   { "doctype": "Purchase Order",
     "formats": ["Purchase Order V2", "Standard", "Purchase Order", "Purchase Order TMS"],
     "defaultFormat": "Purchase Order V2", "selected": "Purchase Order TMS", "letterheads": [] }
   ```
   `selected` is the format the user last downloaded for this document type, else ERPNext's default.
2. The download link gets `&format=…` (and `&letterhead=…` when one is picked):
   `GET /api/agents/red/noviz/pdf/document?doctype=Purchase Order&name=PO-001&format=Purchase Order TMS`
   (gateway `GET /v1/chat/document-pdf`). The PDF is ERPNext's own, as the user; the format is kept
   as the user's last one, so it is preselected next time on any device.
3. Nothing to choose (one format, no letter heads): the plain Download PDF button, as before.

An ERPNext report's PDF (Profit and Loss Statement, ...) gets the same card with **Orientation**
(Landscape / Portrait, in the report's `spec`).

## What Noviz AI says by itself (the open line)

A long report (a year's profit and loss) is prepared by ERPNext in its background. The question is
answered at once ("being prepared") and the report arrives by itself when it is ready:

1. When the chat opens, open `GET /v1/chat/events` (same headers) and keep it open; open it again
   when it drops. In this app: `app/api/agents/red/noviz/events/route.ts` and `app/chat/page.tsx`.
2. Send `can_wait: true` with `/v1/chat`, `/v1/chat/stream` and `/v1/chat/next-page`. Without it
   everything works as before: the report is run while the user waits.
3. A `message` event is the finished report: `{ conversationId, reply, html, document, report }`,
   shown like any answer in that conversation. One that finished while the chat was closed arrives
   when the line is opened again.

## Steps while it works (stream)

`POST /v1/chat/stream` takes the same headers and `{ message, conversationId, company }` and answers
`text/event-stream` (Server-Sent Events). The stream stays open until the answer is final
(no `working` / continue):

```
event: step
data: {"id":1,"label":"Understanding your question","status":"running"}

event: step
data: {"id":1,"label":"Understanding your question","status":"done","ms":1840}

event: step
data: {"id":2,"label":"Looking up Sales Invoice list","status":"running"}
...
event: answer
data: {"conversationId":"c1","status":"final","turnId":"…","reply":"…","html":"…","document":null}
```

- `step`: `{ id, label, status: "running" | "done" | "error", ms }`; a later event for the
  same `id` replaces the earlier one. `error` means ERPNext refused that call (the AI reads
  the refusal and carries on).
- `answer`: exactly the `/v1/chat` answer. `error`: `{ error: { code, message } }`, last event.
- Lines starting with `:` only keep the connection open; skip them.

Your route passes the stream to the browser as it is (`stream/route.ts`); the page reads it
with `fetch` + `response.body.getReader()` (`readEvents` in `app/page.tsx`) and shows
`<NovizSteps>`. Behind nginx, keep `proxy_buffering` off for this route (the responses
carry `X-Accel-Buffering: no`).

## Support tickets

A user raises a ticket for Noviz support from your app: a subject, a description and up to
three pictures (screenshots). They follow its status and read the solution there. Your company
admins see all of your company's tickets in the company admin page (Support tickets tab).

Send the same headers as every gateway call. The user's ERPNext session is all the proof needed:

```
Authorization: Bearer tnt_<Noviz AI tenant key>
X-Chat-User: <your chat user id>
X-ERP-Session: <the user's ERPNext session id>
```

The gateway asks ERPNext who the session belongs to. The ticket is filed for that ERPNext user
under your company. Your app never sends the user or the company, and a `userId` or `companyId`
in the body is ignored. A user sees only their own tickets.

| Call | Body | Answer |
|---|---|---|
| `POST /v1/support/tickets` | JSON `{ "subject": "…", "description": "…" }` (200 and 10,000 characters at most) | `201 { ticket }` |
| `POST /v1/support/tickets/{id}/attachments` | the picture itself, `Content-Type: image/png`, `image/jpeg` or `image/webp` (5 MB at most) | `201 { attachment: { id, contentType, size, createdAt } }` |
| `GET /v1/support/tickets` | | `{ tickets: [ticket, …] }`, the newest first |
| `GET /v1/support/tickets/{id}` | | `{ ticket }` with `attachments` |
| `GET /v1/support/tickets/{id}/attachments/{attachmentId}` | | the picture (its own type) |

```json
{ "ticket": {
    "id": "4a29153b-…", "number": 1,
    "subject": "Wrong total on an invoice", "description": "…",
    "status": "open", "solution": null,
    "userName": "Test User", "attachmentCount": 2,
    "attachments": [ { "id": "91fb94e7-…", "contentType": "image/png", "size": 35352, "createdAt": "…" } ],
    "createdAt": "2026-11-28T16:09:57.483Z", "updatedAt": "…" } }
```

**Raising a ticket with pictures** is two steps:

1. `POST /v1/support/tickets` with the subject and description. Keep the `id` from the answer.
2. For each picture, one `POST /v1/support/tickets/{id}/attachments` with the picture's bytes as the
   body. Do not use form data or base64. Send the pictures one after the other.

- `status`: `open` → `in_progress` → `resolved`. Noviz support sets it in its own console and writes
  the `solution`. Read the tickets again to show changes; there is no push.
- Show `subject`, `description` and `solution` as plain text, never as HTML.
- A picture is recognised from its own bytes. A file that is not really a PNG, JPEG or WebP is refused.
- Limits: 3 pictures per ticket and 10 new tickets per user per hour.
- Errors: `{ error: { code, message } }` with the support service's message. The codes are
  `not_found`, `invalid_file`, `rate_limited`, `support_refused`, `support_unavailable` (503) and
  `support_not_available` (404, support is not switched on for this company). An ended ERPNext session
  answers 401 `erp_session_expired`, as for the chat: log the user in again.

In the template:

- `lib/noviz/support.ts` makes the calls (`raiseTicket`, `addPicture`, `listTickets`, `getTicket`,
  `picture`) through `gatewayRequest`, with the user from `currentNovizUser()`.
- `app/api/support/tickets/…` are your app's routes. The browser calls them, and they add the
  session on the server.
- `app/support/page.tsx` is the Support page: a form, then the list and one ticket with its
  pictures and solution.

The session ID and tenant key stay on your server. The browser only ever talks to your own routes.
Behind nginx, allow request bodies of 6 MB on the routes that take pictures (`client_max_body_size 6m`).

## Run the test chat

```
npm install
npm run build && npm start      # http://localhost:3000
```
