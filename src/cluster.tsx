import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { circleColorKey, circleTone } from "../shared/circle-color";
import { circleAreaLabel } from "../shared/circle-area";
import { AreaBadge, TopProBadge } from "./ui";

export type ClusterPro = {
  id: string;
  name: string;
  companyName?: string | null;
  service?: string | null;
  topPro?: boolean;
};

export type ClusterCircle = {
  id: string;
  name: string;
  memberCount: number | null;
  sitterCount: number;
  color?: string | null;
  area?: string | null;
  city?: string | null;
  pros?: ClusterPro[];
  unreadCount?: number;
  customersServedCount?: number;
};

export type ClusterOverlap = {
  clubs: [string, string];
  pros: ClusterPro[];
};

type Box = { cx: number; cy: number; d: number; nx: number; ny: number };
type Placed = { circle: ClusterCircle; index: number; box: Box };

function initials(name: string) {
  return name
    .split(" ")
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();
}

function customerPhrase(count: number) {
  return count === 1 ? "1 customer" : `${count} customers`;
}

function countLine(circle: ClusterCircle) {
  if (typeof circle.customersServedCount === "number") {
    if (circle.memberCount == null) return "";
    return `${circle.memberCount} ${circle.memberCount === 1 ? "person" : "people"}`;
  }
  const pros = `${circle.sitterCount} ${circle.sitterCount === 1 ? "pro" : "pros"}`;
  if (circle.memberCount == null) return pros;
  const people = `${circle.memberCount} ${circle.memberCount === 1 ? "person" : "people"}`;
  return `${people} · ${pros}`;
}

function arrange(circles: ClusterCircle[], overlaps: ClusterOverlap[], columns: number) {
  const cols = Math.max(1, columns);
  const pairs = overlaps
    .filter((overlap) => overlap.pros.length > 0)
    .sort((a, b) => b.pros.length - a.pros.length);
  const byId = new Map(circles.map((circle) => [circle.id, circle]));
  const slots: (ClusterCircle | null)[] = [];
  const used = new Set<string>();
  function place(index: number, id: string) {
    const circle = byId.get(id);
    if (!circle || used.has(id) || index < 0) return false;
    while (slots.length <= index) slots.push(null);
    if (slots[index]) return false;
    slots[index] = circle;
    used.add(id);
    return true;
  }
  if (pairs[0]) {
    place(0, pairs[0].clubs[0]);
    place(1, pairs[0].clubs[1]);
  }
  for (const pair of pairs.slice(1)) {
    const [a, b] = pair.clubs;
    const ia = slots.findIndex((circle) => circle?.id === a);
    const ib = slots.findIndex((circle) => circle?.id === b);
    if (ia >= 0 && ib >= 0) continue;
    const known = ia >= 0 ? ia : ib;
    const other = ia >= 0 ? b : a;
    if (known < 0) {
      const start = slots.findIndex((circle) => !circle);
      const index = start < 0 ? slots.length : start;
      place(index, a);
      place(index + 1, b);
      continue;
    }
    const beside = known % cols === cols - 1 ? known - 1 : known + 1;
    const below = known + cols;
    if (!place(beside, other)) place(below, other) || place(slots.length, other);
  }
  for (const circle of circles) {
    if (used.has(circle.id)) continue;
    const hole = slots.findIndex((item) => !item);
    if (hole >= 0) slots[hole] = circle;
    else slots.push(circle);
    used.add(circle.id);
  }
  return slots.filter((circle): circle is ClusterCircle => Boolean(circle));
}

