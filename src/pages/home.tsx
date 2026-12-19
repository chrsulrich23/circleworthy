import { Link } from "react-router-dom";
import { brand } from "../../shared/brand";
import { circleTone } from "../../shared/circle-color";
import { useAuth } from "../auth";
import type { Booking, User } from "../types";
import { formatDate, formatTime, isoOffset, statusLabel } from "../format";
import { routeStatusLabel } from "../../shared/time";
import { isCareCategory } from "../../shared/care";
import { chargeLabel } from "../../shared/price";
import { circleAreaLabel } from "../../shared/circle-area";
import { AreaBadge, Avatar, ErrorNote, PrivacyPromise, StatusPill, messageOf, useTitle } from "../ui";
import { RoleBadge } from "../role-badge";
import { askCategories } from "../../shared/ask";
import { useEffect, useState } from "react";
import { api } from "../api";
import { CircleCluster, type ClusterOverlap } from "../cluster";
import { MorningCard, RouteStatus } from "../pro-demo";
import { RepairQuotesPanel } from "../repair-quotes";
import type { ClubSummary, MorningSummary } from "../types";

type HomeData = {
  clubs: ClubSummary[];
  overlaps?: ClusterOverlap[];
  bookings: Booking[];
  offerings: Booking[];
  activity: { id: string; message: string; href: string | null; createdAt: string }[];
  feed?: { id: string; clubId?: string; kind: "post" | "share"; body: string; author: string; photoUrl?: string | null; circle: string; createdAt: string }[];
  unreadNotifications?: number;
  reach?: { circles: number; sharedIn: number } | null;
  morning?: MorningSummary | null;
  coiReminder?: { due: boolean; expired: boolean; message: string | null } | null;
};

function attention(booking: Booking, user: User) {
  if (booking.status === "completed" && booking.parent.id === user.id) return "Pay";
  if ((booking.status === "paid" || booking.status === "reviewed") && !booking.myReview && (booking.parent.id === user.id || booking.provider?.id === user.id)) {
    return "Review";
  }
  if (booking.canAccept) return "Accept";
  if (booking.status === "requested" && booking.kind === "direct_request" && booking.provider?.id === user.id) return "Respond";
  if (booking.status === "in_progress" && (booking.parent.id === user.id || booking.provider?.id === user.id)) return "Finish";
  return null;
}

