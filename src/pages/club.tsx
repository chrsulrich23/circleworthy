import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { brand } from "../../shared/brand";
import { circleColorKey, circleTone, type CircleColorKey } from "../../shared/circle-color";
import { areaPhrase } from "../../shared/place";
import { PhotoGrid } from "../gallery";
import { ColorSwatches } from "../colors";
import { api, ApiError } from "../api";
import { useAuth } from "../auth";
import { childLabel, dollarsToCents, formatDate, formatTime, isoOffset, memberSinceLabel, money, statusLabel } from "../format";
import { ballparkNote, chargeLabel } from "../../shared/price";
import { PriceGapFlag, PriceTag } from "../price";
import { byName, catalog } from "../../shared/catalog";
import { SpecialtyPicker, SpecialtyTags } from "../specialties";
import { hoursBetween } from "../../shared/time";
import { circleAreaLabel } from "../../shared/circle-area";
import { circleContexts, circleGroups, circleIsSocial, homeownerCircleGroups } from "../../shared/groups";
import { AreaCityField } from "../area-city";
import { ratingTier, type ProScore } from "../../shared/score";
import type { Booking, Child, ServiceCategory, StillVouch } from "../types";
import { StillVouchCard } from "../pro-demo";
import { FieldInputs, detailPayload } from "../fields";
import { CheckInButton } from "../checkin";
import { InviteBrand, InviteLink, liveLinkUrl } from "../invite-link";
import { InvitePro } from "../invite-pro";
import { ShareToCircles } from "../share";
import { QuoteRequest } from "../quote";
import { SocialLinks, TrustLine } from "../trust";
import { AccessDenied, AreaBadge, Avatar, ErrorNote, ScoreLine, StatusPill, TopProBadge, messageOf, useTitle } from "../ui";
import { askCategories } from "../../shared/ask";
import { priceSentimentLabel, type VouchTag, type VouchTagRollup } from "../../shared/vouch";
import { ProVouchBadges, VouchTagLine } from "../vouch-form";
import { RoleBadge } from "../role-badge";

type ProCard = {
  id: string;
  name: string;
  companyName?: string | null;
  photoUrl: string | null;
  hourlyRateCents: number | null;
  pricingMode?: string | null;
  priceMinCents?: number | null;
  priceMaxCents?: number | null;
  estimateNote?: string | null;
  note: string | null;
  recommendedBy?: string | null;
  areaLine?: string | null;
  coverage?: "in" | "out" | "unknown";
  sharedFrom?: string | null;
  vouches?: { name: string; body: string; mine?: boolean; priceSentiment?: string | null; tags?: VouchTag[] }[];
  vouchTags?: VouchTagRollup[];
  priceGap?: boolean;
  lastActiveAt?: string | null;
  stillVouch?: StillVouch | null;
  flaggedByMe?: boolean;
  flags?: { name: string; note: string }[];
  actions?: { remove: boolean; unvouch: boolean; hide: boolean; flag: boolean };
  services?: { slug?: string; name: string; rateLabel: string; subServices?: string[] }[];
  licensed?: boolean;
  insured?: boolean;
  licenseVerified?: boolean;
  insuredThrough?: string | null;
  priceRangeLabel?: string | null;
  freeEstimates?: boolean;
  typicalReply?: string | null;
  careOnly?: boolean;
  facebookUrl?: string | null;
  instagramUrl?: string | null;
  topPro?: boolean;
} & Partial<ProScore>;

type ClubPayload = {
  club: {
    id: string;
    name: string;
    description: string;
    category: string;
    categoryName: string;
    city: string | null;
    area?: string | null;
    color?: string | null;
    kind?: "friends" | "business" | "agents";
    businessName?: string | null;
    parentClubId?: string | null;
    joinPolicy?: "auto" | "approval";
    invitePolicy?: "members" | "owners";
    hideMembers?: boolean;
  };
  viewer: "parent" | "sitter";
  isAdmin: boolean;
  myProfileHidden?: boolean;
  rosterHidden?: boolean;
  memberCount?: number | null;
  customersServedCount?: number;
  invitedBy?: { name: string } | null;
  myVouches?: { name: string; body: string }[];
  myJobs?: Booking[];
  completed?: {
    id: string;
    date: string;
    categoryName: string | null;
    providerName: string;
    companyName: string | null;
    memberFirstName: string;
    summary: string | null;
    photos: { id: string; photoUrl: string; caption?: string | null }[];
  }[];
  members: { id: string; name: string; photoUrl: string | null; city: string | null; isAdmin: boolean; facebookUrl?: string | null; instagramUrl?: string | null; referredBy?: { id: string; name: string | null } | null; profileHidden?: boolean; createdAt?: string | null }[];
  providers: ProCard[];
  hidden?: { id: string; name: string }[];
  shareTargets?: { id: string; name: string; kind?: string }[];
  importable?: { id: string; name: string; photoUrl: string | null; sourceId: string; sourceName: string; services?: { slug: string; name: string }[]; serviceLabel?: string; companyName?: string | null }[];
  posts: {
    id: string;
    body: string;
    kind?: "ask" | "note";
    categoryName?: string | null;
    createdAt: string;
    author: { id: string | null; name: string; photoUrl: string | null };
    recommendations?: { id: string; providerId: string | null; name: string; photoUrl: string | null; phone: string | null; by: string }[];
  }[];
  invites: { token: string; code?: string | null; role: string; url: string; phone?: string | null }[];
  requests?: { id: string; name: string; email: string }[];
  referrals?: { agentId: string; name: string; count: number }[];
  agentGroups?: { id: string; name: string; memberCount: number }[];
};

function ProActions({ clubId, clubName, pro, onDone }: { clubId: string; clubName: string; pro: ProCard; onDone: () => void }) {
  const actions = pro.actions ?? { remove: false, unvouch: false, hide: false, flag: false };
  const [mode, setMode] = useState<null | "remove" | "vouch" | "hide" | "flag">(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!actions.remove && !actions.unvouch && !actions.hide && !actions.flag) return null;

  async function act(path: string, method: "POST" | "DELETE", body?: unknown) {
    setBusy(true);
    setError(null);
    try {
      await api(path, { method, body });
      setMode(null);
      setNote("");
      onDone();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pro-actions" data-testid={`pro-actions-${pro.id}`}>
      {actions.remove && mode !== "remove" && (
        <button className="btn btn-danger" type="button" data-testid="remove-pro" onClick={() => setMode("remove")}>Remove from circle</button>
      )}
      {actions.unvouch && mode !== "vouch" && (
        <button className="btn btn-ghost" type="button" data-testid="remove-vouch" onClick={() => setMode("vouch")}>Remove my vouch</button>
      )}
      {actions.hide && mode !== "hide" && (
        <button className="btn btn-ghost" type="button" data-testid="hide-pro" onClick={() => setMode("hide")}>Hide from my list</button>
      )}
      {actions.flag && mode !== "flag" && (
        <button className="btn btn-ghost" type="button" data-testid="flag-pro" onClick={() => setMode("flag")}>{pro.flaggedByMe ? "Update flag" : "Flag for circle owner"}</button>
      )}
      {mode === "remove" && (
        <div className="confirm-panel" data-testid="confirm-remove">
          <p>Remove {pro.name} from {clubName}? They stay on {brand.name}, and they stay in every other circle.</p>
          <div className="row">
            <button className="btn btn-danger" type="button" disabled={busy} onClick={() => act(`/api/clubs/${clubId}/providers/${pro.id}`, "DELETE")}>{busy ? "Removing…" : "Remove"}</button>
            <button className="btn btn-ghost" type="button" onClick={() => setMode(null)}>Cancel</button>
          </div>
        </div>
      )}
      {mode === "vouch" && (
        <div className="confirm-panel" data-testid="confirm-unvouch">
          <p>Take back your vouch for {pro.name}? If nobody else in {clubName} has vouched for them, they leave this circle. Their profile and their other circles stay.</p>
          <div className="row">
            <button className="btn btn-danger" type="button" disabled={busy} onClick={() => act(`/api/clubs/${clubId}/providers/${pro.id}/vouch`, "DELETE")}>{busy ? "Removing…" : "Remove my vouch"}</button>
            <button className="btn btn-ghost" type="button" onClick={() => setMode(null)}>Cancel</button>
          </div>
        </div>
      )}
      {mode === "hide" && (
        <div className="confirm-panel" data-testid="confirm-hide">
          <p>Hide {pro.name} from your list in {clubName}? Everyone else still sees them.</p>
          <div className="row">
            <button className="btn btn-primary" type="button" disabled={busy} onClick={() => act(`/api/clubs/${clubId}/providers/${pro.id}/hide`, "POST")}>{busy ? "Hiding…" : "Hide"}</button>
            <button className="btn btn-ghost" type="button" onClick={() => setMode(null)}>Cancel</button>
          </div>
        </div>
      )}
      {mode === "flag" && (
        <form className="flag-box" data-testid="flag-form" onSubmit={(event) => {
          event.preventDefault();
          void act(`/api/clubs/${clubId}/providers/${pro.id}/flag`, "POST", { note });
        }}>
          <label className="field">
            <span>Note for the circle owner</span>
            <textarea value={note} onChange={(event) => setNote(event.target.value)} required maxLength={280} placeholder="What should the circle owner know?" />
          </label>
          <div className="row">
            <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? "Sending…" : "Send flag"}</button>
            <button className="btn btn-ghost" type="button" onClick={() => setMode(null)}>Cancel</button>
          </div>
        </form>
      )}
      <ErrorNote error={error} />
    </div>
  );
}

