import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const table = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  table[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const t = Buffer.from(type);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}

function hex(color) {
  const n = color.replace("#", "");
  return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16), 255];
}

function attr(tag, name) {
  const match = tag.match(new RegExp(`(?:^|[\\s])${name}="([^"]+)"`));
  return match ? match[1] : "";
}

function applyTransform(transform, x, y) {
  const ops = [...transform.matchAll(/(translate|scale)\(\s*([^)]+)\)/g)];
  let px = x;
  let py = y;
  for (let i = ops.length - 1; i >= 0; i--) {
    const parts = ops[i][2].trim().split(/[\s,]+/).map(Number);
    if (ops[i][1] === "translate") {
      px += parts[0];
      py += parts[1] ?? 0;
    } else {
      const sy = parts[1] ?? parts[0];
      px *= parts[0];
      py *= sy;
    }
  }
  return [px, py];
}

function pathPoints(d) {
  const nums = [...d.matchAll(/-?\d*\.?\d+/g)].map((match) => Number(match[0]));
  const points = [];
  for (let i = 0; i < nums.length; i += 2) points.push([nums[i], nums[i + 1]]);
  return points;
}

function ancestorTransform(svg, index) {
  const stack = [];
  const tags = /<g\b[^>]*transform="([^"]+)"|<\/g>/g;
  let match;
  while ((match = tags.exec(svg)) && match.index < index) {
    if (match[0].startsWith("</")) stack.pop();
    else stack.push(match[1]);
  }
  return stack.join(" ");
}

function readMark(svg) {
  const rects = [...svg.matchAll(/<rect\b[^>]*>/g)].map((match) => match[0]);
  const plate = rects.find((tag) => attr(tag, "rx"));
  const door = rects.find((tag) => tag !== plate);
  const circles = [...svg.matchAll(/<circle\b[^>]*>/g)].map((match) => match[0]);
  const path = svg.match(/<path\b[^>]*>/)?.[0];
  const transform = ancestorTransform(svg, svg.indexOf(path));
  if (!plate || circles.length === 0 || !path) throw new Error("favicon.svg is missing the plate, rings, or house");
  const housePoints = pathPoints(attr(path, "d")).map(([x, y]) => applyTransform(transform, x, y));
  const doorBox = door
    ? (() => {
        const x = Number(attr(door, "x"));
        const y = Number(attr(door, "y"));
        const width = Number(attr(door, "width"));
        const height = Number(attr(door, "height"));
        const corners = [
          [x, y],
          [x + width, y],
          [x, y + height],
          [x + width, y + height],
        ].map(([cx, cy]) => applyTransform(transform, cx, cy));
        const xs = corners.map((point) => point[0]);
        const ys = corners.map((point) => point[1]);
        return {
          x: Math.min(...xs),
          y: Math.min(...ys),
          width: Math.max(...xs) - Math.min(...xs),
          height: Math.max(...ys) - Math.min(...ys),
          fill: hex(attr(door, "fill")),
        };
      })()
    : null;
  return {
    width: Number(attr(plate, "width")),
    height: Number(attr(plate, "height")),
    rx: Number(attr(plate, "rx")),
    fill: hex(attr(plate, "fill")),
    circles: circles.map((tag) => {
      const [cx, cy] = applyTransform(ancestorTransform(svg, svg.indexOf(tag)), Number(attr(tag, "cx")), Number(attr(tag, "cy")));
      return {
        cx,
        cy,
        r: Number(attr(tag, "r")),
        stroke: hex(attr(tag, "stroke")),
        width: Number(attr(tag, "stroke-width")),
      };
    }),
    house: { points: housePoints, fill: hex(attr(path, "fill")) },
    door: doorBox,
  };
}

function insidePolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    const crosses = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

function insideRoundRect(x, y, width, height, rx) {
  const cx = Math.min(Math.max(x, rx), width - rx);
  const cy = Math.min(Math.max(y, rx), height - rx);
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= rx * rx;
}

function png(size, mark) {
  const scale = size / mark.width;
  const samples = 4;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let covered = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const px = (x + (sx + 0.5) / samples) / scale;
          const py = (y + (sy + 0.5) / samples) / scale;
          if (!insideRoundRect(px, py, mark.width, mark.height, mark.rx)) continue;
          covered++;
          let color = mark.fill;
          for (const circle of mark.circles) {
            const dist = Math.hypot(px - circle.cx, py - circle.cy);
            if (Math.abs(dist - circle.r) <= circle.width / 2) color = circle.stroke;
          }
          if (insidePolygon(px, py, mark.house.points)) color = mark.house.fill;
          if (
            mark.door &&
            px >= mark.door.x &&
            px <= mark.door.x + mark.door.width &&
            py >= mark.door.y &&
            py <= mark.door.y + mark.door.height
          ) {
            color = mark.door.fill;
          }
          r += color[0];
          g += color[1];
          b += color[2];
        }
      }
      const i = row + 1 + x * 4;
      const n = samples * samples;
      if (covered === 0) continue;
      raw[i] = Math.round(r / covered);
      raw[i + 1] = Math.round(g / covered);
      raw[i + 2] = Math.round(b / covered);
      raw[i + 3] = Math.round((covered / n) * 255);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const dir = path.join(process.cwd(), "public");
const mark = readMark(fs.readFileSync(path.join(dir, "favicon.svg"), "utf8"));
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, "icon-192.png"), png(192, mark));
fs.writeFileSync(path.join(dir, "icon-512.png"), png(512, mark));
console.log("wrote public/icon-192.png and public/icon-512.png from public/favicon.svg");
