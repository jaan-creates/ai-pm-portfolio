import type { SupabaseClient } from "@supabase/supabase-js";

const MAX_HTML_BYTES = 1_000_000;
const FETCH_TIMEOUT_MS = 1_200;

export type LinkMetadata = {
  title: string | null;
  description: string | null;
  imageUrl: string | null;
};

const TAG_RULES: Array<[string, RegExp]> = [
  ["recipe", /\b(recipe|cook|cooking|ingredients|meal|oats|sandwich|dessert)\b/i],
  ["fitness", /\b(fitness|workout|gym|exercise|training|squat|press|yoga)\b/i],
  ["shopping", /\b(buy|shop|price|deal|product|review)\b/i],
  ["travel", /\b(travel|trip|hotel|flight|visit|tour(?:ism)?|stays|staycation|places?|locations?|restaurant|cafe|beach|destination|itinerary)\b/i],
  ["learning", /\b(learn|guide|tutorial|course|how[- ]to|explained|skills?|coding|engineer(?:s|ing)?)\b/i],
  ["news", /\b(news|report|analysis|politics|history)\b/i],
];

export function deriveSuggestedTags(sourceUrl: string, title: string | null, description: string | null) {
  const url = new URL(sourceUrl);
  const haystack = [title, description, url.pathname].filter(Boolean).join(" ");
  const tags = new Set<string>();
  for (const [tag, pattern] of TAG_RULES) if (pattern.test(haystack)) tags.add(tag);
  return [...tags].slice(0, 5);
}

function decodeEntities(value: string) {
  let decoded = value;
  for (let pass = 0; pass < 3; pass += 1) {
    const previous = decoded;
    decoded = decoded
      .replace(/&amp;/gi, "&")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&#x27;|&apos;/gi, "'")
      .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
        const codePoint = Number.parseInt(hex, 16);
        return Number.isInteger(codePoint) && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : _;
      })
      .replace(/&#(\d+);/g, (_, decimal: string) => {
        const codePoint = Number.parseInt(decimal, 10);
        return Number.isInteger(codePoint) && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : _;
      })
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&nbsp;/gi, " ");
    if (decoded === previous) break;
  }
  return decoded.trim();
}


function normalizeExtractedText(value: string) {
  return decodeEntities(value)
    .replaceAll("\\n", " ")
    .replaceAll("\n", " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isGenericTitle(value: string | null) {
  if (!value) return true;
  return new Set(["youtube", "instagram", "x", "twitter", "video", "reel", "post", "article", "saved item", "saved link"]).has(normalizeExtractedText(value).toLowerCase());
}

function metaContent(html: string, name: string) {
  const pattern = new RegExp(
    `<meta[^>]+(?:property|name)=[\\\"']${name}[\\\"'][^>]+content=[\\\"']([^\\\"']*)[\\\"'][^>]*>`,
    "i",
  );
  const reversePattern = new RegExp(
    `<meta[^>]+content=[\\\"']([^\\\"']*)[\\\"'][^>]+(?:property|name)=[\\\"']${name}[\\\"'][^>]*>`,
    "i",
  );
  return decodeEntities(pattern.exec(html)?.[1] ?? reversePattern.exec(html)?.[1] ?? "");
}

function isPrivateHostname(hostname: string) {
  const host = hostname.toLowerCase().replace(/[\\[\\]]/g, "");
  return host === "localhost" || host.endsWith(".local") || host === "::1";
}

function isPrivateIp(address: string) {
  const value = address.toLowerCase();
  if (value === "::1" || value.startsWith("fc") || value.startsWith("fd") || value.startsWith("fe8") || value.startsWith("fe9") || value.startsWith("fea") || value.startsWith("feb")) return true;
  const mapped = value.match(/^::ffff:(\\d+\\.\\d+\\.\\d+\\.\\d+)$/)?.[1] ?? value;
  const octets = mapped.split(".").map(Number);
  if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) return false;
  return octets[0] === 10 || octets[0] === 127 || (octets[0] === 192 && octets[1] === 168) ||
    (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) || (octets[0] === 169 && octets[1] === 254) ||
    (octets[0] === 0);
}

export function isSafePublicUrl(value: string) {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    return (url.protocol === "https:" || url.protocol === "http:") && !isPrivateHostname(hostname) && !isPrivateIp(hostname);
  } catch {
    return false;
  }
}

async function resolvePublicAddress(hostname: string) {
  const { lookup } = await import("node:dns/promises");
  const addresses = await lookup(hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some((entry) => isPrivateIp(entry.address))) return null;
  return addresses[0];
}