type CircleNote = {
  id: string;
  body: string;
  createdAt: string;
  mine: boolean;
  canDelete: boolean;
  author: { id: string | null; name: string; photoUrl: string | null };
  pro: { id: string; name: string } | null;
};

function MemberNotes({ clubId, pros }: { clubId: string; pros: { id: string; name: string }[] }) {
  const [notes, setNotes] = useState<CircleNote[]>([]);
  const [body, setBody] = useState("");
  const [providerId, setProviderId] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editBody, setEditBody] = useState("");
  const [editPro, setEditPro] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function load() {
    api<{ notes: CircleNote[] }>(`/api/clubs/${clubId}/notes`).then((data) => setNotes(data.notes)).catch((err) => setError(messageOf(err)));
  }
  useEffect(load, [clubId]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/api/clubs/${clubId}/notes`, { body: { body, providerId: providerId || null } });
      setBody("");
      setProviderId("");
      load();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function update(noteId: string) {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/clubs/${clubId}/notes/${noteId}`, { method: "PATCH", body: { body: editBody, providerId: editPro || null } });
      setEditing(null);
      load();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(noteId: string) {
    setError(null);
    try {
      await api(`/api/clubs/${clubId}/notes/${noteId}`, { method: "DELETE" });
      load();
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <section className="card stack" style={{ padding: 16 }} data-testid="member-notes">
      <div className="spread">
        <h2>Members-only notes</h2>
      </div>
      <p className="privacy-badge" data-testid="member-notes-lock">Members only — pros never see these notes.</p>
      <form className="stack" onSubmit={save}>
        <label className="field">
          <span>A note for the circle</span>
          <textarea value={body} onChange={(event) => setBody(event.target.value)} required maxLength={500} placeholder="Diego prefers texts after 5pm; charged us $65 for half an acre." />
        </label>
        <label className="field">
          <span>Tag a pro, optional</span>
          <select value={providerId} onChange={(event) => setProviderId(event.target.value)}>
            <option value="">No pro tagged</option>
            {pros.map((pro) => (
              <option key={pro.id} value={pro.id}>{pro.name}</option>
            ))}
          </select>
        </label>
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Post note"}</button>
      </form>
      <div className="feed">
        {notes.map((note) => (
          <article key={note.id} className="post" data-testid="member-note">
            <div className="row">
              <Avatar name={note.author.name} src={note.author.photoUrl} size={36} />
              <strong>{note.author.name}</strong>
            </div>
            {editing === note.id ? (
              <div className="stack">
                <textarea value={editBody} onChange={(event) => setEditBody(event.target.value)} required maxLength={500} />
                <select value={editPro} onChange={(event) => setEditPro(event.target.value)}>
                  <option value="">No pro tagged</option>
                  {pros.map((pro) => (
                    <option key={pro.id} value={pro.id}>{pro.name}</option>
                  ))}
                </select>
                <div className="row">
                  <button className="btn btn-primary" type="button" disabled={busy} onClick={() => update(note.id)}>Save</button>
                  <button className="btn btn-ghost" type="button" onClick={() => setEditing(null)}>Cancel</button>
                </div>
              </div>
            ) : (
              <>
                {note.pro && <p className="small">About {note.pro.name}</p>}
                <p>{note.body}</p>
                <div className="row">
                  {note.mine && (
                    <button className="btn btn-ghost" type="button" onClick={() => {
                      setEditing(note.id);
                      setEditBody(note.body);
                      setEditPro(note.pro?.id ?? "");
                    }}>Edit</button>
                  )}
                  {note.canDelete && (
                    <button className="btn btn-danger" type="button" onClick={() => remove(note.id)}>Delete</button>
                  )}
                </div>
              </>
            )}
          </article>
        ))}
        {notes.length === 0 && <p className="muted">No private notes yet. These stay with the members.</p>}
      </div>
      <ErrorNote error={error} />
    </section>
  );
}

