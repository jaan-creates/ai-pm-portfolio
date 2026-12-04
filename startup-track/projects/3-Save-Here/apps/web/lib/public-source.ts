import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import { lookup } from "node:dns/promises";
import * as https from "node:https";
import * as http from "node:http";
import type { EnrichmentReason } from "./enrichment-result";

export const HTML_BYTE_LIMIT = 4 * 1024 * 1024;
export const PDF_BYTE_LIMIT = 10 * 1024 * 1024;
export const JSON_BYTE_LIMIT = 256 * 1024;
type PublicResponse = { body: Buffer; mime: string; url: string };
export type PublicResult = { response?: PublicResponse; reason?: EnrichmentReason };

function isPrivateIp(address: string) {
  const value = address.toLowerCase().replace(/[\[\]]/g, "");
  if (value === "::" || value === "::1" || /^(fc|fd|fe[89ab]|ff)/.test(value)) return true;
  const mapped = value.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1] ?? value;
  if (mapped.startsWith("::ffff:")) return true;
  const octets = mapped.split(".").map(Number);
  if (octets.length !== 4 || octets.some((v) => !Number.isInteger(v) || v < 0 || v > 255)) return false;
  return octets[0] === 10 || octets[0] === 127 || octets[0] === 0 || octets[0] >= 224 ||
    octets[0] === 192 && octets[1] === 168 || octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31 ||
    octets[0] === 169 && octets[1] === 254 || octets[0] === 100 && octets[1] >= 64 && octets[1] <= 127;
}
export function isSafePublicUrl(value: string) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/[\[\]]/g, "");
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password &&
      host !== "localhost" && !host.endsWith(".local") && !isPrivateIp(host);
  } catch { return false; }
}

/** All response kinds share pinned public DNS, redirect checks, deadlines and byte limits. */
export async function requestPublicSource(url: string, signal: AbortSignal, json = false, redirectsLeft = 3): Promise<PublicResult> {
  if (!isSafePublicUrl(url)) return { reason: "unsafe_url" };
  if (signal.aborted) return { reason: "timeout" };
  const parsed = new URL(url);
  let abortLookup: (() => void) | undefined;
  const addresses = await Promise.race([
    lookup(parsed.hostname, { all: true, verbatim: true }).catch(() => []),
    new Promise<[]>((resolve) => { abortLookup = () => resolve([]); signal.addEventListener("abort", abortLookup, { once: true }); }),
  ]);
  if (abortLookup) signal.removeEventListener("abort", abortLookup);
  if (!addresses.length) return { reason: signal.aborted ? "timeout" : "network_error" };
  if (addresses.some((v) => isPrivateIp(v.address))) return { reason: "unsafe_url" };
  if (signal.aborted) return { reason: "timeout" };
  const address = addresses[0];
  const transport = parsed.protocol === "https:" ? https : http;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: PublicResult) => { if (!settled) { settled = true; resolve(result); } };
    const request = transport.get({
      hostname: address.address, port: parsed.port || undefined, path: `${parsed.pathname}${parsed.search}`,
      headers: { accept: json ? "application/json" : "text/html,application/xhtml+xml,application/pdf", "accept-encoding": "gzip, deflate, br", "user-agent": "SaveHereBot/0.3 (+personal-library)", host: parsed.host },
      servername: parsed.hostname,
      lookup: (_host, _options, callback) => callback(null, address.address, address.family),
      timeout: 8_000, signal,
    }, (response) => {
      const status = response.statusCode ?? 0;
      const location = response.headers.location;
      if (status >= 300 && status < 400 && location && redirectsLeft > 0) {
        response.resume();
        try {
          const next = new URL(location, parsed);
          if (/\/(accounts\/login|login|signin)(?:\/|$)/i.test(next.pathname)) finish({ reason: "restricted" });
          else void requestPublicSource(next.toString(), signal, json, redirectsLeft - 1).then(finish);
        } catch { finish({ reason: "metadata_unavailable" }); }
        return;
      }
      if (status < 200 || status >= 300) {
        response.resume();
        finish({ reason: [401, 403].includes(status) ? "restricted" : [404, 410].includes(status) ? "not_found" : status === 429 || status >= 500 ? "network_error" : "metadata_unavailable" });
        return;
      }
      const mime = String(response.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
      const limit = json && mime === "application/json" ? JSON_BYTE_LIMIT : !json && mime === "application/pdf" ? PDF_BYTE_LIMIT : !json && ["text/html", "application/xhtml+xml"].includes(mime) ? HTML_BYTE_LIMIT : 0;
      if (!limit) { response.resume(); finish({ reason: "unsupported_type" }); return; }
      if (Number(response.headers["content-length"] ?? 0) > limit) { finish({ reason: "size_limit" }); response.destroy(); return; }
      const encoding = String(response.headers["content-encoding"] ?? "").toLowerCase();
      const decoder = encoding === "gzip" ? createGunzip() : encoding === "br" ? createBrotliDecompress() : encoding === "deflate" ? createInflate() : null;
      if (encoding && encoding !== "identity" && !decoder) { finish({ reason: "unsupported_type" }); response.destroy(); return; }
      const stream = decoder ? response.pipe(decoder) : response;
      const chunks: Buffer[] = [];
      let wireSize = 0;
      let decodedSize = 0;
      const tooLarge = () => { finish({ reason: "size_limit" }); decoder?.destroy(); response.destroy(); request.destroy(); };
      response.on("data", (chunk: Buffer) => { wireSize += chunk.length; if (wireSize > limit) tooLarge(); });
      stream.on("data", (chunk: Buffer) => {
        decodedSize += chunk.length;
        if (decodedSize > limit) tooLarge();
        else chunks.push(chunk);
      });
      stream.on("end", () => finish({ response: { body: Buffer.concat(chunks), mime, url: parsed.toString() } }));
      stream.on("error", () => finish({ reason: signal.aborted ? "timeout" : "network_error" }));
      response.on("error", () => { decoder?.destroy(); finish({ reason: signal.aborted ? "timeout" : "network_error" }); });
      response.on("aborted", () => { decoder?.destroy(); finish({ reason: signal.aborted ? "timeout" : "network_error" }); });
    });
    request.on("timeout", () => { finish({ reason: "timeout" }); request.destroy(); });
    request.on("error", () => finish({ reason: signal.aborted ? "timeout" : "network_error" }));
  });
}
