import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import { childLabel, formatDate, formatTime, meaningful, money, statusLabel } from "../format";
import { chargeLabel } from "../../shared/price";
import { areaPhrase } from "../../shared/place";
import type { Booking, Child, ClubSummary } from "../types";
import { categoryBySlug } from "../../shared/catalog";
import { isCareCategory } from "../../shared/care";
import { PhotoGrid } from "../gallery";
import { resizePhoto } from "../photo";
import { RouteStatus, StillVouchCard } from "../pro-demo";
import { Avatar, ErrorNote, Splash, StarPicker, Stars, StatusPill, messageOf, useTitle } from "../ui";
import { VouchForm } from "../vouch-form";

const steps = ["requested", "confirmed", "in_progress", "completed", "paid", "reviewed"];

export function JobsPage() {
  const { user } = useAuth();
  useTitle(user?.role === "sitter" ? "Jobs" : "Bookings");
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [offerings, setOfferings] = useState<Booking[]>([]);
  const [clubs, setClubs] = useState<ClubSummary[]>([]);
  const [quotes, setQuotes] = useState<{ id: string; description: string; categoryName: string | null; fromName?: string; providerName?: string; threadId: string }[]>([]);
  useEffect(() => {
    api<{ bookings: Booking[] }>("/api/bookings").then((data) => setBookings(data.bookings)).catch(() => undefined);
    api<{ sent: { id: string; description: string; categoryName: string | null; providerName: string; threadId: string }[]; received: { id: string; description: string; categoryName: string | null; fromName: string; threadId: string }[] }>("/api/quote-requests")
      .then((data) => setQuotes(user?.role === "sitter" ? data.received : data.sent))
      .catch(() => undefined);
    if (user?.role === "sitter") {
      api<{ offerings: Booking[] }>("/api/offerings").then((data) => setOfferings(data.offerings)).catch(() => undefined);
    }
    if (user?.role === "parent") {
      api<{ clubs: ClubSummary[] }>("/api/clubs").then((data) => setClubs(data.clubs)).catch(() => undefined);
    }
  }, [user?.role]);
  const inviteTo = clubs[0] ? `/clubs/${clubs[0].id}/invite` : "/clubs/new";
  const active = bookings.filter((booking) => ["requested", "confirmed", "in_progress"].includes(booking.status));
  const completed = bookings.filter((booking) => ["completed", "paid", "reviewed"].includes(booking.status));
  const closed = bookings.filter((booking) => ["declined", "cancelled"].includes(booking.status));
  const activeCount = active.length + offerings.length;
  const empty = bookings.length === 0 && offerings.length === 0;
  return (
    <div className="stack-lg">
      <header className="page-head">
        <h1>{user?.role === "sitter" ? "Jobs" : "Bookings"}</h1>
      </header>
      {quotes.length > 0 && (
        <section className="stack" data-testid="quote-inbox">
          <h2>Quote requests</h2>
          {quotes.map((quote) => (
            <Link key={quote.id + (quote.threadId || "")} className="card-link" to={`/inbox/${quote.threadId}`}>
              <span>
                <strong>{quote.categoryName || "Quote"} · {quote.fromName || quote.providerName}</strong>
                <span className="muted small">{quote.description}</span>
              </span>
            </Link>
          ))}
        </section>
      )}
      {!empty && (
        <>
          <section className="stack" data-testid="jobs-active">
            <h2>Active ({activeCount})</h2>
            {offerings.map((booking) => <JobLink key={booking.id} booking={booking} />)}
            {active.map((booking) => <JobLink key={booking.id} booking={booking} />)}
            {activeCount === 0 && <p className="muted">Nothing in progress.</p>}
          </section>
          <section className="stack" data-testid="jobs-completed">
            <h2>Completed ({completed.length})</h2>
            {completed.map((booking) => <JobLink key={booking.id} booking={booking} />)}
            {completed.length === 0 && <p className="muted">Finished jobs land here.</p>}
          </section>
        </>
      )}
      {closed.length > 0 && (
        <section className="stack" data-testid="jobs-closed">
          <h2 className="muted">Closed ({closed.length})</h2>
          {closed.map((booking) => <JobLink key={booking.id} booking={booking} />)}
        </section>
      )}
      {empty && (
        <div className="card empty-state empty-state-rich stack">
          <span className="empty-icon" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="5" width="18" height="16" rx="2.5" />
              <path d="M8 3v4M16 3v4M3 10h18" />
            </svg>
          </span>
          <h2>{user?.role === "sitter" ? "No bookings yet" : "No bookings yet"}</h2>
          <p className="muted">
            {user?.role === "sitter"
              ? "When a circle member requests you or posts a job, it will appear here."
              : "Book a trusted pro from your circles to keep schedules, notes, and messages in one place."}
          </p>
          {user?.role === "parent" && (
            <div className="empty-actions">
              <Link className="btn btn-primary" to="/book">Book a pro</Link>
              <div className="empty-secondary-row">
                <Link className="btn btn-ghost" to="/search">Browse pros</Link>
                <Link className="btn btn-ghost" to={inviteTo}>Invite to circle</Link>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function JobLink({ booking }: { booking: Booking }) {
  const { user } = useAuth();
  const other = user?.role === "sitter" ? booking.parent.name : booking.provider?.name || "Open job";
  return (
    <Link className="card-link" to={`/bookings/${booking.id}`}>
      <span>
        <strong>{formatDate(booking.date)} · {other}</strong>
        <span className="muted small job-meta">{statusLabel(booking.status)} · {chargeLabel(booking)}</span>
        <span className="muted small job-when">{formatTime(booking.startTime)}–{formatTime(booking.endTime)}</span>
        {areaPhrase(booking) && <span className="job-area small" data-testid="job-area">{areaPhrase(booking)}</span>}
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
  const [reviewPhoto, setReviewPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [quote, setQuote] = useState("55");
  const [quoteNote, setQuoteNote] = useState("");
  const [tip, setTip] = useState("5");
  const [note, setNote] = useState("");
  const [dispute, setDispute] = useState("");
  const [summary, setSummary] = useState("");
  const [donePhoto, setDonePhoto] = useState<string | null>(null);
  const [share, setShare] = useState(false);
  useTitle("Job sheet");

  function applyBooking(next: Booking) {
    setBooking(next);
    setSummary(next.completionSummary ?? "");
    setDonePhoto(next.completionPhoto ?? null);
    setShare(Boolean(next.sharedToCircle));
  }

  function load() {
    api<{ booking: Booking }>(`/api/bookings/${id}`)
      .then((data) => applyBooking(data.booking))
      .catch((err) => setError(messageOf(err)));
  }
  useEffect(load, [id]);

  async function act(path: string, body?: unknown) {
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ booking: Booking; warning?: string | null }>(path, body === undefined ? { method: "POST" } : { body });
      applyBooking(data.booking);
      if (data.warning) setError(data.warning);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  if (!user) return <Splash />;
  if (!booking) {
    return (
      <div className="stack" style={{ padding: 16 }}>
        {error ? <ErrorNote error={error} /> : <Splash />}
        {error && <Link to="/bookings">{user.role === "sitter" ? "Jobs" : "Bookings"}</Link>}
      </div>
    );
  }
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
      <Link className="back" to="/bookings">{user.role === "sitter" ? "Jobs" : "Bookings"}</Link>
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
        {areaPhrase(booking) && (
          <p data-testid="job-area"><span className="muted">Area</span><br />{areaPhrase(booking)}</p>
        )}
        {privateView && booking.address && (
          <p data-testid="job-address"><span className="muted">Address</span><br />{booking.address}</p>
        )}
        <div className="money-row"><span>Agreed</span><strong>{chargeLabel(booking)}</strong></div>
        {booking.paymentStatus === "authorized" && <p className="banner">This time is confirmed. You and your {providerNoun.toLowerCase()} can message each other below if anything changes.</p>}
        {booking.paymentStatus === "refunded" && <p className="notice">This job was cancelled.</p>}
        {booking.paymentStatus === "partial" && <p className="notice">This job was cancelled.</p>}
        {(booking.tipCents ?? 0) > 0 && <div className="money-row"><span>Tip</span><strong>{money(booking.tipCents ?? 0)}</strong></div>}
        {booking.details && Object.keys(booking.details).length > 0 && (
          <div>
            {Object.entries(booking.details).map(([key, value]) => (
              <p key={key}>
                <span className="muted">{key === "specialties" ? "Specialties" : service?.fields.find((field) => field.key === key)?.label ?? key}</span>
                <br />
                {typeof value === "boolean" ? (value ? "Yes" : "No") : String(value)}
              </p>
            ))}
          </div>
        )}
        {booking.pricingMode !== "estimate" && sitter && booking.feePreview && (
          <div className="money-row">
            <span>Platform fee {booking.feePreview.percent}%</span>
            <strong>{money(booking.feePreview.feeCents)}</strong>
          </div>
        )}
        {booking.pricingMode !== "estimate" && sitter && booking.feePreview && (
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
        {booking.category === "babysitting" && !booking.kids && booking.kidsCount > 0 && (
          <p className="muted">{booking.kidsCount} children. Details unlock for the assigned sitter.</p>
        )}
      </section>
      <RouteStatus
        booking={booking}
        canSend={Boolean(sitter)}
        busy={busy}
        onEta={(minutes) => act(`/api/bookings/${booking.id}/en-route`, { etaMinutes: minutes })}
      />
      <div className="stack">
        {(booking.canAccept || booking.canRespond) && (
          <button className="btn btn-primary btn-block" data-testid="accept-job" disabled={busy} onClick={() => act(`/api/bookings/${booking.id}/accept`)}>Accept</button>
        )}
        {booking.status === "requested" && booking.kind === "direct_request" && sitter && (
          <button className="btn btn-ghost btn-block" data-testid="decline-job" disabled={busy} onClick={() => act(`/api/bookings/${booking.id}/decline`)}>Decline</button>
        )}
        {booking.status === "confirmed" && (parent || sitter) && (
          <button className="btn btn-primary btn-block" data-testid="start-job" disabled={busy} onClick={() => act(`/api/bookings/${booking.id}/start`)}>Start</button>
        )}
        {booking.status === "in_progress" && (parent || sitter) && (
          <p className="muted small">Add what was done below, then finish the job.</p>
        )}
        {(booking.status === "requested" || booking.status === "confirmed") && parent && (
          <button className="btn btn-danger btn-block" disabled={busy} onClick={() => act(`/api/bookings/${booking.id}/cancel`)}>Cancel</button>
        )}
        {booking.status === "confirmed" && sitter && (
          <button className="btn btn-danger btn-block" disabled={busy} onClick={() => act(`/api/bookings/${booking.id}/provider-cancel`)}>Cancel</button>
        )}
      </div>
      {(booking.status === "requested" || booking.status === "confirmed") && parent && (
        <p className="small muted">
          Plans change? You can cancel before the job starts and message your {providerNoun.toLowerCase()} to pick a new time. After the job starts, open a dispute instead.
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
      {booking.canAccept && !isCareCategory(booking.category) && (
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
      {booking.pricingMode !== "estimate" && booking.status === "completed" && parent && (
        <form className="card stack" style={{ padding: 16 }} onSubmit={(event) => {
          event.preventDefault();
          act(`/api/bookings/${booking.id}/pay`, { cardNumber: card, exp, cvc });
        }}>
          <h2>Pay</h2>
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
          <button className="btn btn-clay" disabled={busy}>Pay {chargeLabel(booking)} with test card</button>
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
      {parent && booking.provider && ["completed", "paid", "reviewed"].includes(booking.status) && (
        <section className="card stack" style={{ padding: 16 }} data-testid="job-wrap">
          <p className="preview-label">Preview</p>
          <h2>Job completed</h2>
          <p className="muted small">Close the loop after the work wraps. A yes opens a vouch.</p>
          {booking.wrap?.completed === 1 ? (
            <p className="success">You marked this job completed.</p>
          ) : (
            <div className="row">
              <button className="btn btn-primary" type="button" data-testid="job-completed-yes" onClick={async () => {
                await api(`/api/bookings/${booking.id}/wrap`, { body: { completed: true } });
                load();
              }}>
                Yes, job completed
              </button>
              <button className="btn btn-ghost" type="button" onClick={async () => {
                await api(`/api/bookings/${booking.id}/wrap`, { body: { completed: false } });
                load();
              }}>
                Not yet
              </button>
            </div>
          )}
          {booking.wrap?.completed === 1 && booking.clubId && (
            <VouchForm clubId={booking.clubId} providerId={booking.provider.id} providerName={booking.provider.name} onDone={load} />
          )}
        </section>
      )}
      {parent && booking.provider && (
        <StillVouchCard
          providerId={booking.provider.id}
          providerName={booking.provider.name}
          state={booking.stillVouch}
          bookingId={booking.id}
          onDone={load}
        />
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
      {(booking.status === "in_progress" || booking.status === "completed" || booking.status === "paid" || booking.status === "reviewed") && (parent || sitter) && (
        <form
          className="card stack"
          style={{ padding: 16 }}
          data-testid="completion-form"
          onSubmit={(event) => {
            event.preventDefault();
            const care = isCareCategory(booking.category);
            const payload = {
              completionSummary: summary,
              ...(care ? {} : { completionPhoto: donePhoto }),
              ...(parent && booking.clubId ? { sharedToCircle: share } : {}),
            };
            act(booking.status === "in_progress" ? `/api/bookings/${booking.id}/complete` : `/api/bookings/${booking.id}/completion`, payload);
          }}
        >
          <h2>What was done</h2>
          <label className="field">
            <span>A short note</span>
            <textarea
              data-testid="completion-summary"
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              placeholder="Replaced kitchen faucet and checked shut-off valve"
            />
          </label>
          {!isCareCategory(booking.category) && (
            <label className="btn btn-ghost">
              {donePhoto ? "Completion photo attached" : "Add a completion photo"}
              <input
                type="file"
                accept="image/*"
                hidden
                data-testid="completion-photo"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) resizePhoto(file).then(setDonePhoto).catch((err) => setError(messageOf(err)));
                }}
              />
            </label>
          )}
          {!isCareCategory(booking.category) && donePhoto && (
            <PhotoGrid photos={[{ id: `${booking.id}-done`, photoUrl: donePhoto, caption: "What was done", kind: "after" }]} />
          )}
          {parent && booking.clubName && (
            <label className="discover-row">
              <span>
                <strong>Share to {booking.clubName}</strong>
                <span className="muted small" style={{ display: "block" }}>Off unless you turn it on. The circle sees the work, not the price or the address.</span>
              </span>
              <span className="switch">
                <input data-testid="share-circle" type="checkbox" checked={share} onChange={(event) => setShare(event.target.checked)} />
                <span />
              </span>
            </label>
          )}
          <button className="btn btn-primary" disabled={busy} type="submit">
            {booking.status === "in_progress" ? "Finish" : "Save"}
          </button>
        </form>
      )}
      {(booking.status === "paid" || booking.status === "reviewed") && (parent || sitter) && !booking.myReview && (
        <form className="card stack" style={{ padding: 16 }} data-testid="review-form" onSubmit={(event) => {
          event.preventDefault();
          act(`/api/bookings/${booking.id}/review`, {
            stars,
            body: text,
            ...(parent && booking.clubId ? { sharedToCircle: share } : {}),
            ...(isCareCategory(booking.category) ? {} : { photoUrl: reviewPhoto }),
          });
        }}>
          <h2>Leave a review</h2>
          <StarPicker value={stars} onChange={setStars} />
          <label className="field"><span>What should the circle know?</span><textarea value={text} onChange={(event) => setText(event.target.value)} required /></label>
          {parent && !isCareCategory(booking.category) && (
            <label className="btn btn-ghost">
              {reviewPhoto ? "Photo attached" : "Add a photo of the finished job"}
              <input type="file" accept="image/*" hidden onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) resizePhoto(file).then(setReviewPhoto).catch((err) => setError(messageOf(err)));
              }} />
            </label>
          )}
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
              {review.photoUrl && !isCareCategory(booking.category) && <PhotoGrid photos={[{ id: review.id, photoUrl: review.photoUrl, caption: "Finished job", kind: "after" }]} />}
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
    <div className="kid" data-testid="kid-line">
      <strong>{childLabel(kid)}</strong>
      {meaningful(kid.allergies) && <span>Allergies: {kid.allergies}</span>}
      {meaningful(kid.medications) && <span>Medications: {kid.medications}</span>}
      {meaningful(kid.bedtime) && <span>Bedtime {formatTime(kid.bedtime)}</span>}
      {meaningful(kid.notes) && <span>{kid.notes}</span>}
    </div>
  );
}