function ProCircleSummary({ data, tone }: { data: ClubPayload; tone: { stroke: string; fill: string } }) {
  const members = data.memberCount ?? 0;
  const customers = data.customersServedCount ?? 0;
  return (
    <section className="card stack" style={{ padding: 16 }} data-testid="pro-circle-summary">
      <h2 className="circle-title">
        <span className="circle-title-mark" style={{ borderColor: tone.stroke, background: tone.fill }} aria-hidden="true" />
        <span>{data.club.name}</span>
      </h2>
      <p data-testid="member-count">{members} {members === 1 ? "member" : "members"}</p>
      <p data-testid="customers-served">{customers === 1 ? "1 customer" : `${customers} customers`} served</p>
      {data.invitedBy?.name && <p data-testid="invited-by">Invited by {data.invitedBy.name}</p>}
      {(data.myVouches ?? []).map((vouch) => (
        <p key={vouch.name + vouch.body} data-testid="my-vouch">Vouched by {vouch.name}{vouch.body ? ` — ${vouch.body}` : ""}</p>
      ))}
      <div className="stack" data-testid="my-circle-jobs">
        <h3>Your jobs here</h3>
        {(data.myJobs ?? []).length === 0 && <p className="muted">No open jobs in this circle right now.</p>}
        {(data.myJobs ?? []).map((job) => (
          <Link key={job.id} className="card-link" to={`/bookings/${job.id}`}>
            <span>
              <strong>{formatDate(job.date)} · {job.categoryName || "Job"}</strong>
              <span className="muted small">{statusLabel(job.status)} · {job.parent.name}</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function ClubHome() {
  const { id = "" } = useParams();
  const location = useLocation();
  const created = Boolean((location.state as { created?: boolean } | null)?.created);
  const { user } = useAuth();
  const [data, setData] = useState<ClubPayload | null>(null);
  const [circles, setCircles] = useState<{ id: string; name: string; area?: string | null; city?: string | null }[]>([]);
  const [body, setBody] = useState("");
  const [askService, setAskService] = useState("");
  const [proSort, setProSort] = useState<"default" | "recent">("default");
  const [trade, setTrade] = useState("All");
  const [specialty, setSpecialty] = useState("");
  const [proQuery, setProQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [denied, setDenied] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  useTitle(data?.club.name);
  function load() {
    api<ClubPayload>(`/api/clubs/${id}`).then((payload) => {
      setDenied(false);
      setData(payload);
    }).catch((err) => {
      if (err instanceof ApiError && err.status === 403) setDenied(true);
      else setError(messageOf(err));
    });
  }
  useEffect(() => {
    setData(null);
    setDenied(false);
    setError(null);
    let cancel = false;
    api<{ clubs: { id: string; name: string; area?: string | null; city?: string | null }[] }>("/api/clubs")
      .then((payload) => {
        if (cancel) return;
        setCircles(payload.clubs);
        if (user?.role !== "admin" && !payload.clubs.some((club) => club.id === id)) {
          setDenied(true);
          return;
        }
        load();
      })
      .catch(() => {
        if (!cancel) load();
      });
    return () => {
      cancel = true;
    };
  }, [id, user?.id, user?.role]);
  if (denied) {
    return (
      <AccessDenied
        title="This circle is private"
        body="You can open circles you belong to. Ask a member for an invite if you should be here."
        to="/home"
        action="Back to Home"
        testId="circle-blocked"
      />
    );
  }
  if (!data || !user) {
    return (
      <div className="stack" style={{ padding: 16 }}>
        {error ? <ErrorNote error={error} /> : <p className="muted">Loading the circle…</p>}
        {error && <Link to="/home">Home</Link>}
      </div>
    );
  }
  const parent = data.viewer === "parent";
  const business = data.club.kind === "business";
  const agents = data.club.kind === "agents";
  const privateClub = business || agents;
  const canInvitePro = parent && (!privateClub || data.isAdmin);
  const listHidden = data.club.hideMembers ?? privateClub;
  const showRoster = !listHidden || data.isAdmin;
  const rosterHiddenFromMe = parent && listHidden && !data.isAdmin;
  const headingTone = circleTone(data.club.id, data.club.color);
  const isCircleMember = parent;

  async function post(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await api(`/api/clubs/${id}/posts`, { body: { body, kind: "ask", category: askService || null } });
      setBody("");
      load();
    } catch (err) {
      setError(messageOf(err));
    }
  }

  function jumpToMembers() {
    const node = document.getElementById("circle-members");
    if (!node) return;
    node.scrollIntoView({ behavior: "smooth", block: "start" });
    let painted = false;
    const paint = () => {
      if (painted) return;
      painted = true;
      node.classList.remove("flash");
      void node.offsetWidth;
      node.classList.add("flash");
    };
    const arrived = () => {
      const top = node.getBoundingClientRect().top;
      const room = document.documentElement.scrollHeight - window.innerHeight - window.scrollY;
      return (top >= 0 && top < 180) || room < 2;
    };
    if (arrived()) {
      paint();
      return;
    }
    const started = performance.now();
    const tick = () => {
      if (arrived() || performance.now() - started > 2500) {
        paint();
        return;
      }
      window.requestAnimationFrame(tick);
    };
    window.requestAnimationFrame(tick);
  }

  return (
    <div className="stack-lg" data-testid={agents ? "agent-view" : business && data.isAdmin ? "owner-club" : "club-home"}>
      <header className="page-head circle-head" style={{ borderTopColor: headingTone.stroke }} data-testid="club-head" data-color={circleColorKey(data.club.id, data.club.color)}>
        <Link className="back" to="/home">Home</Link>
        <p className="kicker">{data.club.categoryName}</p>
        <RoleBadge role={user.role} />
        <div className="circle-area-row">
          <AreaBadge area={circleAreaLabel(data.club.area, data.club.city)} />
        </div>
        <h1 className="circle-title">
          <span
            className="circle-title-mark"
            data-testid="circle-title-mark"
            style={{ borderColor: headingTone.stroke, background: headingTone.fill }}
            aria-hidden="true"
          />
          <span>{data.club.name}</span>
        </h1>
        <p className="muted">{data.club.description}</p>
      </header>
      {circles.length > 1 && (
        <nav className="circle-switcher" data-testid="circle-switcher" aria-label="Switch circles">
          {circles.map((circle) => (
            <Link
              key={circle.id}
              className={circle.id === id ? "circle-chip on" : "circle-chip"}
              to={`/clubs/${circle.id}`}
              data-testid="circle-switcher-chip"
              data-circle={circle.id}
            >
              <span>{circle.name}</span>
              <AreaBadge area={circleAreaLabel(circle.area, circle.city)} testId="switcher-area-badge" />
            </Link>
          ))}
        </nav>
      )}
      {data.isAdmin && <CircleColorForm id={id} color={data.club.color ?? null} onSaved={load} />}
      {data.isAdmin && (
        <PrivacyToggle
          id={id}
          testId="member-list-privacy"
          title="Member list privacy"
          help="Hide who's in this circle from other members. Admins can always see the full list."
          on={listHidden}
          path="privacy"
          field="hideMembers"
          onSaved={load}
        />
      )}
      {parent && isCircleMember && (
        <PrivacyToggle
          id={id}
          testId="hide-my-profile"
          title="Hide my profile in this circle"
          help="Other members won't see your name on the member list or vouches. Admins can still see you."
          on={Boolean(data.myProfileHidden)}
          path="my-privacy"
          field="hideProfile"
          onSaved={load}
        />
      )}
      {created && user.role === "parent" && <p className="success" data-testid="circle-created">Circle created. Invite the people you know, and the pros they should meet.</p>}
      {parent && !privateClub ? (
        <div className="action-grid">
          <Link className="action-primary" to={`/clubs/${id}/invite`} data-testid="invite-to-circle-cta">Invite someone to my circle</Link>
          <button type="button" onClick={() => document.getElementById("post-body")?.focus()}>Ask the circle</button>
          <button type="button" onClick={() => document.getElementById("book-or-quote")?.scrollIntoView({ behavior: "smooth" })}>Book or request a quote</button>
          <Link to={`/clubs/${id}/schedule`}>Circle schedule</Link>
          {showRoster ? (
            <button type="button" data-testid="members-button" onClick={jumpToMembers}>Members ({data.members.length})</button>
          ) : (
            <button type="button" data-testid="members-button" onClick={jumpToMembers}>Private member list</button>
          )}
        </div>
      ) : parent && privateClub ? (
        <div className="action-grid">
          {data.isAdmin && <Link className="action-primary" to={`/clubs/${id}/invite`} data-testid="invite-to-circle-cta">Invite someone to my circle</Link>}
          <button type="button" onClick={() => document.getElementById("book-or-quote")?.scrollIntoView({ behavior: "smooth" })}>Book or request a quote</button>
          {showRoster && (
            <button type="button" data-testid="members-button" onClick={jumpToMembers}>Members ({data.members.length})</button>
          )}
          {(data.agentGroups ?? []).map((group) => (
            <Link key={group.id} to={`/clubs/${group.id}`}>{group.name}</Link>
          ))}
        </div>
      ) : (
        <ProCircleSummary data={data} tone={headingTone} />
      )}
      {data.isAdmin && <CircleAreaForm id={id} area={circleAreaLabel(data.club.area, data.club.city) ?? ""} onSaved={load} />}
      {parent && !privateClub && (
        <section className="card" style={{ padding: 16 }} data-testid="circle-shoutouts">
          <h2>Ask the circle</h2>
          <p className="muted small" style={{ margin: "6px 0 12px" }}>Advice and recommendations from {data.club.name}. Only members can see this.</p>
          <form className="stack" onSubmit={post} data-testid="ask-circle">
            <h3>Category</h3>
            <div className="chips scroll" data-testid="ask-category">
              {askCategories().map((item) => (
                <button key={item.slug} type="button" className={askService === item.slug ? "chip on" : "chip"} onClick={() => setAskService(askService === item.slug ? "" : item.slug)}>
                  {item.name}
                </button>
              ))}
            </div>
            <label className="field">
              <span>Ask the circle</span>
              <textarea id="post-body" value={body} onChange={(event) => setBody(event.target.value)} placeholder="Anyone have a great pool guy?" required />
            </label>
            <button className="btn btn-primary">Ask the circle</button>
          </form>
          <h3 style={{ marginTop: 16 }}>Circle posts</h3>
          <div className="feed" style={{ marginTop: 8 }}>
            {data.posts.map((postItem) => (
              <Link key={postItem.id} className="post feed-post" to={`/clubs/${id}/posts/${postItem.id}`} data-testid="circle-post">
                <div className="row">
                  <Avatar name={postItem.author.name} src={postItem.author.photoUrl} size={36} />
                  <strong>{postItem.author.name}</strong>
                </div>
                {postItem.categoryName && <span className="pill pill-neutral">{postItem.categoryName}</span>}
                <p>{postItem.body}</p>
                {(postItem.recommendations ?? []).map((rec) => (
                  <p key={rec.id} className="notice" data-testid="recommendation">
                    {rec.by} recommends {rec.name}
                    {rec.phone ? ` · ${rec.phone}` : ""}
                  </p>
                ))}
              </Link>
            ))}
            {data.posts.length === 0 && <p className="muted">Be the first to shout out someone you trust.</p>}
          </div>
        </section>
      )}
      {parent && (!privateClub || data.isAdmin) && (
        <MemberNotes clubId={id} pros={data.providers.map((pro) => ({ id: pro.id, name: pro.name }))} />
      )}
      {user.role === "parent" && (
        <section className="stack" id="book-or-quote" data-testid="book-or-quote">
          <h2>Book or request a quote</h2>
          <p className="muted small">Book a time, or ask 2–3 trusted pros for a quote.</p>
          {parent && <Link className="btn btn-clay" to="/book">Book a pro</Link>}
          {parent && data.providers.some((pro) => !pro.careOnly) && (
            <QuoteRequest clubId={id} pros={data.providers.filter((pro) => !pro.careOnly).map((pro) => ({ id: pro.id, name: pro.name, categories: (pro.services ?? []).map((service) => service.slug).filter((slug): slug is string => Boolean(slug)) }))} />
          )}
        </section>
      )}
      {user.role !== "sitter" && <>
      <div className="spread">
        <h2>Trusted pros</h2>
        <span className="row">
          {canInvitePro && <button className="btn btn-clay" type="button" onClick={() => setInviteOpen(true)}>Invite a pro</button>}
        </span>
      </div>
      <div className="chips" data-testid="pro-sort">
        <button type="button" className={proSort === "default" ? "chip on" : "chip"} onClick={() => setProSort("default")}>Default</button>
        <button type="button" className={proSort === "recent" ? "chip on" : "chip"} onClick={() => setProSort("recent")} data-testid="sort-recent">Recently active <span className="preview-label">Preview</span></button>
      </div>
      {data.providers.length > 0 && (
        <label className="field">
          <span>Search</span>
          <input value={proQuery} onChange={(event) => setProQuery(event.target.value)} placeholder="Name, company, or specialty" data-testid="pro-search" />
        </label>
      )}
      {(() => {
        const trades = [...new Set(data.providers.flatMap((pro) => (pro.services ?? []).map((service) => service.name)))].sort();
        const tradeDef = catalog.find((item) => item.name === trade);
        return (
          <>
            {trades.length > 1 && (
              <div className="chips scroll" data-testid="pro-filters">
                {["All", ...trades].map((name) => (
                  <button key={name} type="button" className={trade === name ? "chip on" : "chip"} onClick={() => { setTrade(name); setSpecialty(""); }}>{name}</button>
                ))}
              </div>
            )}
            {tradeDef && tradeDef.subServices.length > 0 && (
              <div className="chips scroll" data-testid="specialty-filters">
                {tradeDef.subServices.map((name) => (
                  <button key={name} type="button" className={specialty === name ? "chip on" : "chip"} onClick={() => setSpecialty(specialty === name ? "" : name)}>{name}</button>
                ))}
              </div>
            )}
          </>
        );
      })()}
      <div className="stack">
        {data.providers.filter((pro) => {
          const tradeOk = trade === "All" || (pro.services ?? []).some((service) => service.name === trade);
          const specs = (pro.services ?? []).filter((service) => trade === "All" || service.name === trade).flatMap((service) => service.subServices ?? []);
          const specialtyOk = !specialty || specs.some((item) => item.toLowerCase() === specialty.toLowerCase());
          const needle = proQuery.trim().toLowerCase();
          const haystack = `${pro.name} ${pro.companyName ?? ""} ${(pro.services ?? []).flatMap((service) => [service.name, ...(service.subServices ?? [])]).join(" ")}`.toLowerCase();
          return tradeOk && specialtyOk && (!needle || haystack.includes(needle));
        }).sort((a, b) => proSort === "recent" ? String(b.lastActiveAt || "").localeCompare(String(a.lastActiveAt || "")) : 0).map((sitter) => {
          const tone = ratingTier(sitter);
          return (
          <article key={sitter.id} className="card stack" style={{ padding: 14, borderLeftWidth: 4, borderLeftColor: tone.color }}>
            <Link className="person-line" to={`/sitters/${sitter.id}`}>
              <Avatar name={sitter.name} src={sitter.photoUrl} ring={tone.color} />
              <span>
                <strong>{sitter.name}</strong>
                <RoleBadge role="sitter" />
                {sitter.topPro && <TopProBadge />}
                <ProVouchBadges tags={sitter.vouchTags} />
                {sitter.companyName && <span className="company-name small" style={{ display: "block" }}>{sitter.companyName}</span>}
                <span className="muted small" style={{ display: "block" }}><PriceTag person={sitter} unit={sitter.services?.length === 1 ? sitter.services[0].rateLabel : "hour"} /></span>
                {sitter.priceGap && <PriceGapFlag />}
                {(sitter.services ?? []).length > 0 && <span className="small" style={{ display: "block" }}>{sitter.services?.map((service) => service.name).join(" · ")}</span>}
                <SpecialtyTags items={(sitter.services ?? []).filter((service) => trade === "All" || service.name === trade).flatMap((service) => service.subServices ?? [])} />
                <TrustLine licensed={sitter.licensed} insured={sitter.insured} licenseVerified={sitter.licenseVerified} insuredThrough={sitter.insuredThrough} priceRangeLabel={ballparkNote(sitter.priceRangeLabel)} freeEstimates={sitter.freeEstimates} typicalReply={sitter.typicalReply} />
                {sitter.areaLine && <span className="small" style={{ display: "block" }}>{sitter.areaLine}</span>}
                {sitter.coverage === "in" && <span className="pill pill-neutral" data-testid="circle-area-coverage">Serves this circle's area</span>}
                {sitter.coverage === "out" && <span className="small muted" data-testid="circle-area-coverage" style={{ display: "block" }}>Outside this circle's Area / City</span>}
                {sitter.recommendedBy && <span className="small" style={{ display: "block" }}>Recommended by {sitter.recommendedBy}</span>}
                {sitter.sharedFrom && <span className="small" style={{ display: "block" }}>Shared from {sitter.sharedFrom}</span>}
                {sitter.note && <span className="small" style={{ display: "block" }}>{sitter.note}</span>}
                <ScoreLine score={sitter} />
              </span>
            </Link>
            <SocialLinks facebookUrl={sitter.facebookUrl} instagramUrl={sitter.instagramUrl} />
            {parent && (
              <StillVouchCard
                providerId={sitter.id}
                providerName={sitter.name}
                state={sitter.stillVouch}
                onDone={load}
              />
            )}
            {parent && sitter.id !== user.id && (
              <CheckInButton
                providerId={sitter.id}
                providerName={sitter.name}
                clubs={[{ id, name: data.club.name }]}
                onDone={load}
              />
            )}
            {(sitter.vouches ?? []).slice(0, 2).map((vouch) => (
              <p key={vouch.name + vouch.body} className="notice">{vouch.mine ? "Your vouch" : `Vouched by ${vouch.name}`} — {vouch.body}{vouch.priceSentiment ? ` · ${priceSentimentLabel(vouch.priceSentiment)}` : ""}{vouch.tags?.length ? <> · <VouchTagLine tags={vouch.tags} /></> : null}</p>
            ))}
            {(sitter.flags ?? []).map((flag) => (
              <p key={flag.name + flag.note} className="notice" data-testid="pro-flag">Flagged by {flag.name} — {flag.note}</p>
            ))}
            {parent && (
              <ProActions clubId={id} clubName={data.club.name} pro={sitter} onDone={load} />
            )}
            {parent && !privateClub && (data.shareTargets ?? []).some((target) => target.kind === "friends" || !target.kind) && (
              <details className="fold">
                <summary>Share to another circle</summary>
                <ShareToCircles
                  providerId={sitter.id}
                  targets={(data.shareTargets ?? []).filter((target) => target.kind === "friends" || !target.kind)}
                  fromClubId={id}
                  onDone={load}
                />
              </details>
            )}
          </article>
          );
        })}
        {(data.hidden ?? []).length > 0 && (
          <div className="stack" data-testid="hidden-pros">
            {data.hidden?.map((pro) => (
              <div key={pro.id} className="spread">
                <span className="small">{pro.name} is hidden from your list.</span>
                <button className="btn btn-ghost" type="button" onClick={async () => {
                  await api(`/api/clubs/${id}/providers/${pro.id}/hide`, { method: "DELETE" });
                  load();
                }}>Show</button>
              </div>
            ))}
          </div>
        )}
        {data.providers.length === 0 && (data.hidden ?? []).length === 0 && (
          <div className="card empty-state stack">
            <p>No pros yet. Invite someone you trust, or bring one over from another circle.</p>
            {canInvitePro && <button className="btn btn-clay btn-block" type="button" onClick={() => setInviteOpen(true)}>Invite a pro</button>}
            {(!privateClub || data.isAdmin) && <Link className="btn btn-ghost btn-block" to={`/clubs/${id}/invite`}>Invite someone you know</Link>}
          </div>
        )}
      </div>
      </>}
      {(data.completed ?? []).length > 0 && (
        <section className="stack" data-testid="circle-completed">
          <h2>Completed in this circle</h2>
          {(data.completed ?? []).map((job) => (
            <article key={job.id} className="card stack" style={{ padding: 14 }} data-testid="completed-job">
              <strong>{job.providerName}</strong>
              {job.companyName && <span className="company-name small">{job.companyName}</span>}
              <span className="muted small">
                {job.categoryName} · {job.memberFirstName} · {formatDate(job.date)}
              </span>
              {job.summary && <p>{job.summary}</p>}
              <PhotoGrid photos={job.photos} />
            </article>
          ))}
        </section>
      )}
      {agents && parent && (
        <AgentTools clubId={id} />
      )}
      {business && data.isAdmin && (
        <section className="stack" data-testid="agent-referrals">
          <h2>Agent referrals</h2>
          {(data.referrals ?? []).length === 0 && <p className="muted">No agent has referred a customer yet.</p>}
          {(data.referrals ?? []).map((row) => (
            <p key={row.agentId}><strong>{row.name}</strong> · {row.count} {row.count === 1 ? "customer" : "customers"}</p>
          ))}
          {data.members.filter((member) => member.referredBy).map((member) => (
            <p key={member.id} className="small">{member.name} · referred by {member.referredBy?.name}</p>
          ))}
        </section>
      )}
      {inviteOpen && canInvitePro && (
        <InvitePro
          clubId={id}
          clubName={data.club.name}
          importable={data.importable ?? []}
          onClose={() => setInviteOpen(false)}
          onAdded={load}
        />
      )}
      {rosterHiddenFromMe ? (
      <section id="circle-members" className="stack circle-members" data-testid="circle-members-private">
        <h2>People in this circle</h2>
        <p className="notice">Private member list. The circle admin has hidden who is in this circle.</p>
      </section>
      ) : showRoster && user.role !== "sitter" ? (
      <section id="circle-members" className="stack circle-members" data-testid="circle-members">
        <h2>{agents ? "Agent partners" : business ? "Customers" : "People in this circle"}</h2>
        {data.isAdmin && listHidden && (
          <p className="notice" data-testid="member-list-hidden-note">Member list hidden from members. Only admins can see this list.</p>
        )}
        {data.members.map((member) => (
          <div key={member.id} className="spread">
            <div className="row">
              <Avatar name={member.name} src={member.photoUrl} size={36} />
              <span>
                {member.name}{member.isAdmin ? " · admin" : ""} <RoleBadge role="parent" />{" "}
                {member.profileHidden && (
                  <span className="pill pill-neutral" style={{ marginLeft: 6 }} data-testid="profile-hidden-badge">{data.isAdmin && member.id !== user.id ? "Profile hidden" : "Hidden"}</span>
                )}
                {memberSinceLabel(member.createdAt) && (
                  <span className="small muted" style={{ display: "block" }} data-testid="member-since">{memberSinceLabel(member.createdAt)}</span>
                )}
                <SocialLinks facebookUrl={member.facebookUrl} instagramUrl={member.instagramUrl} />
              </span>
            </div>
            {data.isAdmin && member.id !== user.id && (
              <button className="btn btn-ghost" type="button" onClick={async () => {
                await api(`/api/clubs/${id}/members/${member.id}/admin`, { body: { admin: !member.isAdmin } });
                load();
              }}>{member.isAdmin ? "Remove admin" : "Make admin"}</button>
            )}
          </div>
        ))}
      </section>
      ) : null}
      <ErrorNote error={error} />
    </div>
  );
}

export function RecommendPro({ clubId, postId, pros, onDone }: { clubId: string; postId: string; pros: { id: string; name: string }[]; onDone: () => void }) {
  const [mode, setMode] = useState<"pick" | "new" | null>(null);
  const [providerId, setProviderId] = useState(pros[0]?.id ?? "");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/api/clubs/${clubId}/posts/${postId}/recommendations`, {
        body: mode === "new" ? { name, phone } : { providerId },
      });
      setMode(null);
      setName("");
      setPhone("");
      onDone();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack" data-testid="recommend-pro">
      {mode === null && <button className="btn btn-ghost" type="button" onClick={() => setMode(pros.length ? "pick" : "new")}>Recommend a pro</button>}
      {pros.length === 0 && <p className="muted small">No matching pro is in this circle yet. You can still share a name and phone.</p>}
      {mode && (
        <form className="stack" onSubmit={send}>
          <div className="seg">
            <button type="button" className={mode === "pick" ? "on" : ""} onClick={() => setMode("pick")} disabled={pros.length === 0}>Someone in the circle</button>
            <button type="button" className={mode === "new" ? "on" : ""} onClick={() => setMode("new")}>Name and phone</button>
          </div>
          {mode === "pick" ? (
            <label className="field">
              <span>Pro</span>
              <select value={providerId} onChange={(event) => setProviderId(event.target.value)}>
                {pros.map((pro) => <option key={pro.id} value={pro.id}>{pro.name}</option>)}
              </select>
            </label>
          ) : (
            <>
              <label className="field"><span>Name</span><input value={name} onChange={(event) => setName(event.target.value)} required /></label>
              <label className="field"><span>Phone</span><input value={phone} onChange={(event) => setPhone(event.target.value)} required /></label>
            </>
          )}
          <ErrorNote error={error} />
          <div className="row">
            <button className="btn btn-primary" disabled={busy}>Recommend</button>
            <button className="btn btn-ghost" type="button" onClick={() => setMode(null)}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}

function AgentTools({ clubId }: { clubId: string }) {
  const [email, setEmail] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [name, setName] = useState("");
  const [link, setLink] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function share(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const data = await api<{ url: string }>(`/api/clubs/${clubId}/share`, { body: { email } });
      setLink(data.url);
      setNote("The link is on its way.");
    } catch (err) {
      setError(messageOf(err));
    }
  }

  async function refer(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await api(`/api/clubs/${clubId}/refer`, { body: { email: clientEmail, name } });
      setNote("Your client was invited to the customer circle.");
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <section className="stack" data-testid="agent-tools">
      <h2>Share with a client</h2>
      <form className="card stack" style={{ padding: 16 }} onSubmit={share}>
        <label className="field"><span>Client email</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
        <button className="btn btn-primary btn-block">Share trusted pros with my client</button>
        {link && <p className="small"><a href={liveLinkUrl(link)}>{liveLinkUrl(link)}</a></p>}
      </form>
      <form className="card stack" style={{ padding: 16 }} onSubmit={refer}>
        <label className="field"><span>Client name</span><input value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label className="field"><span>Client email</span><input type="email" value={clientEmail} onChange={(event) => setClientEmail(event.target.value)} required /></label>
        <button className="btn btn-clay btn-block">Invite my client to the customer circle</button>
      </form>
      {note && <p className="success">{note}</p>}
      <ErrorNote error={error} />
    </section>
  );
}

export function Board() {
  const { id = "" } = useParams();
  const { user, children } = useAuth();
  const [jobs, setJobs] = useState<Booking[]>([]);
  const [clubName, setClubName] = useState("Circle");
  const [error, setError] = useState<string | null>(null);
  const [date, setDate] = useState(isoOffset(3));
  const [startTime, setStartTime] = useState("18:00");
  const [endTime, setEndTime] = useState("22:00");
  const [homeBy, setHomeBy] = useState("22:00");
  const [rate, setRate] = useState("18");
  const [requirements, setRequirements] = useState("");
  const [instructions, setInstructions] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [category, setCategory] = useState<ServiceCategory | null>(null);
  const [services, setServices] = useState<ServiceCategory[]>([]);
  const [serviceSlug, setServiceSlug] = useState("babysitting");
  const [social, setSocial] = useState(false);
  const [details, setDetails] = useState<Record<string, string | boolean>>({});
  const [specialties, setSpecialties] = useState<string[]>([]);
  const [neighborhood, setNeighborhood] = useState("");
  const [city, setCity] = useState(user?.city ?? "");
  const [zip, setZip] = useState(user?.zip ?? "");
  useTitle("Job board");
  function load() {
    api<{ jobs: Booking[] }>(`/api/clubs/${id}/board`).then((data) => setJobs(data.jobs)).catch((err) => setError(messageOf(err)));
    api<{ club: { name: string; category: string } }>(`/api/clubs/${id}`)
      .then(async (data) => {
        setClubName(data.club.name);
        const catalog = await api<{ categories: ServiceCategory[] }>("/api/categories");
        const live = byName(catalog.categories.filter((item) => item.active));
        setServices(live);
        const spans = circleIsSocial(data.club.category);
        setSocial(spans);
        const slug = spans ? "babysitting" : data.club.category;
        setServiceSlug(slug);
        setCategory(live.find((item) => item.slug === slug) ?? null);
      })
      .catch(() => undefined);
  }
  useEffect(load, [id]);
  useEffect(() => {
    setSelected(children.map((child) => child.id));
  }, [children]);
  useEffect(() => {
    setCity((current) => current || user?.city || "");
    setZip((current) => current || user?.zip || "");
  }, [user?.city, user?.zip]);
  const hours = hoursBetween(startTime, endTime);
  const total = Math.round(dollarsToCents(rate) * hours);
  const open = jobs.filter((job) => job.status === "requested" && job.kind === "open_post");
  const filled = jobs.filter((job) => !(job.status === "requested" && job.kind === "open_post"));

  function toggle(child: Child) {
    setSelected((current) => current.includes(child.id) ? current.filter((item) => item !== child.id) : [...current, child.id]);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/api/clubs/${id}/jobs`, {
        body: {
          date, startTime, endTime, homeBy,
          childIds: serviceSlug === "babysitting" ? selected : [],
          hourlyRateCents: dollarsToCents(rate),
          category: serviceSlug,
          requirements, instructions,
          neighborhood, city, zip,
          details: detailPayload((category?.fields ?? []).filter((field) => field.job), details),
          specialties,
        },
      });
      setRequirements("");
      setInstructions("");
      load();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack-lg" data-testid="job-board">
      <header className="page-head">
        <Link className="back" to={`/clubs/${id}`}>{clubName}</Link>
        <h1>Job board</h1>
        <p className="muted">
          {social
            ? "Post whatever you need. The pros in this circle who do that work can quote or accept."
            : category && category.slug !== "babysitting"
            ? `${category.clientNoun}s post a job. ${category.providerNoun}s in the circle can quote or accept.`
            : "Clients post a price. The pros in the circle can accept."}
        </p>
      </header>
      <section className="stack">
        <h2>Open jobs</h2>
        {open.map((job) => (
          <article key={job.id} className="card" style={{ padding: 14 }}>
            <div className="spread">
              <strong>{job.parent.name}</strong>
              <StatusPill status={job.status} />
            </div>
            <p>{formatDate(job.date)} · {formatTime(job.startTime)}–{formatTime(job.endTime)}</p>
            {areaPhrase(job) && <p className="job-area" data-testid="job-area">{areaPhrase(job)}</p>}
            <p className="muted">{job.category === "babysitting" ? `${job.kidsCount} ${job.kidsCount === 1 ? "child" : "children"} · ` : ""}{job.requirements}</p>
            <p>
              <strong>{chargeLabel(job)}</strong>
              {job.pricingMode !== "per_job" && job.pricingMode !== "estimate" && job.hourlyRateCents > 0 && (
                <span className="muted"> ({money(job.hourlyRateCents)}/hr)</span>
              )}
            </p>
            <div className="row" style={{ marginTop: 8 }}>
              <Link className="btn btn-ghost" to={`/bookings/${job.id}`}>Details</Link>
              {job.canAccept && (
                <button className="btn btn-primary" onClick={async () => {
                  await api(`/api/bookings/${job.id}/accept`, { method: "POST" });
                  load();
                }}>Accept</button>
              )}
            </div>
          </article>
        ))}
        {open.length === 0 && <p className="muted">No open jobs right now.</p>}
      </section>
      {user?.role === "parent" && (
        <form className="card stack" style={{ padding: 16 }} onSubmit={submit} data-testid="post-job">
          <h2>Post a job</h2>
          {social && (
            <label className="field">
              <span>Service</span>
              <select value={serviceSlug} onChange={(event) => {
                setServiceSlug(event.target.value);
                setCategory(services.find((item) => item.slug === event.target.value) ?? null);
                setSpecialties([]);
              }}>
                {services.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}
              </select>
            </label>
          )}
          <label className="field"><span>Date</span><input type="date" value={date} min={isoOffset(0)} onChange={(event) => setDate(event.target.value)} required /></label>
          <div className="row">
            <label className="field"><span>Start</span><input type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} required /></label>
            <label className="field"><span>End</span><input type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} required /></label>
          </div>
          <label className="field"><span>Home by</span><input type="time" value={homeBy} onChange={(event) => setHomeBy(event.target.value)} required /></label>
          {(category?.slug ?? "babysitting") === "babysitting" && children.length > 0 && (
          <fieldset className="kid-pick" data-testid="which-kids">
            <legend>Which kids?</legend>
            <div className="checks">
              {children.map((child) => (
                <label key={child.id} className="check">
                  <input type="checkbox" checked={selected.includes(child.id)} onChange={() => toggle(child)} />
                  <span>{childLabel(child)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          )}
          <FieldInputs
            fields={(category?.fields ?? []).filter((field) => field.job)}
            values={details}
            onChange={(key, value) => setDetails((current) => ({ ...current, [key]: value }))}
          />
          <SpecialtyPicker label="What's needed" presets={category?.subServices ?? []} selected={specialties} onChange={setSpecialties} />
          <label className="field"><span>{category?.rateLabel === "hour" || !category ? "Hourly rate offered" : `Rate offered per ${category.rateLabel}`}</span><input inputMode="decimal" value={rate} onChange={(event) => setRate(event.target.value)} required /></label>
          <p className="muted">{hours} hours · {money(total)} total</p>
          <label className="field"><span>Neighborhood, optional</span><input data-testid="job-neighborhood" value={neighborhood} onChange={(event) => setNeighborhood(event.target.value)} placeholder="Oak Run" /></label>
          <div className="row">
            <label className="field"><span>City</span><input data-testid="job-city" value={city} onChange={(event) => setCity(event.target.value)} /></label>
            <label className="field"><span>ZIP</span><input data-testid="job-zip" value={zip} onChange={(event) => setZip(event.target.value)} /></label>
          </div>
          <p className="small muted">The street address stays private until a pro is booked. Circle members see the neighborhood, city, and ZIP.</p>
          <label className="field"><span>Requirements the circle can see</span><textarea value={requirements} onChange={(event) => setRequirements(event.target.value)} /></label>
          <label className="field"><span>{category?.slug === "babysitting" || !category ? "Private notes for the sitter" : "Private notes"}</span><textarea value={instructions} onChange={(event) => setInstructions(event.target.value)} placeholder="Anything the assigned person should know." /></label>
          <ErrorNote error={error} />
          <button className="btn btn-clay" disabled={busy}>Post to {clubName}</button>
        </form>
      )}
      {filled.length > 0 && (
        <section className="stack">
          <h2>On the calendar</h2>
          {filled.map((job) => (
            <Link key={job.id} className="card-link" to={`/bookings/${job.id}`}>
              <span>
                <strong>{formatDate(job.date)} · {job.provider?.name || job.parent.name}</strong>
                <span className="muted small">{statusLabel(job.status)} · {chargeLabel(job)}</span>
              </span>
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}

export function Schedule() {
  const { id = "" } = useParams();
  const [jobs, setJobs] = useState<Booking[]>([]);
  useTitle("Schedule");
  useEffect(() => {
    api<{ jobs: Booking[] }>(`/api/clubs/${id}/schedule`).then((data) => setJobs(data.jobs)).catch(() => setJobs([]));
  }, [id]);
  const groups = new Map<string, Booking[]>();
  for (const job of jobs) {
    const list = groups.get(job.date) ?? [];
    list.push(job);
    groups.set(job.date, list);
  }
  return (
    <div className="stack-lg">
      <header className="page-head">
        <Link className="back" to={`/clubs/${id}`}>Circle</Link>
        <h1>Circle schedule</h1>
      </header>
      {[...groups.entries()].map(([date, list]) => (
        <section key={date} className="stack">
          <h2>{formatDate(date)}</h2>
          {list.map((job) => (
            <Link key={job.id} className="card-link" to={`/bookings/${job.id}`}>
              <span>
                <strong>{formatTime(job.startTime)}–{formatTime(job.endTime)} · {job.provider?.name || "Open"}</strong>
                <span className="muted small">{job.parent.name}{job.category === "babysitting" ? ` · ${job.kidsCount} kids` : ""} · {job.requirements}</span>
              </span>
            </Link>
          ))}
        </section>
      ))}
      {jobs.length === 0 && <p className="muted">Nothing on the schedule yet.</p>}
    </div>
  );
}

export function InviteManage() {
  const { id = "" } = useParams();
  const [role, setRole] = useState("parent");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [sample, setSample] = useState("");
  const [link, setLink] = useState("");
  const [existing, setExisting] = useState<{ token: string; role: string; url: string; phone?: string | null }[]>([]);
  const [clubName, setClubName] = useState("");
  const [clubArea, setClubArea] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useTitle("Invite");
  useEffect(() => {
    api<ClubPayload>(`/api/clubs/${id}`).then((data) => {
      setExisting(data.invites);
      setClubName(data.club.name);
      setClubArea(circleAreaLabel(data.club.area, data.club.city));
    }).catch((err) => setError(messageOf(err)));
  }, [id]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const data = await api<{ url: string; sampleMessage: string }>(`/api/clubs/${id}/invites`, {
        body: { role, name, email, phone },
      });
      setLink(data.url);
      setSample(data.sampleMessage);
      const club = await api<ClubPayload>(`/api/clubs/${id}`);
      setExisting(club.invites);
      setClubName(club.club.name);
      setClubArea(circleAreaLabel(club.club.area, club.club.city));
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <div className="stack-lg">
      <header className="page-head">
        <Link className="back" to={`/clubs/${id}`}>Circle</Link>
        <h1>Invite</h1>
        {clubName && <p className="kicker">{clubName}</p>}
        <AreaBadge area={clubArea} />
        <p className="muted">Invite someone you know. They join this circle, and the pros you share stay with the group.</p>
      </header>
      <form className="card stack" style={{ padding: 16 }} onSubmit={submit}>
        <div className="role-pick">
          <button type="button" className={role === "parent" ? "on" : ""} onClick={() => setRole("parent")}>Someone I know</button>
          <button type="button" className={role === "sitter" ? "on" : ""} onClick={() => setRole("sitter")}>A service pro</button>
        </div>
        <label className="field"><span>Name</span><input value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label className="field"><span>Email, optional</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        <label className="field"><span>Cell phone (optional)</span><input type="tel" inputMode="tel" autoComplete="tel" placeholder="(352) 555-0199" value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
        <button className="btn btn-primary">Create link</button>
      </form>
      {link && (
        <div className="card stack" data-testid="circle-invite-link" style={{ padding: 16 }}>
          <InviteLink url={link} message={sample} initialPhone={phone} />
          {sample && (
            <div className="invite-preview" data-testid="invite-preview">
              <InviteBrand />
              <pre className="invite-sample">{sample}</pre>
            </div>
          )}
        </div>
      )}
      <section className="stack">
        <h2>Active links</h2>
        {existing.filter((invite) => invite.url !== link).map((invite) => (
          <div key={invite.token} className="card stack" data-testid="active-invite" style={{ padding: 16 }}>
            <p className="small" style={{ margin: 0 }}><strong>{invite.role === "sitter" ? "A service pro" : "Someone I know"}</strong></p>
            <InviteLink url={invite.url} initialPhone={invite.phone ?? ""} />
          </div>
        ))}
      </section>
      <ErrorNote error={error} />
    </div>
  );
}

function PrivacyToggle({ id, testId, title, help, on, path, field, onSaved }: {
  id: string;
  testId: string;
  title: string;
  help: string;
  on: boolean;
  path: "privacy" | "my-privacy";
  field: "hideMembers" | "hideProfile";
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/clubs/" + id + "/" + path, { method: "PATCH", body: { [field]: !on } });
      onSaved();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="card stack" style={{ padding: 16 }} data-testid={testId}>
      <div className="spread" style={{ gap: 12, alignItems: "center" }}>
        <label htmlFor={testId + "-switch"} style={{ flex: 1, minWidth: 0 }}>
          <strong>{title}</strong>
          <span className="muted small" style={{ display: "block" }}>{help}</span>
        </label>
        <span className="row" style={{ gap: 8, flex: "none" }}>
          <span className="small" data-testid={testId + "-state"} style={{ fontWeight: 750, minWidth: 26, textAlign: "right" }}>{on ? "ON" : "OFF"}</span>
          <span className="switch">
            <input
              id={testId + "-switch"}
              data-testid={testId + "-switch"}
              type="checkbox"
              role="switch"
              aria-checked={on}
              aria-label={title}
              checked={on}
              disabled={busy}
              onChange={toggle}
            />
            <span />
          </span>
        </span>
      </div>
      <ErrorNote error={error} />
    </div>
  );
}

function CircleAreaForm({ id, area, onSaved }: { id: string; area: string; onSaved: () => void }) {
  const [value, setValue] = useState(area);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setValue(area), [id, area]);
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/api/clubs/${id}`, { method: "PATCH", body: { area: value } });
      onSaved();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="card stack" style={{ padding: 16 }} onSubmit={save} data-testid="circle-area">
      <AreaCityField value={value} onChange={setValue} />
      <ErrorNote error={error} />
      <button className="btn btn-primary" disabled={busy}>Save Area / City</button>
    </form>
  );
}

function CircleColorForm({ id, color, onSaved }: { id: string; color: string | null; onSaved: () => void }) {
  const [value, setValue] = useState<CircleColorKey>(circleColorKey(id, color));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setValue(circleColorKey(id, color)), [id, color]);
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/api/clubs/${id}`, { method: "PATCH", body: { color: value } });
      onSaved();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="card stack" style={{ padding: 16 }} onSubmit={save} data-testid="circle-color">
      <h2>Circle color</h2>
      <ColorSwatches value={value} onChange={setValue} />
      <ErrorNote error={error} />
      <button className="btn btn-primary" disabled={busy}>Save color</button>
    </form>
  );
}

export function CreateClub() {
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [context, setContext] = useState<(typeof circleContexts)[number]["slug"]>("homeowner");
  const [category, setCategory] = useState<string>(circleGroups[2].slug);
  const [area, setArea] = useState(user?.city ? `${user.city}${user.state ? `, ${user.state}` : ""}` : "");
  const [color, setColor] = useState<CircleColorKey>("teal");
  const [creatorPhone, setCreatorPhone] = useState(user?.phone ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const needsPhone = !String(user?.phone ?? "").trim();
  const group = context === "agents"
    ? circleGroups.find((item) => item.slug === "agents") ?? circleGroups[2]
    : homeownerCircleGroups.find((item) => item.slug === category) ?? homeownerCircleGroups[2];
  useTitle("Start a circle");
  if (user?.role === "sitter") {
    return (
      <div className="stack-lg" data-testid="pros-cannot-create">
        <header className="page-head">
          <Link className="back" to="/home">Home</Link>
          <h1>Circles are started by members</h1>
          <p>Only members can create circles. Pros join circles by invitation.</p>
        </header>
        <Link className="btn btn-primary" to="/home">Back to my circles</Link>
      </div>
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError("Give the circle a name people will recognize.");
      return;
    }
    if (area.trim().length < 2) {
      setError("Add the Area / City this circle covers, like Ocala, FL or Marion County.");
      return;
    }
    if (needsPhone && !creatorPhone.trim()) {
      setError("Add your phone number before creating a circle.");
      return;
    }
    setBusy(true);
    try {
      const data = await api<{ club?: { id?: string } }>("/api/clubs", {
        body: {
          name: trimmed,
          description: description.trim(),
          category: context === "agents" ? "agents" : category,
          context,
          area: area.trim(),
          color,
          ...(needsPhone ? { creatorPhone: creatorPhone.trim() } : {}),
        },
      });
      const id = data.club?.id;
      if (!id) throw new Error("The circle was saved, but it couldn't be opened. Look under My circles.");
      if (needsPhone) await refresh();
      navigate(`/clubs/${id}`, { state: { created: true } });
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <form className="stack-lg" onSubmit={submit} data-testid="create-circle">
      <header className="page-head">
        <Link className="back" to="/home">Home</Link>
        <h1>Start a circle</h1>
        <p className="muted">Name the people, not a trade. You can share any pro they trust.</p>
      </header>
      <label className="field"><span>Circle name</span><input value={name} onChange={(event) => setName(event.target.value)} placeholder="Timberwood Circle" maxLength={80} required autoFocus /></label>
      {needsPhone && (
        <label className="field">
          <span>Phone number</span>
          <input type="tel" inputMode="tel" autoComplete="tel" value={creatorPhone} onChange={(event) => setCreatorPhone(event.target.value)} required />
        </label>
      )}
      <label className="field"><span>Who's in it</span><textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Thursday soccer, the block east of downtown…" maxLength={280} /></label>
      <div className="stack" data-testid="circle-context">
        <span>Circle type</span>
        <div className="role-pick">
          {circleContexts.map((item) => (
            <button
              key={item.slug}
              type="button"
              className={context === item.slug ? "on" : ""}
              onClick={() => setContext(item.slug)}
            >
              {item.name}
            </button>
          ))}
        </div>
        <p className="small muted">{circleContexts.find((item) => item.slug === context)?.hint}</p>
      </div>
      <AreaCityField value={area} onChange={setArea} />
      {context === "homeowner" && (
        <label className="field">
          <span>Kind of group</span>
          <select value={category} onChange={(event) => setCategory(event.target.value)}>
            {homeownerCircleGroups.map((item) => (
              <option key={item.slug} value={item.slug}>{item.name}</option>
            ))}
          </select>
        </label>
      )}
      {context === "agents" || category === "business" ? (
        <p className="notice small" data-testid="setup-privacy-note" aria-live="polite">
          <strong>Privacy: Member list privacy starts ON.</strong> Customers and members won't see who else is in this circle — only you, as the admin, see the full list. You can turn Member list privacy on or off anytime on the circle page, and any member can always hide their own profile.
        </p>
      ) : (
        <p className="notice small" data-testid="setup-privacy-note" aria-live="polite">
          <strong>Privacy: Member list privacy starts OFF.</strong> Members can see who's in the circle and who vouched for each pro. As admin, you can turn Member list privacy ON anytime on the circle page, and any member can hide their own profile in this circle.
        </p>
      )}
      <div className="stack">
        <span>Circle color</span>
        <ColorSwatches value={color} onChange={setColor} />
      </div>
      <p className="small muted">{group.hint}</p>
      <p className="notice">
        A circle is the people, not one trade. Everyone in it can share sitters, lawn crews, pool techs, handymen, and anyone else they trust. You can be in as many circles as you have in real life, and share a pro from one into another.
      </p>
      <ErrorNote error={error} />
      <div className="create-bar create-bar-static">
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? "Creating…" : "Create circle"}</button>
      </div>
    </form>
  );
}
