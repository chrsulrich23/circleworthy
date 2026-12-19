import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { brand } from "../../shared/brand";
import { byName } from "../../shared/catalog";
import { SpecialtyPicker } from "../specialties";
import { api } from "../api";
import { useAuth } from "../auth";
import { FieldInputs, detailPayload } from "../fields";
import { money } from "../format";
import type { FieldDef, ServiceCategory } from "../types";
import { BrandLockup, ErrorNote, Splash, messageOf, useTitle } from "../ui";

export function useCategories() {
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  useEffect(() => {
    api<{ categories: ServiceCategory[] }>("/api/categories")
      .then((data) => setCategories(data.categories))
      .catch(() => undefined);
  }, []);
  return categories;
}

const drafts = [
  {
    slug: "terms",
    title: "Terms of use",
    body: [
      "This draft is for attorney review. It is not legal advice and it is not a finished contract.",
      `${brand.name} is a place for people to introduce service providers they already trust. The people hiring and the people doing the work make their own agreement. ${brand.name} is not the employer of a provider, and it does not supervise the job.`,
      "Members are 18 or older. Service pros are 18 or older, or 14–17 with a parent or guardian's approval before they can be found or take a booking. A teen pro's profile stays inside invited private circles, the parent is copied on booking requests, and any payout account belongs to an adult. Babysitting is only offered by pros who are 18 or older.",
      "Payments in this build run in Stripe test mode or a local mock. A live launch needs a reviewed cancellation policy, a real payment account, and counsel.",
      "We can suspend an account that is used to harm someone, to spam, or to break the law. You can delete your account from your profile.",
    ],
  },
  {
    slug: "privacy",
    title: "Privacy policy",
    body: [
      "This draft is for attorney review. It is not a finished privacy policy.",
      "We store the account details you give us: name, email, phone, address, photos, kids' care notes, messages, and booking history. Care notes such as allergies are shown only to the parent, the assigned provider, and an admin.",
      "Circle feeds stay inside the circle. You can belong to as many circles as you have in real life. You see the names only of circles you belong to. Search can show a provider's public card outside your circles. Phone numbers on a provider card are shown to members who share a circle with that provider. A teen pro's date of birth and parent or guardian contact are stored so we can check age and send booking copies.",
      "Photos stay on this server's disk in development. A launch can move them to private S3-compatible storage. CircleWorthy never sells or shares your personal information with third parties.",
      "Sign-in can use a password, a magic link, Google, or Apple when those providers are configured. Sessions last 30 days. Deleting an account retires the email and removes the password.",
    ],
  },
  {
    slug: "providers",
    title: "Provider agreement",
    body: [
      "This draft is for attorney review. It is not a finished provider agreement.",
      `You offer services as an independent person, not as an employee of ${brand.name}. You set your rate, you choose which jobs to accept, and you are responsible for licenses, insurance, and taxes that apply to your work.`,
      "Babysitting is only offered by pros who are 18 or older. A pro who is 14–17 needs a parent or guardian to approve the account before it can be found or take bookings, and any payout account belongs to an adult. The verification badge is set by an admin. A background-check vendor is not connected in this version.",
      "Your payout is the amount on your job and on Earnings. Tips are paid to you in full. Payouts use Stripe Connect Express when a test or live account is connected. Until then, a mock payout is recorded on the booking.",
      "You can cancel a confirmed job before it starts. If plans change, message each other to pick a new time. After a job starts, disagreements go through a dispute.",
    ],
  },
  {
    slug: "cancellations",
    title: "Cancellations",
    body: [
      "This draft is for attorney review. It is not a finished refund policy.",
      "Booking on CircleWorthy only sets a time. The client and the provider agree on when to meet or start the work.",
      "Either side can cancel a confirmed job before it starts. If plans change, message each other to pick a new time.",
      "After a job is in progress, the client or provider opens a dispute. An admin can refund a captured payment. There is no self-serve refund after the job has started.",
    ],
  },
] as const;