function layout(count: number, width: number, canCreate: boolean, scales: number[] = []) {
  const pad = 14;
  const n = Math.min(8, Math.max(0, count));
  const plusD = 88;
  if (n === 0) {
    const d = Math.min(168, Math.max(132, width * 0.42));
    return { height: d + pad * 2, rings: [] as Box[], plus: canCreate ? { cx: width / 2, cy: pad + d / 2, d, nx: 0, ny: 0 } : null };
  }
  const cols = n === 1 ? 1 : n <= 6 ? 2 : width < 760 ? 2 : 3;
  const usedCols = Math.min(cols, n);
  const ratio = n <= 3 ? 0.68 : 0.8;
  const span = n === 3 ? 1 + ratio : 1 + Math.max(0, usedCols - 1) * ratio;
  const fit = (width - pad * 2) / span;
  const baseD = Math.max(136, Math.min(n <= 3 ? 220 : 200, fit));
  const scaleOf = (index: number) => {
    const value = scales[index];
    return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 1;
  };
  // Keep the original spacing; if a grown circle would poke past the card edge, the whole
  // layout is scaled down uniformly at the end (which keeps every size ratio intact).
  const d = baseD;
  const dist = d * ratio;
  const originX = pad + d / 2;
  const rings: Box[] = [];
  if (n === 3) {
    const y0 = pad + d / 2;
    rings.push({ cx: originX, cy: y0, d, nx: 0, ny: 0 });
    rings.push({ cx: originX + dist, cy: y0, d, nx: 0, ny: 0 });
    rings.push({ cx: originX + dist / 2, cy: y0 + dist * 0.88, d, nx: 0, ny: 0 });
  } else {
    for (let index = 0; index < n; index += 1) {
      const col = index % usedCols;
      const row = Math.floor(index / usedCols);
      rings.push({ cx: originX + col * dist, cy: pad + d / 2 + row * dist, d, nx: 0, ny: 0 });
    }
  }
  const cx = rings.reduce((sum, ring) => sum + ring.cx, 0) / rings.length;
  const cy = rings.reduce((sum, ring) => sum + ring.cy, 0) / rings.length;
  for (const ring of rings) {
    const dx = ring.cx - cx;
    const dy = ring.cy - cy;
    const len = Math.hypot(dx, dy) || 1;
    const nudge = n === 1 ? 0 : d * (n <= 3 ? 0.2 : 0.08);
    ring.nx = (dx / len) * nudge;
    ring.ny = (dy / len) * nudge;
  }
  // Apply each circle's own size around its centre; spacing stays based on the layout diameter.
  for (let index = 0; index < rings.length; index += 1) rings[index].d = d * scaleOf(index);
  let maxX = pad;
  let maxY = pad;
  for (const ring of rings) {
    maxX = Math.max(maxX, ring.cx + ring.d / 2);
    maxY = Math.max(maxY, ring.cy + ring.d / 2);
  }
  let plus: Box | null = null;
  if (canCreate) {
    const openCell = n !== 3 && n % usedCols !== 0;
    if (openCell) {
      const col = n % usedCols;
      const row = Math.floor(n / usedCols);
      plus = { cx: originX + col * dist, cy: pad + d / 2 + row * dist, d: Math.min(plusD, d * 0.78), nx: 0, ny: 0 };
      maxX = Math.max(maxX, plus.cx + plus.d / 2);
      maxY = Math.max(maxY, plus.cy + plus.d / 2);
    } else if (maxX + 12 + plusD <= width - 6) {
      const mid = (pad + maxY) / 2;
      plus = { cx: maxX + 12 + plusD / 2, cy: Math.max(pad + plusD / 2, mid), d: plusD, nx: 0, ny: 0 };
      maxX = plus.cx + plusD / 2;
      maxY = Math.max(maxY, plus.cy + plusD / 2);
    } else {
      plus = { cx: (pad + maxX) / 2, cy: maxY + 16 + plusD / 2, d: plusD, nx: 0, ny: 0 };
      maxY = plus.cy + plusD / 2;
      maxX = Math.max(maxX, plus.cx + plusD / 2);
    }
  }
  const shift = Math.max(0, (width - pad - maxX) / 2);
  if (shift > 1) {
    for (const ring of rings) ring.cx += shift;
    if (plus) plus.cx += shift;
  }
  let minX = Infinity;
  let minY = Infinity;
  maxX = -Infinity;
  maxY = -Infinity;
  for (const ring of plus ? [...rings, plus] : rings) {
    minX = Math.min(minX, ring.cx - ring.d / 2);
    minY = Math.min(minY, ring.cy - ring.d / 2);
    maxX = Math.max(maxX, ring.cx + ring.d / 2);
    maxY = Math.max(maxY, ring.cy + ring.d / 2);
  }
  if (rings.length === 0 && !plus) {
    minX = 0;
    minY = 0;
    maxX = 0;
    maxY = 0;
  }
  const edge = 6;
  const contentW = maxX - minX;
  if (contentW > width - edge * 2 && contentW > 0) {
    // Something (usually a circle grown past 1x) sticks out: shrink everything evenly about the
    // content centre so nothing clips and the relative circle sizes stay the same.
    const k = (width - edge * 2) / contentW;
    const ox = (minX + maxX) / 2;
    const oy = minY;
    for (const ring of plus ? [...rings, plus] : rings) {
      ring.cx = ox + (ring.cx - ox) * k;
      ring.cy = oy + (ring.cy - oy) * k;
      ring.d *= k;
      ring.nx *= k;
      ring.ny *= k;
    }
    minX = ox + (minX - ox) * k;
    maxX = ox + (maxX - ox) * k;
    maxY = oy + (maxY - oy) * k;
  }
  let dx = 0;
  let dy = Math.max(0, edge - minY);
  if (maxX - minX <= width - edge * 2) dx = (width - (maxX - minX)) / 2 - minX;
  else dx = edge - minX;
  if (dx !== 0 || dy !== 0) {
    for (const ring of rings) {
      ring.cx += dx;
      ring.cy += dy;
    }
    if (plus) {
      plus.cx += dx;
      plus.cy += dy;
    }
    maxY += dy;
  }
  return { height: Math.ceil(maxY + pad), rings, plus };
}

