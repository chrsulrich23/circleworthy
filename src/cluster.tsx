import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { circleColorKey, circleTone } from "../shared/circle-color";
import { circleAreaLabel } from "../shared/circle-area";
import { sharedCirclesLabel, sharedProsAcrossCircles, sharedProsCountLabel } from "../shared/shared-pros";
import { AreaBadge, TopProBadge } from "./ui";
import { RoleBadge } from "./role-badge";
import { memberSinceLabel } from "./format";

export type ClusterPro = {
  id: string;
  name: string;
  companyName?: string | null;
  service?: string | null;
  topPro?: boolean;
  vouchCount?: number;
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
  members?: { id: string; name: string; createdAt?: string | null }[];
  membersPrivate?: boolean;
  unreadCount?: number;
  customersServedCount?: number;
};

export type ClusterOverlap = {
  clubs: [string, string];
  pros: ClusterPro[];
  members?: { id: string; name: string; createdAt?: string | null }[];
};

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

function ProLine({ pro }: { pro: ClusterPro }) {
  return (
    <Link className="preview-pro" to={`/sitters/${pro.id}`} data-testid="preview-pro">
      <span className="overlap-face" aria-hidden="true">{initials(pro.name)}</span>
      <span className="preview-copy">
        <strong>{pro.name}</strong>
        <RoleBadge role="sitter" />
        {pro.topPro && <TopProBadge />}
        {pro.companyName && <span className="preview-company">{pro.companyName}</span>}
        {pro.service && <span className="preview-service">{pro.service}</span>}
      </span>
    </Link>
  );
}

function MemberLine({ member }: { member: { id: string; name: string; createdAt?: string | null } }) {
  const since = memberSinceLabel(member.createdAt);
  return (
    <p className="preview-pro" data-testid="preview-member">
      <span className="overlap-face" aria-hidden="true">{initials(member.name)}</span>
      <span className="preview-copy">
        <strong>{member.name}</strong>
        <RoleBadge role="parent" />
        {since && <span className="preview-service" data-testid="member-since">{since}</span>}
      </span>
    </p>
  );
}

const PREVIEW_FOLD = 5;
const SHARED_FOLD = 5;

function useNarrowPreview() {
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 720px)").matches);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 720px)");
    const sync = () => setNarrow(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  return narrow;
}

function FoldPreviewList<T extends { id: string }>({
  items,
  render,
  testId,
  resetKey,
}: {
  items: T[];
  render: (item: T) => ReactNode;
  testId: string;
  resetKey: string;
}) {
  const narrow = useNarrowPreview();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [resetKey]);
  const fold = narrow && items.length > PREVIEW_FOLD;
  const shown = fold && !open ? items.slice(0, PREVIEW_FOLD) : items;
  return (
    <>
      {shown.map((item) => render(item))}
      {fold && (
        <button className="btn btn-ghost preview-fold" type="button" data-testid={testId} onClick={() => setOpen((value) => !value)}>
          {open ? "Show fewer" : `Show all (${items.length})`}
        </button>
      )}
    </>
  );
}

function SharedProsStrip({ circles }: { circles: ClusterCircle[] }) {
  const shared = sharedProsAcrossCircles(circles);
  const narrow = useNarrowPreview();
  const [open, setOpen] = useState(false);
  if (shared.length === 0) return null;
  const fold = narrow && shared.length > SHARED_FOLD;
  const shown = fold && !open ? shared.slice(0, SHARED_FOLD) : shared;
  return (
    <section className="shared-pros-strip" data-testid="shared-pros-strip">
      <div className="shared-pros-head">
        <h3>Shared across your circles</h3>
        <span className="shared-pros-count" data-testid="shared-pros-count">{sharedProsCountLabel(shared.length)}</span>
      </div>
      <div className="shared-pros-list">
        {shown.map((pro) => {
          const trade = pro.service || pro.companyName || "";
          const names = pro.circles.map((circle) => circle.name).join(" · ");
          return (
            <Link
              key={pro.id}
              className="shared-pro-item"
              to={`/sitters/${pro.id}`}
              data-testid="shared-pro-item"
              data-pro={pro.id}
              title={names}
            >
              <span className="overlap-face" aria-hidden="true">{initials(pro.name)}</span>
              <span className="shared-pro-copy">
                <strong>{trade ? `${pro.name} · ${trade}` : pro.name}</strong>
                <span className="shared-pro-meta">
                  <span className="shared-pro-dots" aria-hidden="true">
                    {pro.circles.map((circle) => (
                      <span
                        key={circle.id}
                        className="tone-dot"
                        data-testid="shared-pro-dot"
                        data-circle={circle.id}
                        style={{ background: circleTone(circle.id, circle.color).stroke }}
                      />
                    ))}
                  </span>
                  <span>{sharedCirclesLabel(pro.circles.length)}</span>
                </span>
                <span className="shared-pro-names">{names}</span>
              </span>
            </Link>
          );
        })}
      </div>
      {fold && (
        <button
          className="btn btn-ghost preview-fold"
          type="button"
          data-testid="shared-pros-more"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? "Show fewer" : `Show all (${shared.length})`}
        </button>
      )}
    </section>
  );
}