export function extractLinkMetadata(html: string, sourceUrl: string): LinkMetadata {
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "";
  const title = metaContent(html, "og:title") || metaContent(html, "twitter:title") || decodeEntities(titleTag);
  const description = metaContent(html, "og:description") || metaContent(html, "twitter:description") || metaContent(html, "description");
  const embeddedImage = /"(?:display_url|thumbnail_src|image)"\\s*:\\s*"([^"]+)"/i.exec(html)?.[1]?.replaceAll("\\\\/", "/") ?? "";
  const image = metaContent(html, "og:image") || metaContent(html, "twitter:image") || metaContent(html, "twitter:image:src") || embeddedImage;
  let imageUrl: string | null = null;
  if (image) {
    try {
      const candidate = new URL(image, sourceUrl);
      if ((candidate.protocol === "https:" || candidate.protocol === "http:") && !isPrivateHostname(candidate.hostname)) imageUrl = candidate.toString();
    } catch {
      imageUrl = null;
    }
  }
  if (!imageUrl) {
    try {
      const url = new URL(sourceUrl);
      const isYouTube = url.hostname === "youtube.com" || url.hostname.endsWith(".youtube.com") || url.hostname === "youtu.be";
      const videoId = url.hostname === "youtu.be" ? url.pathname.slice(1) : url.searchParams.get("v") ?? url.pathname.match(/\/(?:shorts|embed)\/([^/?]+)/)?.[1];
      if (isYouTube && videoId) imageUrl = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
    } catch {
      imageUrl = null;
    }
  }
  return {
    title: title ? title.slice(0, 300) : null,
    description: description ? description.slice(0, 1200) : null,
    imageUrl,
  };
}

async function requestPublicHtml(url: string, redirectsLeft = 3): Promise<{ html: string; finalUrl: string } | null> {
  if (!isSafePublicUrl(url)) return null;
  const parsed = new URL(url);
  const address = await resolvePublicAddress(parsed.hostname).catch(() => null);
  if (!address) return null;
  const transport = parsed.protocol === "https:" ? await import("node:https") : await import("node:http");
  return new Promise((resolve) => {
    const request = transport.get({
      hostname: address.address,
      port: parsed.port || undefined,
      path: `${parsed.pathname}${parsed.search}`,
      headers: { accept: "text/html,application/xhtml+xml", "user-agent": "SaveHereBot/0.1 (+personal-library)", host: parsed.host },
      servername: parsed.hostname,
      lookup: (_hostname, _options, callback) => callback(null, address.address, address.family),
      timeout: FETCH_TIMEOUT_MS,
    }, (response) => {
      const status = response.statusCode ?? 0;
      const location = response.headers.location;
      if (status >= 300 && status < 400 && location && redirectsLeft > 0) {
        response.resume();
        const nextUrl = new URL(location, parsed).toString();
        void requestPublicHtml(nextUrl, redirectsLeft - 1).then(resolve);
        return;
      }
      if (status < 200 || status >= 300 || !String(response.headers["content-type"] ?? "").includes("text/html")) {
        response.resume();
        resolve(null);
        return;
      }
      const length = Number(response.headers["content-length"] ?? 0);
      if (length > MAX_HTML_BYTES) {
        response.resume();
        resolve(null);
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_HTML_BYTES) {
          request.destroy();
          resolve(null);
        } else {
          chunks.push(chunk);
        }
      });
      response.on("end", () => resolve({ html: Buffer.concat(chunks).toString("utf8"), finalUrl: parsed.toString() }));
      response.on("error", () => resolve(null));
    });
    request.on("timeout", () => request.destroy());
    request.on("error", () => resolve(null));
  });
}

function deterministicMetadata(sourceUrl: string): LinkMetadata | null {
  try {
    const url = new URL(sourceUrl);
    const isYouTube = url.hostname === "youtube.com" || url.hostname.endsWith(".youtube.com") || url.hostname === "youtu.be";
    if (!isYouTube) return null;
    const videoId = url.hostname === "youtu.be" ? url.pathname.slice(1) : url.searchParams.get("v") ?? url.pathname.match(/\/(?:shorts|embed)\/([^/?]+)/)?.[1];
    if (!videoId) return null;
    return { title: null, description: null, imageUrl: "https://img.youtube.com/vi/" + videoId + "/hqdefault.jpg" };
  } catch {
    return null;
  }
}