/**
 * Homepage circle sizing: each circle grows smoothly with how many people are in it.
 * Clamped logarithmic curve, about 0.86x of the base diameter for a 1-person circle up to
 * 1.18x at 200+ people, so 3 -> 15 -> 50 -> 200 is clearly visible without tiny circles
 * becoming hard to read/tap or big circles swallowing their neighbours.
 */
const SIZE_MIN_SCALE = 0.86;
const SIZE_MAX_SCALE = 1.18;
const SIZE_FULL_AT = 200;

export function circleSizeScale(circle: Pick<ClusterCircle, "memberCount">) {
  // Member list privacy hides the count (null): keep a neutral size so nothing leaks.
  if (circle.memberCount == null || !Number.isFinite(circle.memberCount)) return 1;
  const n = Math.max(1, circle.memberCount);
  const t = Math.min(1, Math.log(n) / Math.log(SIZE_FULL_AT));
  return SIZE_MIN_SCALE + (SIZE_MAX_SCALE - SIZE_MIN_SCALE) * t;
}

function sharedLine(overlap: ClusterOverlap) {
  const names = overlap.pros.map((pro) => pro.name.split(" ")[0]).slice(0, 3);
  const extra = overlap.pros.length - names.length;
  const count = `${overlap.pros.length} shared ${overlap.pros.length === 1 ? "pro" : "pros"}`;
  return `${count} · ${names.join(", ")}${extra > 0 ? ` +${extra}` : ""}`;
}

