"use client";
/**
 * Noviz AI's rendered result (tables, cards, charts, next steps) inside your
 * chat's assistant message. Put it under the message text your chat already
 * renders (message.content is markdown):
 *
 *   <YourMarkdown>{message.content}</YourMarkdown>
 *   {message.html && (
 *     <NovizAnswer
 *       html={message.html}
 *       onAsk={(text, hidden) => sendToNoviz(text, { hidden })}
 *       onNextPage={(tool, args) => showNextPage(tool, args)}
 *     />
 *   )}
 *
 * - onAsk: a record ID or a suggested next step was clicked; send its
 *   question as the next chat message (hidden: do not show it as the user's).
 * - onNextPage: "Show me more"; POST /api/agents/red/noviz/next-page.
 * - pdfRoute: your route that returns a report's PDF (app/api/agents/red/noviz/pdf).
 * - documentPdfRoute: your route that returns one document's PDF
 *   (app/api/agents/red/noviz/pdf/document).
 * - erpBaseUrl: other ERPNext links in results open there (empty hides them).
 */
import { useEffect, useMemo, useRef } from "react";
import "./noviz-chat.css";
import "./noviz-answer.css";

// The relay's "Download PDF" links: a report (its spec rides in the query
// string) and one document (doctype + name in the query string).
const NOVIZ_PDF_PATH = "/api/method/noviz_ai.api.generate_report_pdf";
const DOCUMENT_PDF_PATH = "/api/method/frappe.utils.print_format.download_pdf";

// Charts carry a few fixed light colours; mapped to the dark style.
const DARK: Record<string, string> = {
  "#1B1E1C": "#e8e8e8", "#6B7268": "#c4c4c4", "#9BA098": "#9a9a9a",
  "#F5F6F3": "#3a3a3a", "#FFFFFF": "#2a2a2a", "#E3E4DF": "#333333",
};

type PrintOptions = { formats: string[]; defaultFormat: string; selected: string; letterheads: string[] };

// One read per document type while the page is open; a download changes the
// user's last format, so that document type is read again next time.
const printOptionsRead = new Map<string, Promise<PrintOptions | null>>();

/**
 * The print choice before a document's "Download PDF", as ERPNext's print
 * view offers it: its print formats (ERPNext's default first, the user's last
 * one preselected) and, when the ERP has letter heads, the letter head (the
 * document's own unless another is picked). Nothing to choose: the button
 * alone, as before. The choice rides on the download link (format, letterhead).
 */
function addPrintChoice(link: HTMLAnchorElement, route: string) {
  const doctype = new URL(link.href, window.location.origin).searchParams.get("doctype");
  if (!doctype) return;
  if (!printOptionsRead.has(doctype)) {
    printOptionsRead.set(doctype, fetch(`${route}?${new URLSearchParams({ doctype })}`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  }
  printOptionsRead.get(doctype)!.then((options) => {
    if (!options || !link.isConnected || link.closest(".nz-print")) return;
    if (options.formats.length <= 1 && !options.letterheads.length) return;
    // One card: the choices and the Download button together, apart from the answer's other buttons.
    const card = document.createElement("div");
    card.className = "nz-print";
    const title = document.createElement("div");
    title.className = "nz-print-title";
    title.textContent = "Print";
    card.appendChild(title);
    const select = (name: string, label: string, items: [string, string][], selected: string) => {
      const row = document.createElement("label");
      row.className = "nz-print-row";
      const caption = document.createElement("span");
      caption.textContent = label;
      const el = document.createElement("select");
      el.name = name;
      for (const [value, text] of items) el.add(new Option(text, value, false, value === selected));
      el.addEventListener("change", update);
      row.append(caption, el);
      card.appendChild(row);
      return el;
    };
    const format = options.formats.length > 1
      ? select("format", "Format", options.formats.map((f) => [f, f === options.defaultFormat ? `${f} (default)` : f]), options.selected)
      : null;
    const letterhead = options.letterheads.length
      ? select("letterhead", "Letter head", [["", "Document's letter head"], ...options.letterheads.map((l): [string, string] => [l, l])], "")
      : null;
    function update() {
      const url = new URL(link.href, window.location.origin);
      if (format) url.searchParams.set("format", format.value);
      if (letterhead?.value) url.searchParams.set("letterhead", letterhead.value);
      else url.searchParams.delete("letterhead");
      link.href = url.pathname + url.search;
    }
    update();
    link.addEventListener("click", () => printOptionsRead.delete(doctype));
    link.before(card);
    const actions = document.createElement("div");
    actions.className = "nz-print-actions";
    actions.appendChild(link);
    card.appendChild(actions);
  });
}

export function NovizAnswer(props: {
  html: string;
  onAsk: (text: string, hidden: boolean) => void;
  onNextPage: (tool: string, args: Record<string, unknown>) => void;
  pdfRoute?: string;
  documentPdfRoute?: string;
  printOptionsRoute?: string;
  erpBaseUrl?: string;
}) {
  const {
    html, onAsk, onNextPage, pdfRoute = "/api/agents/red/noviz/pdf", documentPdfRoute = "/api/agents/red/noviz/pdf/document",
    printOptionsRoute = "/api/agents/red/noviz/pdf/options", erpBaseUrl = "",
  } = props;
  const ref = useRef<HTMLDivElement>(null);
  const themed = useMemo(() => html.replace(/#1B1E1C|#6B7268|#9BA098|#F5F6F3|#FFFFFF|#E3E4DF/gi, (c) => DARK[c.toUpperCase()]), [html]);

  // "Download PDF" goes to your own routes (the gateway gets the PDF); other
  // ERPNext paths ("/api/method/...") open on your ERPNext, or are hidden.
  // Runs after every render: when your chat page re-renders, the result's html
  // can be put back as it came, so its links are set again. A link already set
  // is marked (data-nz-link) and left alone.
  useEffect(() => {
    ref.current?.querySelectorAll<HTMLAnchorElement>('a[href^="/"]:not([data-nz-link])').forEach((a) => {
      a.dataset.nzLink = "1";
      const href = a.getAttribute("href") || "";
      if (href.startsWith(NOVIZ_PDF_PATH)) {
        a.href = pdfRoute + href.slice(NOVIZ_PDF_PATH.length);
        a.removeAttribute("target");
      } else if (href.startsWith(DOCUMENT_PDF_PATH)) {
        a.href = documentPdfRoute + href.slice(DOCUMENT_PDF_PATH.length);
        a.removeAttribute("target");
        addPrintChoice(a, printOptionsRoute);
      } else if (erpBaseUrl) {
        a.href = erpBaseUrl + a.getAttribute("href");
        a.target = "_blank";
        a.rel = "noopener";
      } else a.remove();
    });
  });

  function onClick(e: React.MouseEvent) {
    const target = e.target as HTMLElement;
    const more = target.closest<HTMLElement>(".erp-agent-next-page[data-query]");
    if (more) {
      e.preventDefault();
      try {
        const q = JSON.parse(more.dataset.query || "{}");
        return onNextPage(q.tool, q.args || {});
      } catch {
        return onAsk(more.dataset.action || "Show me more", true);
      }
    }
    const step = target.closest<HTMLElement>("button[data-action]");
    if (step) {
      e.preventDefault();
      onAsk(step.dataset.action || "", step.dataset.hidden === "1");
    }
  }

  // The html is Noviz AI's own rendered result for this user's question.
  return <div ref={ref} className="nz-root nz-result" onClick={onClick} dangerouslySetInnerHTML={{ __html: themed }} />;
}
