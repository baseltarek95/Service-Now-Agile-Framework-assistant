import { readFile, stat } from "node:fs/promises";
import { extname } from "node:path";
import mammoth from "mammoth";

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
      text = (await mammoth.extractRawText({ path })).value;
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