export function LegalPage() {
  const { slug = "" } = useParams();
  const page = drafts.find((item) => item.slug === slug);
  useTitle(page?.title || "Legal");
  if (!page) {
    return (
      <div className="stack">
        <h1>That page isn't here</h1>
        <Link to="/legal/terms">Terms</Link>
      </div>
    );
  }
  return (
    <article className="stack-lg legal">
      <p className="banner">Draft for attorney review. Not legal advice.</p>
      <header className="page-head">
        <BrandLockup size={32} />
        <h1>{page.title}</h1>
      </header>
      {page.body.map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
      <p className="small muted">
        Also see <Link to="/legal/terms">Terms</Link>, <Link to="/legal/privacy">Privacy</Link>,{" "}
        <Link to="/legal/providers">Provider agreement</Link>, and <Link to="/legal/cancellations">Cancellations</Link>.
      </p>
    </article>
  );
}

export function ResetPage() {
  useTitle("Reset password");
  const [params] = useSearchParams();
  const token = params.get("token") || "";
  const navigate = useNavigate();
  const { applyToken } = useAuth();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const data = await api<{ token: string }>("/api/auth/reset", { body: { token, password } });
      await applyToken(data.token);
      navigate("/home");
    } catch (err) {
      setError(messageOf(err));
    }
  }
  return (
    <div className="auth-wrap">
      <form className="auth-card stack" onSubmit={submit}>
        <BrandLockup size={36} />
        <h1>Choose a new password</h1>
        <label className="field">
          <span>New password</span>
          <input type="password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required />
        </label>
        <ErrorNote error={error} />
        <button className="btn btn-primary">Save and sign in</button>
      </form>
    </div>
  );
}

export function ForgotPage() {
  useTitle("Reset password");
  const [email, setEmail] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const data = await api<{ message: string; previewUrl: string | null }>("/api/auth/forgot", { body: { email } });
      setMessage(data.message);
      setPreview(data.previewUrl);
    } catch (err) {
      setError(messageOf(err));
    }
  }
  return (
    <div className="auth-wrap">
      <form className="auth-card stack" onSubmit={submit}>
        <BrandLockup size={36} />
        <Link className="back" to="/">Back</Link>
        <h1>Reset your password</h1>
        <label className="field">
          <span>Email</span>
          <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </label>
        <ErrorNote error={error} />
        {message && <p className="success">{message}</p>}
        {preview && (
          <p>
            <a href={preview}>Open the reset link</a>
          </p>
        )}
        <button className="btn btn-primary">Send reset link</button>
      </form>
    </div>
  );
}

export function CookieNotice() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setOpen(localStorage.getItem("reliakin.cookies") !== "1");
  }, []);
  if (!open) return null;
  return (
    <div className="cookie" role="dialog" aria-label="Cookie notice">
      <p>
        {brand.name} stores a sign-in token in this browser. We don't use advertising cookies.{" "}
        <Link to="/legal/privacy">Privacy draft</Link>
      </p>
      <button
        className="btn btn-primary"
        type="button"
        onClick={() => {
          localStorage.setItem("reliakin.cookies", "1");
          setOpen(false);
        }}
      >
        OK
      </button>
    </div>
  );
}

function MessageBody({ body }: { body: string }) {
  return (
    <>
      {body.split("\n").map((line, index) => {
        const photo = /^Photo: (\S+)$/.exec(line)?.[1];
        if (photo && (photo.startsWith("/api/uploads/") || photo.startsWith("/gallery/") || photo.startsWith("https://"))) {
          return <img key={index} src={photo} alt="Attached photo" style={{ width: "100%", borderRadius: 12, marginTop: 8 }} />;
        }
        return line ? <span key={index} style={{ display: "block" }}>{line}</span> : <br key={index} />;
      })}
    </>
  );
}

type Thread = { id: string; bookingId: string | null; withName: string; lastBody: string | null; lastAt: string | null };

