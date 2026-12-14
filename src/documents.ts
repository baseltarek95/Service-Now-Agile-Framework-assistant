import { readFile, stat } from "node:fs/promises";
import { extname } from "node:path";
import mammoth from "mammoth";
import { parse, HTMLElement } from "node-html-parser";

export interface ExtractResult {
  path: string;
  type: string;
  totalChars: number;
  start: number;
  end: number;
  hasMore: boolean;
  text: string;
}

const cache = new Map<string, { mtime: number; text: string; type: string }>();

const BLOCK = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "li"]);

function inlineText(n: HTMLElement): string {
  return n.text.replace(/ /g, " ").replace(/[ \t]+/g, " ").trim();
}

/** Direct <tr> children of a table (through thead/tbody), not rows of nested tables. */
function rowsOf(table: HTMLElement): HTMLElement[] {
  const rows: HTMLElement[] = [];
  for (const c of table.childNodes) {
    if (!(c instanceof HTMLElement)) continue;
    const tag = c.tagName?.toLowerCase();
    if (tag === "tr") rows.push(c);
    else if (tag === "thead" || tag === "tbody" || tag === "tfoot") {
      for (const r of c.childNodes) if (r instanceof HTMLElement && r.tagName?.toLowerCase() === "tr") rows.push(r);
    }
  }
  return rows;
}

function walk(node: HTMLElement, out: string[], depth: number): void {
  for (const child of node.childNodes) {
    if (!(child instanceof HTMLElement)) {
      const t = child.text.trim();
      if (t) out.push(t);
      continue;
    }
    const tag = child.tagName?.toLowerCase();
    if (tag === "table") {
      out.push(`[table]`);
      for (const tr of rowsOf(child)) {
        const cells = tr.childNodes.filter(
          (c): c is HTMLElement => c instanceof HTMLElement && ["td", "th"].includes(c.tagName?.toLowerCase())
        );
        if (cells.some((c) => c.querySelector("table"))) {
          // A row holding nested tables: write each cell as its own block so nothing is lost.
          for (const c of cells) walk(c, out, depth + 1);
        } else {
          const vals = cells.map((c) =>
            c.querySelectorAll("p,li").length
              ? c.querySelectorAll("p,li").map(inlineText).filter(Boolean).join(" / ")
              : inlineText(c)
          );
          if (vals.some(Boolean)) out.push("| " + vals.join(" | ") + " |");
        }
      }
      out.push(`[/table]`);
    } else if (BLOCK.has(tag)) {
      const t = inlineText(child);
      if (t) out.push(tag === "li" ? "- " + t : t);
    } else if (tag === "br") {
      out.push("");
    } else {
      walk(child, out, depth);
    }
  }
}

/** Converts mammoth HTML to text, keeping each table row on one line as "| a | b | c |". */
export function htmlToStructuredText(html: string): string {
  const root = parse(html);
  const out: string[] = [];
  walk(root, out, 0);
  return out.join("\n");
}

/** Extracts text from .docx, .pdf, .txt or .md. Returns a window so long documents can be read in parts. */
export async function extractDocumentText(path: string, start = 0, maxChars = 40_000): Promise<ExtractResult> {
  const s = await stat(path);
  const key = path;
  let entry = cache.get(key);
  if (!entry || entry.mtime !== s.mtimeMs) {
    const ext = extname(path).toLowerCase();
    let text: string;
    let type: string;
    if (ext === ".docx") {
      // HTML keeps the table structure (incl. tables nested in cells, common in government CR forms).
      const html = (await mammoth.convertToHtml({ path })).value;
      text = htmlToStructuredText(html);
      type = "docx";
    } else if (ext === ".pdf") {
      // Loaded only when needed, so a PDF library problem never stops the server from starting.
      const { getDocumentProxy, extractText } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(await readFile(path)));
      const r = await extractText(pdf, { mergePages: false });
      text = (r.text as string[]).map((t, i) => `--- Page ${i + 1} ---\n${t}`).join("\n\n");
      type = "pdf";
    } else if (ext === ".txt" || ext === ".md") {
      text = await readFile(path, "utf8");
      type = ext.slice(1);
    } else if (ext === ".doc") {
      throw new Error("Old .doc files are not supported. Save it as .docx in Word first.");
    } else {
      throw new Error(`Unsupported file type "${ext}". Use .docx, .pdf, .txt or .md.`);
    }
    text = text.replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
    entry = { mtime: s.mtimeMs, text, type };
    cache.set(key, entry);
  }
  const from = Math.max(0, start);
  const to = Math.min(entry.text.length, from + maxChars);
  return {
    path,
    type: entry.type,
    totalChars: entry.text.length,
    start: from,
    end: to,
    hasMore: to < entry.text.length,
    text: entry.text.slice(from, to),
  };
}