async function fetchYoutubeOembed(sourceUrl: string): Promise<LinkMetadata | null> {
  try {
    const url = new URL(sourceUrl);
    const isYouTube = url.hostname === "youtube.com" || url.hostname.endsWith(".youtube.com") || url.hostname === "youtu.be";
    if (!isYouTube) return null;
    const response = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(sourceUrl)}&format=json`, { signal: AbortSignal.timeout(2_000), headers: { accept: "application/json" } });
    if (!response.ok) return null;
    const payload = await response.json() as { title?: unknown; thumbnail_url?: unknown };
    return {
      title: typeof payload.title === "string" ? normalizeExtractedText(payload.title) : null,
      description: null,
      imageUrl: typeof payload.thumbnail_url === "string" ? payload.thumbnail_url : null,
    };
  } catch {
    return null;
  }
}

async function fetchMetadata(url: string) {
  const result = await requestPublicHtml(url);
  return result ? extractLinkMetadata(result.html, result.finalUrl) : null;
}

export async function enrichCapturedItem(
  client: SupabaseClient,
  ownerId: string,
  itemId: string,
  sourceUrl: string | null,
): Promise<boolean> {
  if (!sourceUrl) return false;
  const pageMetadata = await fetchMetadata(sourceUrl);
  const oembedMetadata = await fetchYoutubeOembed(sourceUrl);
  const deterministic = deterministicMetadata(sourceUrl);
  const metadata: LinkMetadata = {
    title: pageMetadata?.title || oembedMetadata?.title || deterministic?.title || null,
    description: pageMetadata?.description || oembedMetadata?.description || deterministic?.description || null,
    imageUrl: pageMetadata?.imageUrl || oembedMetadata?.imageUrl || deterministic?.imageUrl || null,
  };
  if (!metadata || (!metadata.title && !metadata.description && !metadata.imageUrl)) return false;

  const { data: item } = await client
    .from("items")
    .select("title,title_source,thumbnail_url,thumbnail_source,user_note,ai_metadata,search_document")
    .eq("id", itemId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (!item) return false;

  const imageSource = pageMetadata?.imageUrl ? "public_page" : oembedMetadata?.imageUrl ? "youtube_oembed" : "youtube_thumbnail";
  const currentMetadata = item.ai_metadata && typeof item.ai_metadata === "object" ? item.ai_metadata : {};
  const suggestedTags = deriveSuggestedTags(sourceUrl, [metadata.title, item.title].filter(Boolean).join(" "), [metadata.description, item.user_note].filter(Boolean).join(" "));
  const nextMetadata = {
    ...currentMetadata,
    ...(metadata.description ? { preview_description: metadata.description } : {}),
    ...(metadata.imageUrl ? { preview_image_url: metadata.imageUrl } : {}),
    suggested_tags: suggestedTags,
    metadata_source: "public_page",
    source_kind: new URL(sourceUrl).hostname.includes("youtube") || new URL(sourceUrl).hostname === "youtu.be" ? "youtube" : new URL(sourceUrl).hostname.includes("instagram") ? "instagram" : new URL(sourceUrl).hostname === "x.com" || new URL(sourceUrl).hostname.endsWith(".twitter.com") ? "x" : "web",
    metadata_fetched_at: new Date().toISOString(),
  };
  const existingTitle = typeof item.title === "string" ? normalizeExtractedText(item.title) : null;
  const extractedTitle = metadata.title ? normalizeExtractedText(metadata.title) : null;
  const fallbackTitle = metadata.description ? normalizeExtractedText(metadata.description).split(/[.!?]/)[0] : null;
  const nextTitle = item.title_source === "user" || !isGenericTitle(existingTitle) ? existingTitle : (extractedTitle || fallbackTitle || existingTitle);
  const nextSearch = [nextTitle, metadata.description, item.user_note, item.search_document].filter(Boolean).join("\n");
  const { error: updateError } = await client
    .from("items")
    .update({
      title: nextTitle,
      thumbnail_url: metadata.imageUrl || item.thumbnail_url || null,
      thumbnail_source: metadata.imageUrl ? imageSource : item.thumbnail_source || null,
      ai_metadata: nextMetadata,
      topics: suggestedTags,
      search_document: nextSearch,
      capture_quality: metadata.imageUrl || metadata.description || metadata.title ? "metadata" : "link_only",
      processing_status: "partial",
      enrichment_version: "deterministic-link-v1",
    })
    .eq("id", itemId)
    .eq("owner_id", ownerId)
    .eq("title_source", item.title_source ?? "source");
  return !updateError;
}
