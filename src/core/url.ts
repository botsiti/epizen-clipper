const MAX_EXTERNAL_URL_BYTES = 4096;

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_id",
  "utm_reader",
  "utm_name",
  "utm_cid",
  "fbclid",
  "gclid",
  "dclid",
  "msclkid",
  "yclid",
  "mc_cid",
  "mc_eid",
  "igshid",
  "si",
  "ref_src",
  "ref_url",
  "spm",
  "mkt_tok",
  "hsctatracking",
  "_hsenc",
  "_hsmi",
  "feature",
  "pp",
  "ab_channel"
]);

const utf8Encoder = new TextEncoder();

export function utf8ByteLength(value: string): number {
  return utf8Encoder.encode(value).byteLength;
}

export function hasControlCharacters(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) {
      return true;
    }
  }
  return false;
}

/**
 * Mirrors botsiti/epiZen `validate_external_url` (src-tauri/src/lib.rs):
 * http(s) only, non-empty host, no embedded credentials, no control chars, <= 4096 bytes.
 */
export function validateExternalUrl(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed || utf8ByteLength(trimmed) > MAX_EXTERNAL_URL_BYTES || hasControlCharacters(trimmed)) {
    return undefined;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return undefined;
  }
  if (parsed.username || parsed.password) {
    return undefined;
  }
  if (!parsed.hostname) {
    return undefined;
  }
  return parsed.toString();
}


/**
 * Sanitizes an external http(s) URL for `epizen://clip?url=...` by stripping any embedded
 * userinfo credentials (`username:password@`) and enforcing the 4096-byte & control-char limits.
 */
export function sanitizeExternalUrlForClip(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed || hasControlCharacters(trimmed)) {
    return undefined;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return undefined;
  }
  if (!parsed.hostname) {
    return undefined;
  }
  if (parsed.username || parsed.password) {
    parsed.username = "";
    parsed.password = "";
  }
  const clean = parsed.toString();
  if (utf8ByteLength(clean) > MAX_EXTERNAL_URL_BYTES) {
    return undefined;
  }
  return clean;
}

export function resolveAbsoluteUrl(candidate: string | null | undefined, baseUrl: string): string | undefined {
  if (!candidate) return undefined;
  const trimmed = candidate.trim();
  if (!trimmed || /^(?:data:|javascript:|mailto:|tel:|blob:|#)/i.test(trimmed)) {
    return undefined;
  }
  try {
    const resolved = new URL(trimmed, baseUrl).toString();
    return validateExternalUrl(resolved);
  } catch {
    return undefined;
  }
}

export function extractDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

export function extractYouTubeVideoId(rawUrl: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return undefined;
  }
  const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
  if (host === "youtu.be") {
    const seg = parsed.pathname.split("/").filter(Boolean)[0];
    return seg && /^[A-Za-z0-9_-]{6,20}$/.test(seg) ? seg : undefined;
  }
  if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com" || host === "youtube-nocookie.com") {
    if (parsed.pathname === "/watch") {
      const v = parsed.searchParams.get("v");
      return v && /^[A-Za-z0-9_-]{6,20}$/.test(v) ? v : undefined;
    }
    const match = /^\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{6,20})/.exec(parsed.pathname);
    return match?.[1];
  }
  return undefined;
}

export function stripTrackingParams(rawUrl: string): string {
  const valid = validateExternalUrl(rawUrl);
  if (!valid) return rawUrl.trim();
  const parsed = new URL(valid);
  const toDelete: string[] = [];
  for (const key of parsed.searchParams.keys()) {
    const lower = key.toLowerCase();
    if (TRACKING_PARAMS.has(lower) || lower.startsWith("utm_")) {
      toDelete.push(key);
    }
  }
  for (const key of toDelete) {
    parsed.searchParams.delete(key);
  }
  return parsed.toString();
}

export function canonicalizeUrl(pageUrl: string, canonicalHref?: string | null): string {
  const ytId = extractYouTubeVideoId(pageUrl);
  if (ytId) {
    return `https://www.youtube.com/watch?v=${ytId}`;
  }
  const resolvedCanonical = resolveAbsoluteUrl(canonicalHref, pageUrl);
  const chosen = resolvedCanonical ?? validateExternalUrl(pageUrl) ?? pageUrl.trim();
  return stripTrackingParams(chosen);
}

export function buildYouTubeTimestampUrl(videoId: string, seconds: number): string {
  const clean = Math.max(0, Math.floor(seconds));
  if (clean <= 0) return `https://www.youtube.com/watch?v=${videoId}`;
  return `https://www.youtube.com/watch?v=${videoId}&t=${clean}s`;
}

export function formatDurationSeconds(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "";
  const whole = Math.floor(totalSeconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const seconds = whole % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${minutes}:${pad(seconds)}`;
}

export function parseTimeParam(raw: string | null | undefined): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().toLowerCase();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  if (/^\d+s$/.test(trimmed)) return Number(trimmed.slice(0, -1));
  const hms = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(trimmed);
  if (hms && (hms[1] || hms[2] || hms[3])) {
    return Number(hms[1] ?? 0) * 3600 + Number(hms[2] ?? 0) * 60 + Number(hms[3] ?? 0);
  }
  return undefined;
}
