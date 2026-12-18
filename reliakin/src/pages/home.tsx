import { Link } from "react-router-dom";
import { brand } from "../../shared/brand";
import { useAuth } from "../auth";
import type { Booking, User } from "../types";
import { formatDate, formatTime, isoOffset, money, statusLabel } from "../format";
import { Avatar, StatusPill, useTitle } from "../ui";
import { useEffect, useState } from "react";
import { api } from "../api";
import type { ClubSummary } from "../types";

type HomeData = {
  clubs: ClubSummary[];
  bookings: Booking[];
  offerings: Booking[];
  activity: { id: string; message: string; href: string | null; createdAt: string }[];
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
  useEffect(() => {
    api<HomeData>("/api/home").then(setData).catch(() => setData(null));
  }, []);
  if (!user) return null;
  const bookings = data?.bookings ?? [];
  const needs = bookings.filter((booking) => attention(booking, user));
  const upcoming = bookings.filter((booking) => ["confirmed", "in_progress", "requested"].includes(booking.status));
  const today = isoOffset(0);
  const provider = user.role === "sitter";
  const requests = bookings.filter((booking) => booking.canAccept || (booking.status === "requested" && booking.kind === "direct_request" && booking.provider?.id === user.id));
  const todayJobs = bookings.filter((booking) => booking.date === today && ["requested", "confirmed", "in_progress"].includes(booking.status) && !requests.some((item) => item.id === booking.id));
  const missingProfile =
    user.role === "parent" && (!user.phone || !user.address || children.length === 0);
  const missingSitter = user.role === "sitter" && !user.hourlyRateCents;

  return (
    <div className="stack-lg" data-testid={provider ? "provider-home" : "client-home"}>
      <header className="page-head">
        <p className="kicker">{brand.name}</p>
        <h1>Hello, {user.name.split(" ")[0]}</h1>
        <p className="muted">{brand.tagline}</p>
      </header>
      {user.role === "parent" && <Link className="btn btn-clay btn-block" to="/book">Book someone</Link>}
      {missingProfile && (
        <div className="banner">
          Add your phone, address, and kids so a job sheet can include allergies and bedtime. <Link to="/profile">Edit profile</Link>
        </div>
      )}
      {missingSitter && (
        <div className="banner">
          Add your rate and hours so parents can request you. <Link to="/profile">Edit profile</Link>
        </div>
      )}
      {provider ? (
        <section className="stack">
          <h2>Do this next</h2>
          {requests.map((booking) => (
            <Link key={booking.id} className="card-link" to={`/bookings/${booking.id}`}>
              <span>
                <strong>New request · {booking.parent.name}</strong>
                <span className="muted small">{formatDate(booking.date)} · {formatTime(booking.startTime)}–{formatTime(booking.endTime)}</span>
              </span>
            </Link>
          ))}
          {(data?.offerings ?? []).map((booking) => (
            <Link key={booking.id} className="card-link" to={`/bookings/${booking.id}`}>
              <span>
                <strong>Send a quote · {booking.parent.name}</strong>
                <span className="muted small">{formatDate(booking.date)} · {money(booking.totalCents)}</span>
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
          {requests.length === 0 && (data?.offerings.length ?? 0) === 0 && todayJobs.length === 0 && (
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
                <span className="muted small">{formatTime(booking.startTime)}–{formatTime(booking.endTime)} · {money(booking.totalCents)}</span>
              </span>
            </Link>
          ))}
        </section>
      )}
      {provider ? (
        <details className="fold">
          <summary>Clubs and history</summary>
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
          <ClubList clubs={data?.clubs ?? []} />
          {upcoming.length > 0 && (
            <section className="stack">
              <h2>Coming up</h2>
              {upcoming.slice(0, 4).map((booking) => (
                <Link key={booking.id} className="card-link" to={`/bookings/${booking.id}`}>
                  <span>
                    <strong>{formatDate(booking.date)} · {booking.provider?.name || "Open job"}</strong>
                    <span className="muted small">{statusLabel(booking.status)} · {formatTime(booking.startTime)}–{formatTime(booking.endTime)}</span>
                  </span>
                  <StatusPill status={booking.status} />
                </Link>
              ))}
            </section>
          )}
          <Recent activity={data?.activity ?? []} />
        </>
      )}
    </div>
  );
}

function ClubList({ clubs, provider = false }: { clubs: ClubSummary[]; provider?: boolean }) {
  return (
    <section className="stack">
      <div className="spread">
        <h2>{provider ? "Clubs you work with" : "Your clubs"}</h2>
        {!provider && <Link to="/clubs/new">Start a club</Link>}
      </div>
      {clubs.map((club) => (
        <Link key={club.id} className="card-link" to={`/clubs/${club.id}`}>
          <span>
            <strong>{club.name}</strong>
            <span className="muted small">
              {club.kind === "business" || club.kind === "agents"
                ? `${club.businessName || "Business club"} · ${club.sitterCount} pros`
                : `${club.categoryName} · ${club.memberCount ?? 0} parents · ${club.sitterCount} sitters`}
            </span>
          </span>
        </Link>
      ))}
      {clubs.length === 0 && (
        <div className="card empty-state stack">
          <p>No one in your club yet — invite a friend</p>
          <Link className="btn btn-clay btn-block" to="/clubs/new">Start a club</Link>
        </div>
      )}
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
