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
 * - linkSearchRoute: your route that finds records for a form's link field
 *   (app/api/agents/red/noviz/link-search).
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

type PrintRow = { name: string; label: string; items: [string, string][]; selected: string };

/**
 * One print card: its choices and the Download PDF button together, below
 * the answer's suggestion buttons (never inside their row, whose flex layout
 * stretched the button next to it). Each choice is set on the download link
 * as it changes (`apply`).
 */
function printCard(link: HTMLAnchorElement, rows: PrintRow[], apply: (url: URL, values: Record<string, string>) => void) {
  if (!link.isConnected || link.closest(".nz-print")) return;
  const card = document.createElement("div");
  card.className = "nz-print";
  const title = document.createElement("div");
  title.className = "nz-print-title";
  title.textContent = "Print";
  card.appendChild(title);
  const selects = rows.map((r) => {
    const row = document.createElement("label");
    row.className = "nz-print-row";
    const caption = document.createElement("span");
    caption.textContent = r.label;
    const el = document.createElement("select");
    el.name = r.name;
    for (const [value, text] of r.items) el.add(new Option(text, value, false, value === r.selected));
    el.addEventListener("change", update);
    row.append(caption, el);
    card.appendChild(row);
    return el;
  });
  function update() {
    const url = new URL(link.href, window.location.origin);
    apply(url, Object.fromEntries(selects.map((s) => [s.name, s.value])));
    link.href = url.pathname + url.search;
  }
  update();
  (link.closest(".erp-agent-next-steps") ?? link).after(card);
  const actions = document.createElement("div");
  actions.className = "nz-print-actions";
  actions.appendChild(link);
  card.appendChild(actions);
}

/**
 * A document's print card, as ERPNext's print view offers it: its print
 * formats (ERPNext's default first, the user's last one preselected) and, when
 * the ERP has letter heads, the letter head (the document's own unless another
 * is picked). Nothing to choose: the button alone, as before.
 */