export function CircleCluster({
  circles,
  canCreate,
  directOpen = false,
}: {
  circles: ClusterCircle[];
  overlaps: ClusterOverlap[];
  canCreate: boolean;
  directOpen?: boolean;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const leaveTimer = useRef<number | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  useEffect(() => () => {
    if (leaveTimer.current) window.clearTimeout(leaveTimer.current);
  }, []);

  const tapMode = !directOpen;
  const shown = circles.slice(0, 8);
  const previewId = directOpen ? null : pinnedId ?? (tapMode ? null : hoverId);
  const preview = previewId ? shown.find((circle) => circle.id === previewId) ?? null : null;
  const lit = new Set<string>();
  if (preview) lit.add(preview.id);

  function clearLeave() {
    if (leaveTimer.current) window.clearTimeout(leaveTimer.current);
    leaveTimer.current = null;
  }

  function armHover(id: string) {
    if (tapMode) return;
    clearLeave();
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
    setPinnedId((current) => (current === id ? null : id));
  }

  useEffect(() => {
    if (pinnedId) panelRef.current?.scrollIntoView({ block: "end" });
  }, [pinnedId, preview?.id]);

  return (
    <section className="cluster-card" data-testid="circle-cluster">
      <div className="cluster">
        {shown.map((circle) => {
          const tone = circleTone(circle.id, circle.color);
          const key = circleColorKey(circle.id, circle.color);
          const unread = circle.unreadCount ?? 0;
          const customers = circle.customersServedCount;
          const customerBit = typeof customers === "number" ? `, ${customerPhrase(customers)}` : "";
          const base = countLine(circle);
          const label = `${circle.name}${base ? `, ${base}` : ""}${customerBit}${unread > 0 ? `, ${unread} new` : ""}`;
          const selected = preview?.id === circle.id;
          const copy = (
            <span className="ring-copy">
              <span className="ring-name">{circle.name}</span>
              <span className="ring-meta">{countLine(circle)}</span>
            </span>
          );
          return (
            <span key={circle.id} className="cluster-slot">
              <span
                className={lit.has(circle.id) ? "ring-fill on" : "ring-fill"}
                style={{ borderColor: tone.stroke, background: tone.fill, ["--ring" as string]: tone.stroke } as CSSProperties}
              />
              {tapMode ? (
                <button
                  type="button"
                  className={selected ? "ring on" : "ring"}
                  data-testid="circle-ring"
                  data-circle={circle.id}
                  data-color={key}
                  data-unread={unread}
                  aria-label={label}
                  aria-expanded={selected}
                  onClick={() => toggleCircle(circle.id)}
                >
                  {copy}
                </button>
              ) : (
                <Link
                  className="ring"
                  to={`/clubs/${circle.id}`}
                  data-testid="circle-ring"
                  data-circle={circle.id}
                  data-color={key}
                  data-unread={unread}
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
                >
                  {unread > 9 ? "9+" : unread}
                </span>
              )}
              {typeof customers === "number" && (
                <span
                  className="customer-badge"
                  data-testid="customer-badge"
                  data-circle={circle.id}
                  aria-label={customerPhrase(customers)}
                >
                  {customers > 9 ? "9+" : customers}
                </span>
              )}
            </span>
          );
        })}
        {canCreate && (
          <span className="cluster-slot">
            <Link className="ring ring-new" to="/clubs/new">
              <span className="ring-copy">
                <span className="ring-plus" aria-hidden="true">+</span>
                <span className="ring-name">New circle</span>
              </span>
            </Link>
          </span>
        )}
      </div>
      {preview && (
        <div ref={panelRef} className="cluster-panel">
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
              <h3 className="preview-heading" data-testid="preview-pros-heading">Pros</h3>
              <FoldPreviewList
                items={preview.pros ?? []}
                resetKey={`${preview.id}-pros`}
                testId="preview-pros-more"
                render={(pro) => <ProLine key={pro.id} pro={pro} />}
              />
              {(preview.pros ?? []).length === 0 && <p className="muted">No pros in this circle yet.</p>}
              <h3 className="preview-heading" data-testid="preview-members-heading">Members</h3>
              <FoldPreviewList
                items={preview.members ?? []}
                resetKey={`${preview.id}-members`}
                testId="preview-members-more"
                render={(member) => <MemberLine key={member.id} member={member} />}
              />
              {(preview.members ?? []).length === 0 && (
                <p className="muted">{preview.memberCount == null ? "Private member list" : "No members listed for this circle."}</p>
              )}
            </div>
          </div>
        </div>
      )}
      {!directOpen && <SharedProsStrip circles={circles} />}
      {shown.length < circles.length && (
        <p className="small muted" style={{ padding: "0 8px 8px" }}>
          {circles.length - shown.length} more {circles.length - shown.length === 1 ? "circle is" : "circles are"} in the list below.
        </p>
      )}
    </section>
  );
}
