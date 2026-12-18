import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import { formatDate, formatTime, meaningful, money, statusLabel } from "../format";
import type { Booking, Child, ClubSummary } from "../types";
import { categoryBySlug } from "../../shared/catalog";
import { Avatar, ErrorNote, Splash, StarPicker, Stars, StatusPill, messageOf, useTitle } from "../ui";

const steps = ["requested", "confirmed", "in_progress", "completed", "paid", "reviewed"];

export function JobsPage() {
  useTitle("Jobs");
  const { user } = useAuth();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [offerings, setOfferings] = useState<Booking[]>([]);
  const [clubs, setClubs] = useState<ClubSummary[]>([]);
  useEffect(() => {
    api<{ bookings: Booking[] }>("/api/bookings").then((data) => setBookings(data.bookings)).catch(() => undefined);
    if (user?.role === "sitter") {
      api<{ offerings: Booking[] }>("/api/offerings").then((data) => setOfferings(data.offerings)).catch(() => undefined);
    }
    if (user?.role === "parent") {
      api<{ clubs: ClubSummary[] }>("/api/clubs").then((data) => setClubs(data.clubs)).catch(() => undefined);
    }
  }, [user?.role]);
  const inviteTo = clubs[0] ? `/clubs/${clubs[0].id}/invite` : "/clubs/new";
  return (
    <div className="stack-lg">
      <header className="page-head">
        <h1>{user?.role === "sitter" ? "Jobs" : "Bookings"}</h1>
      </header>
      {offerings.length > 0 && (
        <section className="stack">
          <h2>Offerings you can take</h2>
          {offerings.map((booking) => <JobLink key={booking.id} booking={booking} />)}
        </section>
      )}
      <section className="stack">
        {bookings.map((booking) => <JobLink key={booking.id} booking={booking} />)}
        {bookings.length === 0 && offerings.length === 0 && (
          <div className="card empty-state stack">
            <p>{user?.role === "sitter" ? "No jobs need you yet." : "No one in your club yet — invite a friend"}</p>
            {user?.role === "parent" && (
              <>
                <Link className="btn btn-clay btn-block" to="/book">Book someone</Link>
                <Link className="btn btn-ghost btn-block" to={inviteTo}>Invite a friend</Link>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function JobLink({ booking }: { booking: Booking }) {
  return (
    <Link className="card-link" to={`/bookings/${booking.id}`}>
      <span>
        <strong>{formatDate(booking.date)} · {booking.provider?.name || booking.parent.name}</strong>
        <span className="muted small">{statusLabel(booking.status)} · {formatTime(booking.startTime)}–{formatTime(booking.endTime)} · {money(booking.totalCents)}</span>
      </span>
      <StatusPill status={booking.status} />
    </Link>
  );
}

export function JobSheet() {
  const { id = "" } = useParams();
  const { user, config } = useAuth();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [card, setCard] = useState("4242 4242 4242 4242");
  const [exp, setExp] = useState("12/34");
  const [cvc, setCvc] = useState("123");
  const [stars, setStars] = useState(5);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [quote, setQuote] = useState("55");
  const [quoteNote, setQuoteNote] = useState("");
  const [tip, setTip] = useState("5");
  const [note, setNote] = useState("");
  const [dispute, setDispute] = useState("");
  useTitle("Job sheet");

  function load() {
    api<{ booking: Booking }>(`/api/bookings/${id}`)
      .then((data) => setBooking(data.booking))
      .catch((err) => setError(messageOf(err)));
  }
  useEffect(load, [id]);

  async function act(path: string, body?: unknown) {
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ booking: Booking; warning?: string | null }>(path, body === undefined ? { method: "POST" } : { body });
      setBooking(data.booking);
      if (data.warning) setError(data.warning);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  if (!user) return <Splash />;
  if (!booking) return error ? <ErrorNote error={error} /> : <Splash />;
  const parent = booking.parent.id === user.id;
  const sitter = booking.provider?.id === user.id;
  const service = categoryBySlug(booking.category);
  const providerNoun = service?.providerNoun ?? "Provider";
  const clientNoun = service?.clientNoun ?? "Client";
  const privateView = booking.instructions !== null;
  const index = steps.indexOf(booking.status);
  const allergies = (booking.kids ?? []).filter((kid) => meaningful(kid.allergies));

  return (
    <div className="stack-lg" data-testid="job-sheet">
      <Link className="back" to="/bookings">Jobs</Link>
      <header className="page-head">
        <p className="kicker">Job sheet · {booking.categoryName}</p>
        <h1>{formatDate(booking.date)}</h1>
        <p>{formatTime(booking.startTime)}–{formatTime(booking.endTime)}</p>
        <StatusPill status={booking.status} />
      </header>
      {index >= 0 && (
        <div className="stepper" aria-hidden="true">
          {steps.map((step, stepIndex) => (
            <div key={step} className={`step ${stepIndex < index ? "done" : ""} ${stepIndex === index ? "now" : ""}`} />
          ))}
        </div>
      )}
      {(booking.status === "declined" || booking.status === "cancelled") && (
        <p className="notice">This job is {statusLabel(booking.status).toLowerCase()}.</p>
      )}
      {booking.status === "in_progress" && <p className="banner">Happening now.</p>}
      {allergies.length > 0 && (
        <div className="allergy">
          Allergy: {allergies.map((kid) => `${kid.name} — ${kid.allergies}`).join(". ")}
        </div>
      )}
      <section className="sheet">
        <Party label={parent ? providerNoun : clientNoun} person={parent ? booking.provider : booking.parent} fallback={parent ? `Waiting for a ${providerNoun.toLowerCase()}` : booking.parent.name} />
        {privateView && parent && (
          <Party label="Your info" person={booking.parent} fallback={booking.parent.name} />
        )}
        {privateView && booking.address && (
          <p><span className="muted">Address</span><br />{booking.address}</p>
        )}
        <div className="money-row"><span>Agreed</span><strong>{money(booking.totalCents)}</strong></div>
        {booking.paymentStatus === "authorized" && <p className="banner">Card hold is in place. It is captured when the job is finished.</p>}
        {booking.paymentStatus === "refunded" && <p className="notice">The hold was released. {booking.refundCents ? money(booking.refundCents) + " refunded." : ""}</p>}
        {booking.paymentStatus === "partial" && <p className="notice">A cancellation fee was kept and the rest of the hold was released.</p>}
        {(booking.tipCents ?? 0) > 0 && <div className="money-row"><span>Tip</span><strong>{money(booking.tipCents ?? 0)}</strong></div>}
        {booking.details && Object.keys(booking.details).length > 0 && (
          <div>
            {Object.entries(booking.details).map(([key, value]) => (
              <p key={key}>
                <span className="muted">{service?.fields.find((field) => field.key === key)?.label ?? key}</span>
                <br />
                {typeof value === "boolean" ? (value ? "Yes" : "No") : String(value)}
              </p>
            ))}
          </div>
        )}
        {sitter && booking.feePreview && (
          <div className="money-row">
            <span>Platform fee {booking.feePreview.percent}%</span>
            <strong>{money(booking.feePreview.feeCents)}</strong>
          </div>
        )}
        {sitter && booking.feePreview && (
          <div className="money-row"><span>{providerNoun} receives</span><strong>{money(booking.feePreview.payoutCents)}</strong></div>
        )}
        {booking.requirements && <p><span className="muted">Requirements</span><br />{booking.requirements}</p>}
        {privateView && booking.instructions && <p><span className="muted">Notes for the {providerNoun.toLowerCase()}</span><br />{booking.instructions}</p>}
        {booking.homeBy && <p className="banner">Home by {formatTime(booking.homeBy)}</p>}
        {booking.kids && booking.kids.length > 0 && (
          <div>
            {booking.kids.map((kid) => <KidRow key={kid.id || kid.name} kid={kid} />)}
          </div>
        )}
        {!booking.kids && <p className="muted">{booking.kidsCount} children. Details unlock for the assigned sitter.</p>}
      </section>
      <div className="stack">
        {booking.canAccept && <button className="btn btn-primary btn-block" disabled={busy} onClick={() => act(`/api/bookings/${booking.id}/accept`)}>Accept</button>}
        {booking.status === "requested" && booking.kind === "direct_request" && sitter && (
          <button className="btn btn-ghost btn-block" disabled={busy} onClick={() => act(`/api/bookings/${booking.id}/decline`)}>Decline</button>
        )}
        {booking.status === "confirmed" && (parent || sitter) && (
          <button className="btn btn-primary btn-block" disabled={busy} onClick={() => act(`/api/bookings/${booking.id}/start`)}>Start</button>
        )}
        {booking.status === "in_progress" && (parent || sitter) && (
          <button className="btn btn-primary btn-block" disabled={busy} onClick={() => act(`/api/bookings/${booking.id}/complete`)}>Finish</button>
        )}
        {(booking.status === "requested" || booking.status === "confirmed") && parent && (
          <button className="btn btn-danger btn-block" disabled={busy} onClick={() => act(`/api/bookings/${booking.id}/cancel`)}>Cancel</button>
        )}
        {booking.status === "confirmed" && sitter && (
          <button className="btn btn-danger btn-block" disabled={busy} onClick={() => act(`/api/bookings/${booking.id}/provider-cancel`)}>Cancel and release the hold</button>
        )}
      </div>
      {(booking.status === "requested" || booking.status === "confirmed") && parent && (
        <p className="small muted">
          Cancelling more than 24 hours ahead releases a hold in full. Inside 24 hours, half is kept. After the job starts, open a dispute instead.
        </p>
      )}
      {booking.status === "requested" && !booking.provider && (booking.quotes ?? []).length > 0 && (
        <section className="stack">
          <h2>Quotes</h2>
          {(booking.quotes ?? []).map((item) => (
            <article key={item.id} className="card" style={{ padding: 12 }}>
              <strong>{item.providerName} · {money(item.amountCents)}</strong>
              <p>{item.message}</p>
              <p className="small muted">{item.status}</p>
              {parent && item.status === "offered" && (
                <button className="btn btn-primary" type="button" disabled={busy} onClick={() => act(`/api/quotes/${item.id}/accept`)}>Accept quote</button>
              )}
            </article>
          ))}
        </section>
      )}
      {booking.canAccept && booking.category !== "babysitting" && (
        <form className="card stack" style={{ padding: 16 }} onSubmit={(event) => {
          event.preventDefault();
          act(`/api/bookings/${booking.id}/quotes`, { amountCents: Math.round(Number(quote) * 100), message: quoteNote });
        }}>
          <h2>Send a quote</h2>
          <label className="field"><span>Amount</span><input inputMode="decimal" value={quote} onChange={(event) => setQuote(event.target.value)} /></label>
          <label className="field"><span>Note</span><textarea value={quoteNote} onChange={(event) => setQuoteNote(event.target.value)} /></label>
          <button className="btn btn-primary" disabled={busy}>Quote</button>
        </form>
      )}
      {(booking.status === "confirmed" && booking.paymentStatus === "unpaid" || booking.status === "completed") && parent && (
        <form className="card stack" style={{ padding: 16 }} onSubmit={(event) => {
          event.preventDefault();
          act(`/api/bookings/${booking.id}/pay`, { cardNumber: card, exp, cvc });
        }}>
          <h2>{booking.status === "confirmed" ? "Place a hold" : "Pay"}</h2>
          <p className="muted">
            {config?.paymentsMode === "stripe"
              ? "Stripe test mode. 4242 pays, 4000…0002 declines. No live charge."
              : "Mock test payment. No charge is sent. Use 4242 4242 4242 4242. Set STRIPE_SECRET_KEY to use Stripe test mode."}
          </p>
          <label className="field"><span>Card number</span><input value={card} onChange={(event) => setCard(event.target.value)} autoComplete="off" /></label>
          <div className="row">
            <label className="field"><span>Exp</span><input value={exp} onChange={(event) => setExp(event.target.value)} placeholder="MM/YY" /></label>
            <label className="field"><span>CVC</span><input value={cvc} onChange={(event) => setCvc(event.target.value)} /></label>
          </div>
          <button className="btn btn-clay" disabled={busy}>{booking.status === "confirmed" ? "Hold" : "Pay"} {money(booking.totalCents)} with test card</button>
        </form>
      )}
      {(booking.status === "paid" || booking.status === "reviewed") && parent && (
        <form className="card stack" style={{ padding: 16 }} onSubmit={(event) => {
          event.preventDefault();
          act(`/api/bookings/${booking.id}/tip`, { amountCents: Math.round(Number(tip) * 100), cardNumber: card });
        }}>
          <h2>Tip</h2>
          <p className="small muted">The tip goes to the provider.</p>
          <label className="field"><span>Tip amount</span><input inputMode="decimal" value={tip} onChange={(event) => setTip(event.target.value)} /></label>
          <button className="btn btn-ghost" disabled={busy}>Send tip</button>
        </form>
      )}
      {(parent || sitter) && booking.provider && (
        <form className="card stack" style={{ padding: 16 }} onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          try {
            await api("/api/threads", { body: { bookingId: booking.id, body: note } });
            setNote("");
            setError(null);
          } catch (err) {
            setError(messageOf(err));
          } finally {
            setBusy(false);
          }
        }}>
          <h2>Message</h2>
          <label className="field"><span>Note for {parent ? booking.provider.name : booking.parent.name}</span><textarea value={note} onChange={(event) => setNote(event.target.value)} required /></label>
          <button className="btn btn-ghost" disabled={busy}>Send</button>
        </form>
      )}
      {(booking.status === "in_progress" || booking.status === "completed" || booking.status === "paid" || booking.status === "reviewed") && (parent || sitter) && (
        <form className="card stack" style={{ padding: 16 }} onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          try {
            await api(`/api/bookings/${booking.id}/dispute`, { body: { body: dispute } });
            setDispute("");
            setError("Dispute sent to an admin.");
          } catch (err) {
            setError(messageOf(err));
          } finally {
            setBusy(false);
          }
        }}>
          <h2>Something wrong?</h2>
          <label className="field"><span>Tell an admin</span><textarea value={dispute} onChange={(event) => setDispute(event.target.value)} required /></label>
          <button className="btn btn-danger" disabled={busy}>Open a dispute</button>
        </form>
      )}
      {booking.paymentStatus !== "unpaid" && (parent || sitter) && (
        <p><a href={`/api/bookings/${booking.id}/receipt`} onClick={async (event) => {
          event.preventDefault();
          const data = await api<{ receipt: { serviceCents: number; tipCents: number; totalCents: number; feeCents?: number; payoutCents?: number } }>(`/api/bookings/${booking.id}/receipt`);
          const receipt = data.receipt;
          const lines = [`Service ${money(receipt.serviceCents)}`, `Tip ${money(receipt.tipCents)}`, `Total ${money(receipt.totalCents)}`];
          if ((sitter || user.role === "admin") && receipt.feeCents != null) {
            lines.splice(1, 0, `Platform fee ${money(receipt.feeCents)}`, `${providerNoun} receives ${money(receipt.payoutCents ?? 0)}`);
          }
          window.alert(`Receipt\n${lines.join("\n")}`);
        }}>View receipt</a></p>
      )}
      {(booking.status === "paid" || booking.status === "reviewed") && (parent || sitter) && !booking.myReview && (
        <form className="card stack" style={{ padding: 16 }} data-testid="review-form" onSubmit={(event) => {
          event.preventDefault();
          act(`/api/bookings/${booking.id}/review`, { stars, body: text });
        }}>
          <h2>Leave a review</h2>
          <StarPicker value={stars} onChange={setStars} />
          <label className="field"><span>What should the club know?</span><textarea value={text} onChange={(event) => setText(event.target.value)} required /></label>
          <button className="btn btn-primary" disabled={busy}>Submit review</button>
        </form>
      )}
      {booking.reviews.length > 0 && (
        <section className="stack">
          <h2>Reviews</h2>
          {booking.reviews.map((review) => (
            <article key={review.id}>
              <Stars value={review.stars} />
              <p>{review.body}</p>
              <p className="small muted">{review.authorName}</p>
            </article>
          ))}
        </section>
      )}
      <ErrorNote error={error} />
    </div>
  );
}

function Party({ label, person, fallback }: { label: string; person: Booking["parent"] | null; fallback: string }) {
  return (
    <div className="row">
      <Avatar name={person?.name || fallback} src={person?.photoUrl} />
      <div>
        <p className="small muted">{label}</p>
        <strong>{person?.name || fallback}</strong>
        {person?.phone && <div><a href={`tel:${person.phone}`}>{person.phone}</a></div>}
      </div>
    </div>
  );
}

function KidRow({ kid }: { kid: Child }) {
  return (
    <div className="kid">
      <strong>{kid.name}{kid.age !== null ? ` · ${kid.age}` : ""}</strong>
      {meaningful(kid.allergies) && <span>Allergies: {kid.allergies}</span>}
      {meaningful(kid.medications) && <span>Medications: {kid.medications}</span>}
      {meaningful(kid.bedtime) && <span>Bedtime {formatTime(kid.bedtime)}</span>}
      {meaningful(kid.notes) && <span>{kid.notes}</span>}
    </div>
  );
}
