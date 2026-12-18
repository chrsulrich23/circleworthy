import { create } from "qrcode";
import { brand } from "./brand";

const QUIET = 4;

export function inviteShareBody(url: string, message?: string) {
  const text = (message || `Join my circle on ${brand.name}.`).trim();
  return text.includes(url) ? text : `${text}\n${url}`;
}

/** Digits, and a leading + if they typed one. Empty unless there are at least 7 digits. */
export function cleanSmsPhone(phone?: string | null) {
  const trimmed = String(phone ?? "").trim();
  if (!trimmed) return "";
  let cleaned = "";
  for (const char of trimmed) {
    if (char >= "0" && char <= "9") cleaned += char;
    else if (char === "+" && cleaned.length === 0) cleaned = "+";
  }
  const digits = cleaned.replace(/\D/g, "");
  return digits.length >= 7 ? cleaned : "";
}

function iosMessages() {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent || "");
}

export function inviteSmsHref(url: string, message?: string, phone?: string) {
  const body = encodeURIComponent(inviteShareBody(url, message));
  const clean = cleanSmsPhone(phone);
  if (!clean) return `sms:?&body=${body}`;
  return `sms:${clean}${iosMessages() ? "&" : "?"}body=${body}`;
}

/** Encode an invite URL as a black-on-white SVG. The URL never leaves the device. */
export function inviteQrSvg(url: string) {
  const value = url.trim();
  if (!value) throw new Error("Invite link is empty.");
  const qr = create(value, { errorCorrectionLevel: "M" });
  const size = qr.modules.size;
  const dim = size + QUIET * 2;
  const modules: string[] = [];
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (qr.modules.get(row, col)) {
        modules.push(`<rect x="${col + QUIET}" y="${row + QUIET}" width="1" height="1"/>`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges" role="img" aria-label="Scannable invite code" data-quiet="${QUIET}"><rect width="${dim}" height="${dim}" fill="#FFFFFF"/><g fill="#000000">${modules.join("")}</g></svg>`;
}
