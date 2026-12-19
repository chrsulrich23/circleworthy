import fs from "node:fs";
import path from "node:path";
import { uid } from "./db.ts";

const root = path.join(process.cwd(), "data", "private-docs");

const ALLOWED: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function extFor(mime: string) {
  return ALLOWED[mime] ?? null;
}

export function parsePrivateDataUrl(dataUrl: string) {
  const match = /^data:(application\/pdf|image\/(?:jpeg|png|webp));base64,([a-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
  if (!match) throw new Error("Upload a PDF, JPG, PNG, or WEBP.");
  const mime = match[1].toLowerCase();
  const bytes = Buffer.from(match[2].replace(/\s/g, ""), "base64");
  if (!bytes.length) throw new Error("That file could not be read.");
  if (bytes.length > 2_000_000) throw new Error("Documents need to be under 2 MB.");
  return { mime, bytes };
}

export function savePrivateDoc(bytes: Buffer, mime: string) {
  const ext = extFor(mime);
  if (!ext) throw new Error("Upload a PDF, JPG, PNG, or WEBP.");
  if (bytes.length > 2_000_000) throw new Error("Documents need to be under 2 MB.");
  fs.mkdirSync(root, { recursive: true });
  const name = `${uid("doc")}.${ext}`;
  fs.writeFileSync(path.join(root, name), bytes);
  return name;
}

export function savePrivateDataUrl(dataUrl: string) {
  const parsed = parsePrivateDataUrl(dataUrl);
  return { name: savePrivateDoc(parsed.bytes, parsed.mime), mime: parsed.mime };
}

export function privateDocFile(name: string | null | undefined) {
  const safe = path.basename(String(name ?? ""));
  if (!safe || safe !== name) return null;
  const file = path.join(root, safe);
  if (!fs.existsSync(file)) return null;
  return file;
}

export function removePrivateDoc(name: string | null | undefined) {
  const file = privateDocFile(name);
  if (!file) return;
  try {
    fs.unlinkSync(file);
  } catch {
    /* already gone */
  }
}

export function mimeForDoc(name: string, stored?: string | null) {
  if (stored) return stored;
  if (name.endsWith(".pdf")) return "application/pdf";
  if (name.endsWith(".png")) return "image/png";
  if (name.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}