function useFineHover() {
  const [fine, setFine] = useState(() =>
    typeof window !== "undefined" && window.matchMedia("(hover: hover) and (pointer: fine)").matches,
  );
  useEffect(() => {
    const query = window.matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => setFine(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return fine;
}

function useNarrowScreen() {
  const [narrow, setNarrow] = useState(() =>
    typeof window !== "undefined" && window.matchMedia("(max-width: 959px)").matches,
  );
  useEffect(() => {
    const query = window.matchMedia("(max-width: 959px)");
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return narrow;
}

function ProLine({ pro }: { pro: ClusterPro }) {
  return (
    <Link className="preview-pro" to={`/sitters/${pro.id}`} data-testid="preview-pro">
      <span className="overlap-face" aria-hidden="true">{initials(pro.name)}</span>
      <span className="preview-copy">
        <strong>{pro.name}</strong>
        {pro.topPro && <TopProBadge />}
        {pro.companyName && <span className="preview-company">{pro.companyName}</span>}
        {pro.service && <span className="preview-service">{pro.service}</span>}
      </span>
    </Link>
  );
}

export function CircleCluster({
  circles,
  overlaps,
  canCreate,
  directOpen = false,
}: {
  circles: ClusterCircle[];
  overlaps: ClusterOverlap[];
  canCreate: boolean;
  directOpen?: boolean;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const leaveTimer = useRef<number | null>(null);
  const [width, setWidth] = useState(() =>
    typeof window !== "undefined" && window.matchMedia("(min-width: 960px)").matches ? 960 : 360,
  );
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const fineHover = useFineHover();
  const narrowScreen = useNarrowScreen();
  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const measure = () => setWidth(node.clientWidth || 360);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => () => {
    if (leaveTimer.current) window.clearTimeout(leaveTimer.current);
  }, []);

  const tapMode = !directOpen && (!fineHover || narrowScreen);
  const columns = Math.min(8, circles.length) <= 6 || width < 760 ? 2 : 3;
  const shown = arrange(circles.slice(0, 8), overlaps, columns);
  const scales = shown.map((circle) => circleSizeScale(circle));
  const placed = layout(shown.length, width, canCreate, scales);
  const byId = new Map(shown.map((circle, index) => [circle.id, { circle, index, box: placed.rings[index] } satisfies Placed]));
  const visibleOverlaps = directOpen
    ? []
    : overlaps
        .filter((overlap) => byId.has(overlap.clubs[0]) && byId.has(overlap.clubs[1]) && overlap.pros.length > 0)
        .slice(0, 6);
  const open = visibleOverlaps.find((overlap) => overlap.clubs.join("|") === openKey) ?? null;
  const previewId = directOpen ? null : pinnedId ?? (tapMode ? null : hoverId);
  const preview = previewId ? shown.find((circle) => circle.id === previewId) ?? null : null;
  const lit = new Set<string>();
  if (preview) lit.add(preview.id);
  else if (open) for (const id of open.clubs) lit.add(id);

  function clearLeave() {
    if (leaveTimer.current) window.clearTimeout(leaveTimer.current);
    leaveTimer.current = null;
  }

  function armHover(id: string) {
    if (tapMode) return;
    clearLeave();
    setOpenKey(null);
    setPinnedId(null);
    setHoverId(id);
  }

  function scheduleLeave() {
    if (tapMode) return;
    clearLeave();
    leaveTimer.current = window.setTimeout(() => setHoverId(null), 280);
  }

  function toggleCircle(id: string) {
    clearLeave();
    setHoverId(null);
    setOpenKey(null);
    setPinnedId((current) => (current === id ? null : id));
  }

  function toggleOverlap(key: string) {
    clearLeave();
    setHoverId(null);
    setPinnedId(null);
    setOpenKey((current) => (current === key ? null : key));
  }

  useEffect(() => {
    if (pinnedId || openKey) panelRef.current?.scrollIntoView({ block: "end" });
  }, [pinnedId, openKey, preview?.id]);

  function visualEnds(overlap: ClusterOverlap) {
    const first = byId.get(overlap.clubs[0]);
    const second = byId.get(overlap.clubs[1]);
    if (!first?.box || !second?.box) return null;
    const firstLeft = first.box.cx < second.box.cx || (first.box.cx === second.box.cx && first.box.cy <= second.box.cy);
    return firstLeft ? { left: first, right: second } : { left: second, right: first };
  }

  return (
    <section className="cluster-card" data-testid="circle-cluster">
      <div ref={frame} className="cluster" style={{ height: placed.height }}>
        {shown.map((circle, index) => {
          const box = placed.rings[index];
          if (!box) return null;
          const tone = circleTone(circle.id, circle.color);
          const key = circleColorKey(circle.id, circle.color);
          const style = { width: box.d, height: box.d, left: box.cx - box.d / 2, top: box.cy - box.d / 2 };
          const unread = circle.unreadCount ?? 0;
          const customers = circle.customersServedCount;
          const customerBit = typeof customers === "number" ? `, ${customerPhrase(customers)}` : "";
          const base = countLine(circle);
          const label = `${circle.name}${base ? `, ${base}` : ""}${customerBit}${unread > 0 ? `, ${unread} new` : ""}`;
          const copy = (
            <span className="ring-copy" style={{ transform: `translate(${box.nx}px, ${box.ny}px)` }}>
              <span className="ring-name">{circle.name}</span>
              <span className="ring-meta">{countLine(circle)}</span>
            </span>
          );
          return (
            <span key={circle.id}>
              <span
                className={lit.has(circle.id) ? "ring-fill on" : "ring-fill"}
                style={{ ...style, borderColor: tone.stroke, background: tone.fill, ["--ring" as string]: tone.stroke } as CSSProperties}
              />
              {tapMode ? (
                <button
                  type="button"
                  className="ring"
                  style={style}
                  data-testid="circle-ring"
                  data-circle={circle.id}
                  data-color={key}
                  data-unread={unread}
                  data-scale={(scales[index] ?? 1).toFixed(3)}
                  aria-label={label}
                  aria-expanded={preview?.id === circle.id}
                  onClick={() => toggleCircle(circle.id)}
                >
                  {copy}
                </button>
              ) : (
                <Link
                  className="ring"
                  to={`/clubs/${circle.id}`}
                  style={style}
                  data-testid="circle-ring"
                  data-circle={circle.id}
                  data-color={key}
                  data-unread={unread}
                  data-scale={(scales[index] ?? 1).toFixed(3)}
                  aria-label={label}
                  onMouseEnter={() => armHover(circle.id)}
                  onMouseLeave={scheduleLeave}
                >
                  {copy}
                </Link>
              )}
              {unread > 0 && (
                <span
                  className="unread-badge"
                  data-testid="unread-badge"
                  data-circle={circle.id}
                  style={{ left: box.cx, top: box.cy - box.d / 2 + 8 }}
                >
                  {unread > 9 ? "9+" : unread}
                </span>
              )}
              {typeof customers === "number" && (
                <span
                  className="customer-badge"
                  data-testid="customer-badge"
                  data-circle={circle.id}
                  style={{ left: box.cx, top: box.cy + box.d / 2 - 4 }}
                  aria-label={customerPhrase(customers)}
                >
                  {customers > 9 ? "9+" : customers}
                </span>
              )}
            </span>
          );
        })}
        {visibleOverlaps.map((overlap) => {
          const left = byId.get(overlap.clubs[0])?.box;
          const right = byId.get(overlap.clubs[1])?.box;
          if (!left || !right) return null;
          const key = overlap.clubs.join("|");
          const midX = (left.cx + right.cx) / 2;
          const midY = (left.cy + right.cy) / 2;
          const gx = placed.rings.reduce((sum, ring) => sum + ring.cx, 0) / placed.rings.length;
          const gy = placed.rings.reduce((sum, ring) => sum + ring.cy, 0) / placed.rings.length;
          const dx = gx - midX;
          const dy = gy - midY;
          const span = Math.hypot(dx, dy) || 1;
          const slide = Math.min(shown.length <= 3 ? 28 : 14, span);
          return (
            <button
              key={key}
              type="button"
              className={openKey === key ? "overlap-node on" : "overlap-node"}
              style={{ left: midX + (dx / span) * slide, top: midY + (dy / span) * slide }}
              aria-label={sharedLine(overlap)}
              onClick={() => toggleOverlap(key)}
            >
              {overlap.pros.slice(0, 2).map((pro) => (
                <span key={pro.id} className="overlap-face">{initials(pro.name)}</span>
              ))}
            </button>
          );
        })}
        {canCreate && placed.plus && (
          <Link
            className="ring ring-new"
            to="/clubs/new"
            style={{
              width: placed.plus.d,
              height: placed.plus.d,
              left: placed.plus.cx - placed.plus.d / 2,
              top: placed.plus.cy - placed.plus.d / 2,
            }}
          >
            <span className="ring-copy">
              <span className="ring-plus" aria-hidden="true">+</span>
              <span className="ring-name">New circle</span>
            </span>
          </Link>
        )}
      </div>
      {(preview || open) && (
        <div ref={panelRef} className="cluster-panel">
          {preview && (
            <div
              className="circle-preview"
              data-testid="circle-preview"
              data-circle={preview.id}
              data-color={circleColorKey(preview.id, preview.color)}
              style={{ ["--accent" as string]: circleTone(preview.id, preview.color).stroke } as CSSProperties}
              onMouseEnter={() => armHover(preview.id)}
              onMouseLeave={scheduleLeave}
            >
              <div className="spread">
                <strong>{preview.name}</strong>
                <Link className="btn btn-primary" to={`/clubs/${preview.id}`} data-testid="open-circle">Open circle</Link>
              </div>
              <AreaBadge area={circleAreaLabel(preview.area, preview.city)} />
              <div className="circle-preview-list">
                {(preview.pros ?? []).map((pro) => <ProLine key={pro.id} pro={pro} />)}
                {(preview.pros ?? []).length === 0 && <p className="muted">No pros in this circle yet.</p>}
              </div>
            </div>
          )}
          {open && !preview && (
            <div className="overlap-panel" data-testid="overlap-panel" onMouseEnter={clearLeave} onMouseLeave={scheduleLeave}>
              {open.pros.map((pro) => <ProLine key={pro.id} pro={pro} />)}
            </div>
          )}
        </div>
      )}
      {shown.length < circles.length && (
        <p className="small muted" style={{ padding: "0 8px 8px" }}>
          {circles.length - shown.length} more {circles.length - shown.length === 1 ? "circle is" : "circles are"} in the list below.
        </p>
      )}
      {visibleOverlaps.length > 0 && (
        <div className="overlap-bridge">
          {visibleOverlaps.map((overlap) => {
            const key = overlap.clubs.join("|");
            const ends = visualEnds(overlap);
            if (!ends) return null;
            const leftTone = circleTone(ends.left.circle.id, ends.left.circle.color);
            const rightTone = circleTone(ends.right.circle.id, ends.right.circle.color);
            const leftKey = circleColorKey(ends.left.circle.id, ends.left.circle.color);
            const rightKey = circleColorKey(ends.right.circle.id, ends.right.circle.color);
            return (
              <button
                key={key}
                type="button"
                className={openKey === key ? "overlap-pill on" : "overlap-pill"}
                data-testid="overlap-pill"
                data-left={leftKey}
                data-right={rightKey}
                style={{ ["--pill-left" as string]: leftTone.stroke, ["--pill-right" as string]: rightTone.stroke } as CSSProperties}
                aria-label={sharedLine(overlap)}
                onClick={() => toggleOverlap(key)}
              >
                <span className="overlap-faces" aria-hidden="true">
                  {overlap.pros.slice(0, 3).map((pro) => (
                    <span key={pro.id} className="overlap-face">{initials(pro.name)}</span>
                  ))}
                </span>
                <span className="overlap-text">
                  {sharedLine(overlap)}
                  <span className="overlap-names">
                    <span className="tone-dot" style={{ background: leftTone.stroke }} data-testid="pill-dot-left" />
                    <span>{ends.left.circle.name}</span>
                    <span className="tone-dot" style={{ background: rightTone.stroke }} data-testid="pill-dot-right" />
                    <span>{ends.right.circle.name}</span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
      {shown.length > 0 && (
        <div className="circle-links">
          {shown.map((circle) => {
            const tone = circleTone(circle.id, circle.color);
            return (
              <Link
                key={circle.id}
                className="circle-chip"
                to={`/clubs/${circle.id}`}
                data-testid="circle-chip"
                data-circle={circle.id}
                data-color={circleColorKey(circle.id, circle.color)}
                style={{ borderColor: tone.stroke, background: tone.fill }}
              >
                <span className="tone-dot" style={{ background: tone.stroke }} />
                {circle.name}
                {circleAreaLabel(circle.area, circle.city) ? ` · ${circleAreaLabel(circle.area, circle.city)}` : ""}
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