export function Home() {
  useTitle();
  const { user, children } = useAuth();
  const [data, setData] = useState<HomeData | null>(null);
  const [nudgeDismissed, setNudgeDismissed] = useState(() => {
    try { return sessionStorage.getItem("cw.nudge.dismissed") === "1"; } catch { return false; }
  });
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  function reload() {
    return api<HomeData>("/api/home").then(setData);
  }
  useEffect(() => {
    reload().catch(() => setData(null));
  }, []);
  async function respond(id: string, action: "accept" | "decline" | "en-route", body?: unknown) {
    setPendingId(id);
    setActionError(null);
    try {
      await api(`/api/bookings/${id}/${action}`, body === undefined ? { method: "POST" } : { body });
      await reload();
    } catch (err) {
      setActionError(messageOf(err));
    } finally {
      setPendingId(null);
    }
  }
  if (!user) return null;
  const bookings = data?.bookings ?? [];
  const needs = bookings.filter((booking) => attention(booking, user));
  const upcoming = bookings.filter((booking) => ["confirmed", "in_progress", "requested"].includes(booking.status));
  const today = isoOffset(0);
  const provider = user.role === "sitter";
  const directRequests = bookings.filter((booking) => booking.canRespond || (booking.status === "requested" && booking.kind === "direct_request" && booking.provider?.id === user.id));
  const openJobs = (data?.offerings ?? []).filter((booking) => !directRequests.some((item) => item.id === booking.id));
  const confirmedJobs = bookings.filter((booking) => booking.status === "confirmed" && booking.provider?.id === user.id);
  const liveJobs = bookings.filter((booking) => booking.status === "in_progress" && booking.provider?.id === user.id);
  const queued = new Set([...directRequests, ...openJobs, ...confirmedJobs, ...liveJobs].map((booking) => booking.id));
  const todayJobs = bookings.filter((booking) => booking.date === today && ["requested", "confirmed", "in_progress"].includes(booking.status) && !queued.has(booking.id));
  const missingProfile =
    user.role === "parent" && (!user.phone || !user.address || children.length === 0);
  const missingSitter =
    user.role === "sitter" &&
    (user.pricingMode ?? "hourly") !== "estimate" &&
    !user.hourlyRateCents &&
    !user.priceMinCents &&
    !user.priceMaxCents;

  const primaryClub = (data?.clubs ?? []).find((club) => club.kind !== "business" && club.kind !== "agents") ?? data?.clubs?.[0] ?? null;
  const dismissNudge = () => {
    setNudgeDismissed(true);
    try { sessionStorage.setItem("cw.nudge.dismissed", "1"); } catch { /* ignore */ }
  };

  return (
    <div className="stack-lg" data-testid={provider ? "provider-home" : "client-home"}>
      <header className="page-head page-head-home">
        <div>
          <h1>Hello, {user.name.split(" ")[0]}</h1>
          <p className="row" style={{ gap: 8 }}>
            <RoleBadge role={user.role} />
            <span className="muted">{provider ? brand.tagline : "The people you know, passing along the pros they trust."}</span>
          </p>
        </div>
        {!provider && primaryClub && (
          <Link className="btn btn-primary invite-hero-btn" to={`/clubs/${primaryClub.id}/invite`} data-testid="invite-to-circle-cta">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <line x1="19" y1="8" x2="19" y2="14" />
              <line x1="16" y1="11" x2="22" y2="11" />
            </svg>
            <span>Invite someone to my circle</span>
          </Link>
        )}
      </header>
      <PrivacyPromise variant="banner" />
      {!nudgeDismissed && missingProfile && (
        <div className="nudge-bar" data-testid="profile-nudge">
          <span>Complete your profile (phone, address, kids) for faster job sheets. <Link to="/profile">Edit profile</Link></span>
          <button type="button" className="nudge-dismiss" aria-label="Dismiss profile reminder" onClick={dismissNudge}>×</button>
        </div>
      )}
      {!nudgeDismissed && missingSitter && (
        <div className="nudge-bar" data-testid="profile-nudge">
          <span>Add your pricing and hours so people can request you. <Link to="/profile">Edit profile</Link></span>
          <button type="button" className="nudge-dismiss" aria-label="Dismiss profile reminder" onClick={dismissNudge}>×</button>
        </div>
      )}
      {provider && data?.morning && <MorningCard morning={data.morning} />}
      {provider && !user.careOnly && data?.coiReminder?.due && data.coiReminder.message && (
        <div className="nudge-bar" data-testid="coi-reminder-banner">
          <span>{data.coiReminder.message} <Link to="/profile">Update insurance</Link></span>
        </div>
      )}
      {!provider && upcoming.length > 0 && (
        <section className="coming-up stack" data-testid="coming-up">
          <h2>Coming up</h2>
          {upcoming.slice(0, 4).map((booking) => (
            <Link key={booking.id} className="card-link coming-up-card" to={`/bookings/${booking.id}`}>
              <span>
                <strong>{formatDate(booking.date)} · {booking.provider?.name || "Open job"}</strong>
                <span className="muted small">{statusLabel(booking.status)} · {formatTime(booking.startTime)}–{formatTime(booking.endTime)}</span>
                {booking.status === "confirmed" && routeStatusLabel(booking) ? (
                  <span className="eta-pill" data-testid="en-route-pill">{routeStatusLabel(booking)}</span>
                ) : null}
              </span>
              <StatusPill status={booking.status} />
            </Link>
          ))}
        </section>
      )}
      {!provider && (
        <p><Link to="/history" data-testid="home-history-link">Home History Log</Link></p>
      )}
      <div className="home-grid">
      <div className="home-main stack-lg">
      {data && (
        <section className="stack">
          <div className="spread">
            <h2>My circles</h2>
          </div>
          <CircleCluster
            circles={data.clubs}
            overlaps={provider ? [] : (data.overlaps ?? [])}
            canCreate={!provider}
            directOpen={provider}
          />
        </section>
      )}
      {provider && data?.reach && data.reach.circles > 0 && (
        <section className="card stack" style={{ padding: 16 }} data-testid="pro-reach">
          <h2>Your reach</h2>
          <p><span className="pill pill-trust">Trusted in {data.reach.circles} {data.reach.circles === 1 ? "circle" : "circles"}</span></p>
          {data.reach.sharedIn > 0 && (
            <p className="muted">People shared you into {data.reach.sharedIn} of those from another circle. That network keeps growing.</p>
          )}
        </section>
      )}
      {!provider && <CircleFeed clubs={data?.clubs ?? []} items={data?.feed ?? []} onPosted={() => api<HomeData>("/api/home").then(setData)} />}
      </div>
      <div className="home-side stack-lg">
      {user.role === "parent" && <Link className="btn btn-clay btn-block home-book" to="/book">Book someone</Link>}
      {provider && !user.careOnly && <RepairQuotesPanel />}
      {provider ? (
        <section className="stack">
          <h2>Do this next</h2>
          <ErrorNote error={actionError} />
          {directRequests.map((booking) => (
            <article key={booking.id} className="card next-job" data-testid="direct-request">
              <Link className="card-link" to={`/bookings/${booking.id}`}>
                <span>
                  <strong>New request · {booking.parent.name}</strong>
                  <span className="muted small">{formatDate(booking.date)} · {formatTime(booking.startTime)}–{formatTime(booking.endTime)}</span>
                </span>
              </Link>
              <div className="request-actions">
                <button className="btn btn-primary" type="button" data-testid="accept-request" disabled={pendingId === booking.id} onClick={() => respond(booking.id, "accept")}>Accept</button>
                <button className="btn btn-ghost" type="button" data-testid="decline-request" disabled={pendingId === booking.id} onClick={() => respond(booking.id, "decline")}>Decline</button>
              </div>
            </article>
          ))}
          {openJobs.map((booking) => (
            <Link key={booking.id} className="card-link" to={`/bookings/${booking.id}`}>
              <span>
                <strong>{isCareCategory(booking.category) ? "Open job" : "Send a quote"} · {booking.parent.name}</strong>
                <span className="muted small">{formatDate(booking.date)} · {chargeLabel(booking)}</span>
              </span>
            </Link>
          ))}
          {confirmedJobs.map((booking) => (
            <article key={booking.id} className="card next-job" data-testid="confirmed-job">
              <Link className="card-link" to={`/bookings/${booking.id}`}>
                <span>
                  <strong>{booking.date === today ? "Today" : formatDate(booking.date)} · {booking.parent.name}</strong>
                  <span className="muted small">{formatTime(booking.startTime)}–{formatTime(booking.endTime)} · {statusLabel(booking.status)}</span>
                </span>
              </Link>
              <RouteStatus
                booking={booking}
                canSend
                busy={pendingId === booking.id}
                onEta={(choice) => respond(booking.id, "en-route", choice)}
              />
            </article>
          ))}
          {liveJobs.map((booking) => (
            <Link key={booking.id} className="card-link" to={`/bookings/${booking.id}`}>
              <span>
                <strong>Happening now · {booking.parent.name}</strong>
                <span className="muted small">{formatTime(booking.startTime)}–{formatTime(booking.endTime)}</span>
              </span>
            </Link>
          ))}
          {todayJobs.map((booking) => (
            <Link key={booking.id} className="card-link" to={`/bookings/${booking.id}`}>
              <span>
                <strong>Today · {booking.parent.name}</strong>
                <span className="muted small">{formatTime(booking.startTime)}–{formatTime(booking.endTime)} · {statusLabel(booking.status)}</span>
              </span>
            </Link>
          ))}
          {directRequests.length === 0 && openJobs.length === 0 && confirmedJobs.length === 0 && liveJobs.length === 0 && todayJobs.length === 0 && (
            <p className="muted">Nothing needs you right now.</p>
          )}
        </section>
      ) : needs.length > 0 && (
        <section className="stack">
          <h2>Needs you</h2>
          {needs.map((booking) => (
            <Link key={booking.id} className="card-link" to={`/bookings/${booking.id}`}>
              <Avatar name={booking.provider?.name || booking.parent.name} src={booking.provider?.photoUrl || booking.parent.photoUrl} />
              <span>
                <strong>{attention(booking, user)} · {formatDate(booking.date)}</strong>
                <span className="muted small">{formatTime(booking.startTime)}–{formatTime(booking.endTime)} · {chargeLabel(booking)}</span>
              </span>
            </Link>
          ))}
        </section>
      )}
      {provider ? (
        <details className="fold">
          <summary>Circles and history</summary>
          <ClubList clubs={data?.clubs ?? []} provider />
          {upcoming.length > 0 && <h2>Coming up</h2>}
          {upcoming.slice(0, 4).map((booking) => (
            <Link key={booking.id} className="card-link" to={`/bookings/${booking.id}`}>
              <span>
                <strong>{formatDate(booking.date)} · {booking.parent.name}</strong>
                <span className="muted small">{statusLabel(booking.status)}</span>
              </span>
            </Link>
          ))}
          <Recent activity={data?.activity ?? []} />
        </details>
      ) : (
        <>
          {(data?.clubs ?? []).length === 0 && (
            <div className="card empty-state stack">
              <p>Start your first circle to share and discover trusted pros with people you know.</p>
              <Link className="btn btn-clay btn-block" to="/clubs/new">Start a circle</Link>
            </div>
          )}
        </>
      )}
      </div>
      </div>
    </div>
  );
}