export function InboxPage() {
  useTitle("Inbox");
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<{ threads: Thread[] }>("/api/inbox")
      .then((data) => setThreads(data.threads))
      .catch((err) => setError(messageOf(err)));
  }, []);
  if (!threads) return error ? <ErrorNote error={error} /> : <Splash />;
  return (
    <div className="stack-lg">
      <header className="page-head">
        <h1>Inbox</h1>
        <p className="muted">Messages stay on the job, between the client and the provider.</p>
      </header>
      {threads.length === 0 && <p className="notice">No messages yet. Open a job sheet to write the other person.</p>}
      <div className="stack">
        {threads.map((thread) => (
          <Link key={thread.id} className="card-link" to={`/inbox/${thread.id}`}>
            <span>
              <strong>{thread.withName}</strong>
              <span className="muted small">{thread.lastBody || "New conversation"}</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}

export function ThreadPage() {
  const { id = "" } = useParams();
  const [messages, setMessages] = useState<{ id: string; senderName: string; body: string; mine: boolean }[] | null>(null);
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  useTitle("Message");
  function load() {
    api<{ thread: { bookingId: string | null }; messages: { id: string; senderName: string; body: string; mine: boolean }[] }>(
      `/api/threads/${id}`,
    )
      .then((data) => {
        setMessages(data.messages);
        setBookingId(data.thread.bookingId);
      })
      .catch((err) => setError(messageOf(err)));
  }
  useEffect(load, [id]);
  async function send(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await api("/api/threads", { body: { threadId: id, body: text } });
      setText("");
      load();
    } catch (err) {
      setError(messageOf(err));
    }
  }
  if (!messages) {
    return (
      <div className="stack" style={{ padding: 16 }}>
        {error ? <ErrorNote error={error} /> : <Splash />}
        {error && <Link to="/inbox">Inbox</Link>}
      </div>
    );
  }
  return (
    <div className="stack-lg">
      <Link className="back" to="/inbox">Inbox</Link>
      {bookingId && <Link to={`/bookings/${bookingId}`}>Open the job</Link>}
      <div className="stack">
        {messages.map((message) => (
          <article key={message.id} className="card" style={{ padding: 12 }}>
            <p className="small muted">{message.mine ? "You" : message.senderName}</p>
            <MessageBody body={message.body} />
          </article>
        ))}
      </div>
      <form className="stack" onSubmit={send}>
        <label className="field">
          <span>Reply</span>
          <textarea value={text} onChange={(event) => setText(event.target.value)} required />
        </label>
        <ErrorNote error={error} />
        <button className="btn btn-primary">Send</button>
      </form>
    </div>
  );
}

export function EarningsPage() {
  useTitle("Earnings");
  const { user } = useAuth();
  const [data, setData] = useState<{
    payoutsCents: number;
    tipsCents: number;
    heldCents: number;
    feesCents: number;
    connectAccount: string | null;
    events: { id: string; kind: string; amountCents: number; feeCents: number; note: string | null; createdAt: string; bookingId: string }[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!user || user.role !== "sitter") return;
    api<NonNullable<typeof data>>("/api/me/earnings")
      .then(setData)
      .catch((err) => setError(messageOf(err)));
  }, [user?.role]);
  if (user && user.role !== "sitter") {
    return (
      <div className="stack" style={{ padding: 16 }}>
        <h1>Earnings</h1>
        <p>Earnings are on a pro account.</p>
        <Link to="/home">Home</Link>
      </div>
    );
  }
  if (!data) return error ? <ErrorNote error={error} /> : <Splash />;
  return (
    <div className="stack-lg">
      <header className="page-head">
        <h1>Earnings</h1>
        <p className="muted">Payouts are recorded when a finished job is paid. Tips are not charged a fee.</p>
      </header>
      <div className="action-grid">
        <div className="card" style={{ padding: 12 }}>
          <strong>{money(data.payoutsCents)}</strong>
          <div className="muted">Paid out</div>
        </div>
        <div className="card" style={{ padding: 12 }}>
          <strong>{money(data.heldCents)}</strong>
          <div className="muted">Pending</div>
        </div>
        <div className="card" style={{ padding: 12 }}>
          <strong>{money(data.tipsCents)}</strong>
          <div className="muted">Tips</div>
        </div>
        <div className="card" style={{ padding: 12 }}>
          <strong>{money(data.feesCents)}</strong>
          <div className="muted">Platform fee</div>
        </div>
      </div>
      <p className="small muted">Payout account: {data.connectAccount || "Not connected yet. Use the button on your profile."}</p>
      {data.events.length === 0 && <p className="notice">No payouts yet. They show up after a job is paid.</p>}
      <div className="stack">
        {data.events.map((event) => (
          <Link key={event.id} className="card-link" to={`/bookings/${event.bookingId}`}>
            <span>
              <strong>
                {event.kind} · {money(event.amountCents)}
                {event.feeCents > 0 ? ` · fee ${money(event.feeCents)}` : ""}
              </strong>
              <span className="muted small">{event.note || event.createdAt}</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}

export function ProviderDesk() {
  const { user, refresh } = useAuth();
  const categories = useCategories();
  const [dob, setDob] = useState("");
  const [services, setServices] = useState<{ category: string; rateCents: number | null; profile: Record<string, string | number | boolean>; subServices?: string[] }[]>([]);
  const [category, setCategory] = useState("babysitting");
  const [rate, setRate] = useState("");
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  const [specialties, setSpecialties] = useState<string[]>([]);
  const [age, setAge] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<{ services: typeof services; ageConfirmed: boolean }>("/api/me/services")
      .then((data) => {
        setServices(data.services);
        setAge(data.ageConfirmed);
        const saved = data.services.find((service) => service.category === "babysitting") ?? data.services[0];
        if (!saved) return;
        setCategory(saved.category);
        setValues((saved.profile ?? {}) as Record<string, string | boolean>);
        setSpecialties(saved.subServices ?? []);
        setRate(saved.rateCents ? String(saved.rateCents / 100) : "");
      })
      .catch((err) => setError(messageOf(err)));
  }, []);
  const def = categories.find((item) => item.slug === category);
  const profileFields = (def?.fields ?? []).filter((field) => field.profile && (field.key !== "licenseNumber" || category === "real-estate-agent"));
  const needsDob = Boolean(user && (user.authProvider === "google" || user.authProvider === "apple") && !user.dateOfBirth);
  async function save(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      if (needsDob) {
        await api("/api/me/age", { body: { confirmed: true, dateOfBirth: dob } });
        await refresh();
      }
      const data = await api<{ services: typeof services }>("/api/me/services", {
        method: "PUT",
        body: {
          category,
          rateCents: rate ? Math.round(Number(rate) * 100) : null,
          profile: detailPayload(profileFields, values),
          subServices: specialties,
          ageConfirmed: age,
          active: true,
        },
      });
      setServices(data.services);
      setNote("Service saved.");
    } catch (err) {
      setError(messageOf(err));
    }
  }
  async function connect() {
    setError(null);
    try {
      const data = await api<{ url: string; mock: boolean; accountId: string }>("/api/me/connect", { method: "POST" });
      if (data.mock) {
        setNote(`Test payout account ${data.accountId} is ready. No Stripe key is set, so this stays a mock Connect account.`);
        return;
      }
      window.location.href = data.url;
    } catch (err) {
      setError(messageOf(err));
    }
  }
  async function requestCheck() {
    try {
      const data = await api<{ note: string }>("/api/me/background-check", { method: "POST" });
      setNote(data.note);
    } catch (err) {
      setError(messageOf(err));
    }
  }
  return (
    <section className="stack">
      <h2>Services you offer</h2>
      {services.length === 0 && <p className="muted">Add a service so people can find you in that category.</p>}
      {services.map((service) => (
        <p key={service.category} className="notice">
          {categories.find((item) => item.slug === service.category)?.name || service.category}
          {service.rateCents ? ` · ${money(service.rateCents)}` : ""}
        </p>
      ))}
      <form className="card stack" style={{ padding: 14 }} onSubmit={save}>
        <label className="field">
          <span>Category</span>
          <select
            value={category}
            onChange={(event) => {
              const next = event.target.value;
              const saved = services.find((service) => service.category === next);
              setCategory(next);
              setValues((saved?.profile ?? {}) as Record<string, string | boolean>);
              setSpecialties(saved?.subServices ?? []);
              setRate(saved?.rateCents ? String(saved.rateCents / 100) : "");
            }}
          >
            {byName(categories.filter((item) => item.active)).map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Your rate ({def?.rateLabel || "visit"})</span>
          <input inputMode="decimal" value={rate} onChange={(event) => setRate(event.target.value)} placeholder="45" />
        </label>
        <p className="small muted">Customers see the price on your profile: by the hour, by the job, or estimate needed.</p>
        <FieldInputs fields={profileFields} values={values} onChange={(key, value) => setValues((current) => ({ ...current, [key]: value }))} />
        <SpecialtyPicker presets={def?.subServices ?? []} selected={specialties} onChange={setSpecialties} />
        {needsDob && (
          <label className="field">
            <span>Date of birth</span>
            <input type="date" value={dob} onChange={(event) => setDob(event.target.value)} required />
          </label>
        )}
        {def?.ageGate && (
          <label className="check">
            <input type="checkbox" checked={age} onChange={(event) => setAge(event.target.checked)} />
            I am 18 or older. Babysitting requires this.
          </label>
        )}
        <button className="btn btn-ghost">Save service</button>
      </form>
      <div className="row">
        <button className="btn btn-primary" type="button" onClick={connect}>
          Connect payouts
        </button>
        <Link className="btn btn-ghost" to="/earnings">
          Earnings
        </Link>
        <button className="btn btn-ghost" type="button" onClick={requestCheck}>
          Request a background check
        </button>
      </div>
      <p className="small muted">
        The check button records a request. No vendor is called until BACKGROUND_CHECK_PROVIDER is set, and the badge stays something an admin turns on.
      </p>
      {note && <p className="success">{note}</p>}
      <ErrorNote error={error} />
    </section>
  );
}

export function DeleteAccount() {
  const { logout } = useAuth();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function remove(event: FormEvent) {
    event.preventDefault();
    if (!window.confirm("Delete your account? This retires your sign-in and clears your contact details.")) return;
    try {
      await api("/api/account/delete", { body: { password } });
      await logout();
    } catch (err) {
      setError(messageOf(err));
    }
  }
  return (
    <form className="stack" onSubmit={remove}>
      <h2>Delete account</h2>
      <p className="small muted">Your name becomes “Deleted member” and your email can no longer sign in.</p>
      <label className="field">
        <span>Password</span>
        <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
      </label>
      <ErrorNote error={error} />
      <button className="btn btn-danger">Delete my account</button>
    </form>
  );
}

export function jobFieldsFor(categories: ServiceCategory[], slug: string): FieldDef[] {
  return (categories.find((item) => item.slug === slug)?.fields ?? []).filter((field) => field.job);
}
