/** http(s) URL only. Returns null for empty, javascript:, data:, or a host with no dot. */
export function safeWebsite(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  if (!raw || raw.length > 300 || /[\s<>"']/.test(raw) || raw.startsWith("//")) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (!host.includes(".") || host.startsWith(".") || host.endsWith(".")) return null;
  return url.toString();
}
