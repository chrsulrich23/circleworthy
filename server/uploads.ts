import fs from "node:fs";
import path from "node:path";
import { uid } from "./db.ts";

const root = path.join(process.cwd(), "data", "uploads");

function extFor(mime: string) {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  if (mime === "image/gif") return "gif";
  return "jpg";
}

function publicPath(name: string) {
  return `/api/uploads/${name}`;
}

/** Local files in development. S3-compatible storage when the bucket env vars are set. */
export async function saveImage(bytes: Buffer, mime: string) {
  if (bytes.length > 2_000_000) throw new Error("Photos need to be under 2 MB.");
  if (!/^image\/(jpeg|png|webp|gif)$/.test(mime)) throw new Error("Use a JPG, PNG, WEBP, or GIF.");
  const name = `${uid("img")}.${extFor(mime)}`;
  const bucket = process.env.S3_BUCKET;
  if (bucket && process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY) {
    const { S3Client, PutObjectCommand } = await import("@aws-sdk/client-s3");
    const client = new S3Client({
      region: process.env.S3_REGION || "auto",
      endpoint: process.env.S3_ENDPOINT || undefined,
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID,
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
      },
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
    });
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: `uploads/${name}`,
        Body: bytes,
        ContentType: mime,
      }),
    );
    const base = (process.env.S3_PUBLIC_URL || "").replace(/\/$/, "");
    if (base) return `${base}/uploads/${name}`;
  }
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, name), bytes);
  return publicPath(name);
}

export function saveDataUrl(dataUrl: string) {
  const match = /^data:(image\/(?:jpeg|png|webp|gif));base64,([a-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
  if (!match) throw new Error("That photo could not be read.");
  return saveImage(Buffer.from(match[2].replace(/\s/g, ""), "base64"), match[1].toLowerCase());
}

export function uploadFile(name: string) {
  const safe = path.basename(name);
  const file = path.join(root, safe);
  if (!safe || !fs.existsSync(file)) return null;
  return file;
}