function addPrintChoice(link: HTMLAnchorElement, route: string) {
  const doctype = new URL(link.href, window.location.origin).searchParams.get("doctype");
  if (!doctype) return;
  if (!printOptionsRead.has(doctype)) {
    printOptionsRead.set(doctype, fetch(`${route}?${new URLSearchParams({ doctype })}`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  }
  printOptionsRead.get(doctype)!.then((options) => {
    if (!options || (options.formats.length <= 1 && !options.letterheads.length)) return;
    const rows: PrintRow[] = [];
    if (options.formats.length > 1) {
      rows.push({ name: "format", label: "Format", items: options.formats.map((f) => [f, f === options.defaultFormat ? `${f} (default)` : f]), selected: options.selected });
    }
    if (options.letterheads.length) {
      rows.push({ name: "letterhead", label: "Letter head", items: [["", "Document's letter head"], ...options.letterheads.map((l): [string, string] => [l, l])], selected: "" });
    }
    link.addEventListener("click", () => printOptionsRead.delete(doctype));
    printCard(link, rows, (url, v) => {
      if (v.format) url.searchParams.set("format", v.format);
      if (v.letterhead) url.searchParams.set("letterhead", v.letterhead);
      else url.searchParams.delete("letterhead");
    });
  });
}

/**
 * An ERPNext report's print card (a standard report such as Profit and Loss
 * Statement, spec source "named_report"), as ERPNext's report print offers
 * it: the page orientation (a report has no print formats), preselected as
 * the answer planned it. It rides in the report's spec on the link.
 */
function addReportPrintChoice(link: HTMLAnchorElement) {
  const url = new URL(link.href, window.location.origin);
  let spec: any;
  try {
    spec = JSON.parse(url.searchParams.get("spec") || "");
  } catch {
    return;
  }
  // Only ERPNext's own reports; a PDF of the answer's own table keeps its plain button.
  if (!spec || typeof spec !== "object" || spec.source !== "named_report") return;
  const current = spec.orientation === "Portrait" ? "Portrait" : "Landscape";
  printCard(link, [{ name: "orientation", label: "Orientation", items: [["Landscape", "Landscape"], ["Portrait", "Portrait"]], selected: current }], (u, v) => {
    u.searchParams.set("spec", JSON.stringify({ ...spec, orientation: v.orientation }));
  });
}

export function NovizAnswer(props: {
  html: string;
  onAsk: (text: string, hidden: boolean) => void;
  onNextPage: (tool: string, args: Record<string, unknown>) => void;
  pdfRoute?: string;
  documentPdfRoute?: string;
  printOptionsRoute?: string;
  linkSearchRoute?: string;
  erpBaseUrl?: string;
}) {
  const {
    html, onAsk, onNextPage, pdfRoute = "/api/agents/red/noviz/pdf", documentPdfRoute = "/api/agents/red/noviz/pdf/document",
    printOptionsRoute = "/api/agents/red/noviz/pdf/options", linkSearchRoute = "/api/agents/red/noviz/link-search", erpBaseUrl = "",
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
        addReportPrintChoice(a);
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

  // A form's link field (data-link, or data-link-from: the field that names the record type) offers matching records.
  function onInput(e: React.FormEvent) {
    const input = (e.target as HTMLElement).closest<HTMLInputElement>(".nz-form input[data-link], .nz-form input[data-link-from]");
    if (input) searchLink(input, linkSearchRoute);
  }

  function onClick(e: React.MouseEvent) {
    const target = e.target as HTMLElement;
    const more = target.closest<HTMLElement>(".erp-agent-next-page[data-query]");
    if (more) {
      e.preventDefault();
      try {
        const q = JSON.parse(more.dataset.query || "{}");
        // A button of a form (Noviz AI's forms): its values go with the click.
        const form = more.closest<HTMLFormElement>("form.nz-form");
        return onNextPage(q.tool, form ? { ...(q.args || {}), values: formValues(form) } : q.args || {});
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
  return <div ref={ref} className="nz-root nz-result" onClick={onClick} onInput={onInput} onFocus={onInput} dangerouslySetInnerHTML={{ __html: themed }} />;
}

const searches = new WeakMap<HTMLInputElement, ReturnType<typeof setTimeout>>();
let linkLists = 0;
/** The matches while the user types, in the browser's own list. */
function searchLink(input: HTMLInputElement, route: string) {
  clearTimeout(searches.get(input));
  searches.set(input, setTimeout(async () => {
    let doctype = input.dataset.link;
    if (!doctype) {
      // The field that names the type: in the same line, else in the form.
      const parts = input.name.split(".");
      parts[parts.length - 1] = input.dataset.linkFrom || "";
      doctype = (input.form?.elements.namedItem(parts.join(".")) as HTMLInputElement | null)?.value;
    }
    if (!doctype) return;
    const text = input.value;
    const found = await fetch(`${route}?${new URLSearchParams({ doctype, text })}`).then((r) => (r.ok ? r.json() : { results: [] }), () => ({ results: [] }));
    if (input.value !== text || !input.isConnected) return;
    let list = input.list as HTMLElement | null;
    if (!list) {
      list = document.createElement("datalist");
      list.id = `noviz-link-${++linkLists}`;
      input.after(list);
      input.setAttribute("list", list.id);
      input.setAttribute("autocomplete", "off");
    }
    list.replaceChildren(...found.results.map((f: { value: string; label: string }) => Object.assign(document.createElement("option"), { value: f.value, label: f.label })));
  }, 200));
}

/**
 * A form's values (Noviz AI's forms): each named input; a line table's cells
 * are named "<table>.<row>.<column>" and become that table's rows.
 */
function formValues(form: HTMLFormElement): Record<string, unknown> {
  const values: Record<string, any> = {};
  form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("[name]").forEach((el) => {
    if (el.disabled) return;
    const value = el instanceof HTMLInputElement && el.type === "checkbox" ? (el.checked ? 1 : 0) : el.value;
    const parts = el.name.split(".");
    if (parts.length === 3) {
      const rows: Record<string, unknown>[] = (values[parts[0]] ||= []);
      (rows[Number(parts[1])] ||= {})[parts[2]] = value;
    } else values[el.name] = value;
  });
  for (const k of Object.keys(values)) if (Array.isArray(values[k])) values[k] = values[k].filter(Boolean);
  return values;
}