function ClubList({ clubs, provider = false }: { clubs: ClubSummary[]; provider?: boolean }) {
  return (
    <section className="stack">
      <div className="spread">
        <h2>{provider ? "Circles you work with" : "Your circles"}</h2>
        {!provider && <Link to="/clubs/new">Start a circle</Link>}
      </div>
      {clubs.map((club) => {
        const tone = circleTone(club.id, club.color);
        const customers = club.customersServedCount;
        const people = `${club.memberCount ?? 0} ${(club.memberCount ?? 0) === 1 ? "person" : "people"}`;
        return (
        <div key={club.id} className="circle-row-wrap" style={{ boxShadow: `inset 4px 0 0 ${tone.stroke}` }}>
          <Link className="card-link circle-row-main" to={`/clubs/${club.id}`} data-testid="circle-row" data-circle={club.id} data-color={tone.stroke} data-unread={club.unreadCount ?? 0}>
            <span className="tone-dot" style={{ background: tone.stroke }} aria-hidden="true" />
            <span className="circle-row-copy">
              <strong>{club.name}</strong>
              <AreaBadge area={circleAreaLabel(club.area, club.city)} />
              <span className="muted small">
                {provider
                  ? club.memberCount == null
                    ? club.businessName || "Business network"
                    : people
                  : club.kind === "agents"
                  ? `${club.businessName || "Real Estate Agent Circle"} · ${club.sitterCount} ${club.sitterCount === 1 ? "pro" : "pros"}`
                  : club.kind === "business"
                  ? `${club.businessName || "Business network"} · ${club.sitterCount} ${club.sitterCount === 1 ? "pro" : "pros"}`
                  : `${club.categoryName} · ${people} · ${club.sitterCount} ${club.sitterCount === 1 ? "pro" : "pros"}`}
              </span>
            </span>
            {typeof customers === "number" && (
              <span
                className="customer-pill"
                data-testid="customer-card"
                data-circle={club.id}
                aria-label={customers === 1 ? "1 customer" : `${customers} customers`}
              >
                {customers}
              </span>
            )}
            {(club.unreadCount ?? 0) > 0 && (
              <span className="unread-pill" data-testid="unread-card" data-circle={club.id} aria-label={`${club.unreadCount} new`}>
                {(club.unreadCount ?? 0) > 9 ? "9+" : club.unreadCount}
              </span>
            )}
          </Link>
        </div>
        );
      })}
      {clubs.length === 0 && (
        <div className="card empty-state stack">
          <p>{provider ? "When a member invites you, the circle shows up here." : "Start your first circle to share and discover trusted pros with people you know."}</p>
          {!provider && <Link className="btn btn-clay btn-block" to="/clubs/new">Start a circle</Link>}
        </div>
      )}
    </section>
  );
}

