import { join } from "node:path";
import { Worker } from "node:worker_threads";
import type { LinkMetadata } from "./source-metadata";
import type { EnrichmentReason } from "./enrichment-result";
import { normalizeTitle } from "./item-text";

// Parse untrusted PDFs outside the request thread. Termination bounds CPU time as
// well as asynchronous work. PDF.js receives bytes only, never a network URL.
const workerCode = String.raw`
const { parentPort, workerData } = require('node:worker_threads');
(async () => {
  const { pathToFileURL } = require('node:url');
  // PDF.js 6 uses this ES2024 helper; Vercel and the supported Node 20
  // runtime do not consistently provide it yet. Keep the compatibility shim
  // isolated to this worker rather than mutating the request process.
  if (typeof Promise.withResolvers !== 'function') {
    Promise.withResolvers = function () {
      let resolve;
      let reject;
      const promise = new this((onResolve, onReject) => {
        resolve = onResolve;
        reject = onReject;
      });
      return { promise, resolve, reject };
    };
  }
  const moduleUrl = pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.mjs', { paths: workerData.modulePaths })).href;
  const { getDocument } = await import(moduleUrl);
  const task = getDocument({ data: workerData.bytes, isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: 0 });
  try {
    const pdf = await task.promise;
    const { info, metadata } = await pdf.getMetadata();
    const title = metadata?.get('dc:title') || info?.Title || null;
    const subject = metadata?.get('dc:description') || info?.Subject || null;
    let text = '';
    let pages = 0;
    for (let i = 1; i <= Math.min(pdf.numPages, 10) && text.length < 50000; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      text += content.items.map(item => typeof item.str === 'string' ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('') + '\n\n';
      pages++;
      page.cleanup();
    }
    parentPort.postMessage({ title, subject, text: text.slice(0, 50000), truncated: text.length > 50000 || pages < pdf.numPages, pages, totalPages: pdf.numPages });
  } finally { await task.destroy(); }
})().catch(() => parentPort.postMessage({ error: true }));
`;

export async function extractPdfMetadata(bytes: Buffer, sourceUrl: string, signal: AbortSignal): Promise<{ metadata?: LinkMetadata; reason?: EnrichmentReason }> {
  if (signal.aborted) return { reason: "timeout" };
  if (!bytes.subarray(0, 1024).includes(Buffer.from("%PDF-"))) return { reason: "invalid_document" };
  // This explicit dependency lets Next trace the native polyfills PDF.js loads
  // inside its separate thread. PDF extraction itself remains in that thread.
  try { await import("@napi-rs/canvas"); } catch { return { reason: "invalid_document" }; }
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      // Resolve within the Node worker, outside Turbopack's module-ID rewriting.
      // Both project-root and app-root working directories are supported.
      worker = new Worker(workerCode, { eval: true, workerData: { bytes: new Uint8Array(bytes), modulePaths: [process.cwd(), join(process.cwd(), "apps", "web")] }, resourceLimits: { maxOldGenerationSizeMb: 128 } });
    } catch { resolve({ reason: "invalid_document" }); return; }
    let settled = false;
    const finish = (result: { metadata?: LinkMetadata; reason?: EnrichmentReason }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      void worker.terminate();
      resolve(result);
    };
    const abort = () => finish({ reason: "timeout" });
    const timer = setTimeout(abort, 5_000);
    signal.addEventListener("abort", abort, { once: true });
    worker.on("error", () => finish({ reason: "invalid_document" }));
    worker.on("exit", () => { if (!settled) finish({ reason: "invalid_document" }); });
    worker.on("message", (data: { error?: boolean; title?: unknown; subject?: unknown; text?: string; pages?: number; totalPages?: number; truncated?: boolean }) => {
      if (data.error) { finish({ reason: "invalid_document" }); return; }
      const subject = typeof data.subject === "string" ? data.subject.trim().slice(0, 50_000) : "";
      const description = subject || data.text?.trim() || null;
      let title = typeof data.title === "string" ? normalizeTitle(data.title) : "";
      // Filename fallback identifies a document honestly without inventing a summary.
      if (!title) try { title = normalizeTitle(decodeURIComponent(new URL(sourceUrl).pathname.split("/").pop() || "").replace(/\.pdf$/i, "").replace(/[_-]+/g, " ")); } catch { /* Retain extracted text. */ }
      if (!title && !description) { finish({ reason: "invalid_document" }); return; }
      finish({ metadata: { title: title || null, description, imageUrl: null, contentType: "pdf", descriptionSource: subject ? "pdf_metadata" : "pdf_excerpt", descriptionTruncated: subject ? typeof data.subject === "string" && data.subject.length > 50_000 : Boolean(data.truncated), pdfPages: data.totalPages, excerptPages: data.pages } });
    });
  });
}
