import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = path.join(process.cwd(), "public");
const favicon = fs.readFileSync(path.join(dir, "favicon.svg"), "utf8");
const inner = favicon.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
const wrapped = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#15343D"/>
  ${inner}
</svg>`;
const file = path.join(os.tmpdir(), "circleworthy-icon.svg");
fs.writeFileSync(file, wrapped);
for (const size of [192, 512]) {
  execFileSync("rsvg-convert", ["-w", String(size), "-h", String(size), file, "-o", path.join(dir, `icon-${size}.png`)]);
}
console.log("wrote public/icon-192.png and public/icon-512.png from public/favicon.svg");