function CircleFeed({
  clubs,
  items,
  onPosted,
}: {
  clubs: ClubSummary[];
  items: { id: string; clubId?: string; kind: "post" | "share"; body: string; author: string; photoUrl?: string | null; circle: string }[];
  onPosted: () => void;
}) {
  const friends = clubs.filter((club) => club.kind !== "business" && club.kind !== "agents");
  const [circleId, setCircleId] = useState("");
  const [body, setBody] = useState("");
  const [service, setService] = useState("");
  const [intent, setIntent] = useState<"shout" | "service" | "pro">("pro");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setCircleId((current) => current || clubs.find((club) => club.kind !== "business" && club.kind !== "agents")?.id || "");
  }, [clubs]);
  const categories = askCategories();
  return (
    <section className="stack" data-testid="home-feed">
      <h2>From your circles</h2>
      <p className="muted small">Shout-outs and asks from people you know.</p>
      {friends.length > 0 && (
        <form
          className="card stack"
          style={{ padding: 16 }}
          onSubmit={async (event) => {
            event.preventDefault();
            setError(null);
            try {
              const picked = categories.find((item) => item.slug === service);
              const prefix = intent === "shout" ? "Shout-out" : intent === "service" ? "Need a service" : "Need a pro";
              const text = picked ? `${prefix} · ${picked.name}: ${body}` : `${prefix}: ${body}`;
              await api(`/api/clubs/${circleId}/posts`, {
                body: { body: text, kind: intent === "shout" ? "note" : "ask", category: intent === "shout" ? null : service || null },
              });
              setBody("");
              onPosted();
            } catch (err) {
              setError(messageOf(err));
            }
          }}
        >
          <h3>Start a post</h3>
          <div className="chips scroll" data-testid="feed-intents">
            <button type="button" className={intent === "shout" ? "chip on" : "chip"} onClick={() => setIntent("shout")}>Shout-out</button>
            <button type="button" className={intent === "service" ? "chip on" : "chip"} onClick={() => setIntent("service")}>Ask for a service</button>
            <button type="button" className={intent === "pro" ? "chip on" : "chip"} onClick={() => setIntent("pro")}>Ask for a pro</button>
          </div>
          {intent !== "shout" && (
            <div className="stack">
              <h3>Category</h3>
              <div className="chips scroll" data-testid="ask-category">
                {categories.map((item) => (
                  <button key={item.slug} type="button" className={service === item.slug ? "chip on" : "chip"} onClick={() => setService(service === item.slug ? "" : item.slug)}>
                    {item.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          <label className="field">
            <span>{intent === "shout" ? "Shout-out" : intent === "service" ? "Ask for a service" : "Ask for a pro"}</span>
            <textarea value={body} onChange={(event) => setBody(event.target.value)} placeholder="Anyone have a house cleaner they love?" required />
          </label>
          {friends.length > 1 && (
            <label className="field">
              <span>Select circle to post in</span>
              <select value={circleId} onChange={(event) => setCircleId(event.target.value)}>
                {friends.map((club) => <option key={club.id} value={club.id}>{club.name}</option>)}
              </select>
            </label>
          )}
          {error && <p className="error">{error}</p>}
          <button className="btn btn-primary">Post to the circle</button>
        </form>
      )}
      <h3>Latest from your circles</h3>
      {items.length === 0 && <p className="muted">No shout-outs yet. Ask your people who they trust.</p>}
      <div className="feed">
        {items.map((item) => {
          const inner = (
            <>
              <div className="row">
                <Avatar name={item.author} src={item.photoUrl} size={36} />
                <span>
                  <strong>{item.author}</strong>
                  <span className="muted small" style={{ display: "block" }}>{item.kind === "share" ? `Shared · ${item.circle}` : item.circle}</span>
                </span>
              </div>
              <p>{item.body}</p>
            </>
          );
          return item.kind === "post" && item.clubId ? (
            <Link key={item.id} className="card stack feed-post" style={{ padding: 14 }} to={`/clubs/${item.clubId}/posts/${item.id}`} data-testid="feed-post">
              {inner}
            </Link>
          ) : (
            <article key={item.id} className="card stack" style={{ padding: 14 }}>
              {inner}
            </article>
          );
        })}
      </div>
    </section>
  );
}

function Recent({ activity }: { activity: { id: string; message: string; href: string | null }[] }) {
  if (activity.length === 0) return null;
  return (
    <section className="stack">
      <h2>Recent</h2>
      {activity.slice(0, 5).map((item) => (
        <p key={item.id} className="small">
          {item.href ? <Link to={item.href}>{item.message}</Link> : item.message}
        </p>
      ))}
    </section>
  );
}
