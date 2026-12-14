/**
 * Builds the HTML for rm_story.acceptance_criteria (an HTML field).
 *
 * Plain text sent to an HTML field loses its line breaks and gets entity-encoded
 * ("=" becomes "&#61;"), so stories are rendered here as readable HTML:
 * optional titled tables (fields, approvals, SLA, notifications...) followed by an AC table.
 * Arabic content is rendered right-to-left automatically.
 */

export interface StoryTable {
  title?: string;
  columns: string[];
  rows: string[][];
}

export interface FormattableStory {
  short_description: string;
  acceptance_criteria?: string;
  tables?: StoryTable[];
  language?: "ar" | "en" | "auto";
}

const ARABIC = /[؀-ۿ]/;
const HTML_TAG = /<\s*(table|div|p|ol|ul|li|br|h[1-6]|b|strong|tr|td|th)\b[^>]*>/i;

export function esc(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Escapes text and keeps line breaks inside a cell. */
function cell(s: unknown): string {
  return esc(s).replace(/\r?\n/g, "<br>");
}

export function isRtl(story: FormattableStory): boolean {
  if (story.language === "ar") return true;
  if (story.language === "en") return false;
  const sample = [story.short_description, story.acceptance_criteria || "", ...(story.tables || []).map((t) => (t.title || "") + t.columns.join(" "))].join(" ");
  return ARABIC.test(sample);
}

const TABLE_STYLE = 'border="1" cellpadding="6" style="border-collapse:collapse;width:100%;margin-bottom:12px"';
const HEAD_STYLE = 'style="background:#e8f1f2"';

export function renderTable(t: StoryTable): string {
  const head = `<thead><tr ${HEAD_STYLE}>${t.columns.map((c) => `<th>${cell(c)}</th>`).join("")}</tr></thead>`;
  const body = t.rows
    .map((r) => {
      const cells = t.columns.map((_, i) => `<td>${cell(r[i] ?? "")}</td>`).join("");
      return `<tr>${cells}</tr>`;
    })
    .join("");
  return (t.title ? `<h4>${cell(t.title)}</h4>` : "") + `<table ${TABLE_STYLE}>${head}<tbody>${body}</tbody></table>`;
}

/** Splits "AC1: text\nAC2: text" (or numbered / bulleted lines) into [label, text] pairs. */
export function parseCriteria(text: string): [string, string][] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const out: [string, string][] = [];
  let n = 0;
  for (const line of lines) {
    const m = line.match(/^(AC\s*\d+|\d+)[\s.:)\-–]+(.*)$/i);
    if (m) {
      n++;
      out.push([m[1].replace(/\s+/g, "").toUpperCase().replace(/^(\d+)$/, "AC$1"), m[2]]);
    } else if (/^[-•*]\s+/.test(line)) {
      n++;
      out.push([`AC${n}`, line.replace(/^[-•*]\s+/, "")]);
    } else if (out.length) {
      out[out.length - 1][1] += "\n" + line; // continuation of the previous criterion
    } else {
      n++;
      out.push([`AC${n}`, line]);
    }
  }
  return out;
}

/** Returns the HTML to store in acceptance_criteria. HTML input is passed through unchanged. */
export function renderAcceptanceCriteria(story: FormattableStory): string {
  const ac = story.acceptance_criteria || "";
  const tables = story.tables || [];
  if (!tables.length && HTML_TAG.test(ac)) return ac; // already HTML: trust the caller
  if (!tables.length && !ac.trim()) return "";

  const rtl = isRtl(story);
  const parts: string[] = tables.map(renderTable);

  if (ac.trim()) {
    if (HTML_TAG.test(ac)) {
      parts.push(ac);
    } else {
      const rows = parseCriteria(ac);
      parts.push(
        renderTable({
          title: rtl ? "معايير القبول" : "Acceptance criteria",
          columns: rtl ? ["رقم", "المعيار"] : ["AC", "Criterion"],
          rows,
        })
      );
    }
  }
  // ServiceNow's HTML sanitizer drops the dir attribute, so direction is set with CSS (which it keeps).
  const style = rtl ? "direction:rtl;text-align:right" : "direction:ltr;text-align:left";
  return `<div style="${style}">${parts.join("")}</div>`;
}

/** Counts criteria for previews. */
export function countCriteria(story: FormattableStory): number {
  const ac = story.acceptance_criteria || "";
  if (HTML_TAG.test(ac)) return (ac.match(/<tr\b/gi) || []).length || (ac.match(/<li\b/gi) || []).length;
  return parseCriteria(ac).length;
}

/** Turns stored HTML back into readable text (for get_story). */
export function htmlToPlain(html: string): string {
  return html
    .replace(/<\/(td|th)>\s*/gi, " | ")
    .replace(/<tr[^>]*>/gi, "| ")
    .replace(/<\/tr>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|table|thead|tbody)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#61;/g, "=")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
