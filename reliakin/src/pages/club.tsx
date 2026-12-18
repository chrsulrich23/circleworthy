import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import { dollarsToCents, formatDate, formatTime, isoOffset, money, statusLabel } from "../format";
import { hoursBetween } from "../../shared/time";
import type { Booking, Child, ServiceCategory } from "../types";
import { FieldInputs, detailPayload } from "../fields";
import { Avatar, ErrorNote, StatusPill, messageOf, useTitle } from "../ui";

type ClubPayload = {
  club: {
    id: string;
    name: string;
    description: string;
    categoryName: string;
    city: string | null;
    kind?: "friends" | "business" | "agents";
    businessName?: string | null;
    parentClubId?: string | null;
    joinPolicy?: "auto" | "approval";
    invitePolicy?: "members" | "owners";
  };
  viewer: "parent" | "sitter";
  isAdmin: boolean;
  members: { id: string; name: string; photoUrl: string | null; city: string | null; isAdmin: boolean; referredBy?: { id: string; name: string | null } | null }[];
  providers: { id: string; name: string; photoUrl: string | null; hourlyRateCents: number | null; note: string | null; recommendedBy?: string | null }[];
  posts: { id: string; body: string; createdAt: string; author: { id: string; name: string; photoUrl: string | null } }[];
  invites: { token: string; code?: string | null; role: string; url: string }[];
  requests?: { id: string; name: string; email: string }[];
  referrals?: { agentId: string; name: string; count: number }[];
  agentGroups?: { id: string; name: string; memberCount: number }[];
};

export function ClubHome() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const [data, setData] = useState<ClubPayload | null>(null);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  useTitle(data?.club.name);
  function load() {
    api<ClubPayload>(`/api/clubs/${id}`).then(setData).catch((err) => setError(messageOf(err)));
  }
  useEffect(load, [id]);
  if (!data || !user) return error ? <ErrorNote error={error} /> : <p className="muted">Loading the club…</p>;
  const parent = data.viewer === "parent";
  const business = data.club.kind === "business";
  const agents = data.club.kind === "agents";
  const privateClub = business || agents;

  async function post(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await api(`/api/clubs/${id}/posts`, { body: { body } });
      setBody("");
      load();
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <div className="stack-lg" data-testid={agents ? "agent-view" : business && data.isAdmin ? "owner-club" : "club-home"}>
      <header className="page-head">
        <Link className="back" to="/home">Home</Link>
        <p className="kicker">{data.club.categoryName} · {data.club.city}</p>
        <h1>{data.club.name}</h1>
        <p className="muted">{data.club.description}</p>
      </header>
      {parent && !privateClub ? (
        <div className="action-grid">
          <Link to="/book">Book someone</Link>
          <Link to={`/clubs/${id}/schedule`}>Club schedule</Link>
          <button type="button" onClick={() => document.getElementById("post-body")?.focus()}>Ask the club</button>
          <Link to={`/clubs/${id}/invite`}>Invite</Link>
        </div>
      ) : parent && privateClub ? (
        <div className="action-grid">
          <Link to="/book">Book a pro</Link>
          {data.isAdmin && <Link to={`/clubs/${id}/invite`}>Invite</Link>}
          {(data.agentGroups ?? []).map((group) => (
            <Link key={group.id} to={`/clubs/${group.id}`}>{group.name}</Link>
          ))}
        </div>
      ) : (
        <div className="notice">The parent feed stays inside the club. Your open jobs are on the board.</div>
      )}
      <div className="spread">
        <h2>{privateClub ? "Trusted pros" : "Sitters"}</h2>
        {!privateClub && <Link to={`/clubs/${id}/board`}>Job board</Link>}
      </div>
      <div className="stack">
        {data.providers.map((sitter) => (
          <Link key={sitter.id} className="card-link" to={`/sitters/${sitter.id}`}>
            <Avatar name={sitter.name} src={sitter.photoUrl} />
            <span>
              <strong>{sitter.name}</strong>
              <span className="muted small">{sitter.hourlyRateCents ? money(sitter.hourlyRateCents) + "/hr" : "Rate not set"}</span>
              {sitter.recommendedBy && <span className="small" style={{ display: "block" }}>Recommended by {sitter.recommendedBy}</span>}
              {sitter.note && <span className="small" style={{ display: "block" }}>{sitter.note}</span>}
            </span>
          </Link>
        ))}
        {data.providers.length === 0 && (
          <div className="card empty-state stack">
            <p>No one in your club yet — invite a friend</p>
            <Link className="btn btn-clay btn-block" to={`/clubs/${id}/invite`}>Invite a friend</Link>
          </div>
        )}
      </div>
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
      {parent && !privateClub && (
        <section className="card" style={{ padding: 16 }}>
          <h2>Club feed</h2>
          <p className="muted small" style={{ margin: "6px 0 12px" }}>Only parents in {data.club.name} can see this.</p>
          <form className="stack" onSubmit={post}>
            <label className="field">
              <span>Ask the club</span>
              <textarea id="post-body" value={body} onChange={(event) => setBody(event.target.value)} placeholder="A bedtime question, a backup sitter, a heads-up…" required />
            </label>
            <button className="btn btn-primary">Post</button>
          </form>
          <div className="feed" style={{ marginTop: 16 }}>
            {data.posts.map((postItem) => (
              <article key={postItem.id} className="post">
                <div className="row">
                  <Avatar name={postItem.author.name} src={postItem.author.photoUrl} size={36} />
                  <strong>{postItem.author.name}</strong>
                </div>
                <p>{postItem.body}</p>
              </article>
            ))}
            {data.posts.length === 0 && <p className="muted">Be the first to ask the club something.</p>}
          </div>
        </section>
      )}
      {!privateClub || data.isAdmin ? (
      <section className="stack">
        <h2>{agents ? "Agent partners" : business ? "Customers" : "Parents"}</h2>
        {data.members.map((member) => (
          <div key={member.id} className="spread">
            <div className="row">
              <Avatar name={member.name} src={member.photoUrl} size={36} />
              <span>{member.name}{member.isAdmin ? " · admin" : ""}</span>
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
      setNote("Your client was invited to the customer club.");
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
        {link && <p className="small"><a href={link}>{link}</a></p>}
      </form>
      <form className="card stack" style={{ padding: 16 }} onSubmit={refer}>
        <label className="field"><span>Client name</span><input value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label className="field"><span>Client email</span><input type="email" value={clientEmail} onChange={(event) => setClientEmail(event.target.value)} required /></label>
        <button className="btn btn-clay btn-block">Invite my client to the customer club</button>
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
  const [clubName, setClubName] = useState("Club");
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
  const [details, setDetails] = useState<Record<string, string | boolean>>({});
  useTitle("Job board");
  function load() {
    api<{ jobs: Booking[] }>(`/api/clubs/${id}/board`).then((data) => setJobs(data.jobs)).catch((err) => setError(messageOf(err)));
    api<{ club: { name: string; category: string } }>(`/api/clubs/${id}`)
      .then(async (data) => {
        setClubName(data.club.name);
        const catalog = await api<{ categories: ServiceCategory[] }>("/api/categories");
        setCategory(catalog.categories.find((item) => item.slug === data.club.category) ?? null);
      })
      .catch(() => undefined);
  }
  useEffect(load, [id]);
  useEffect(() => {
    setSelected(children.map((child) => child.id));
  }, [children]);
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
          childIds: selected,
          hourlyRateCents: dollarsToCents(rate),
          requirements, instructions,
          details: detailPayload((category?.fields ?? []).filter((field) => field.job), details),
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
          {category && category.slug !== "babysitting"
            ? `${category.clientNoun}s post a job. ${category.providerNoun}s in the club can quote or accept.`
            : "Parents post a price. Sitters in the club can accept."}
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
            <p className="muted">{job.category === "babysitting" ? `${job.kidsCount} ${job.kidsCount === 1 ? "child" : "children"} · ` : ""}{job.requirements}</p>
            <p><strong>{money(job.totalCents)}</strong> <span className="muted">({money(job.hourlyRateCents)}/hr)</span></p>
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
          <label className="field"><span>Date</span><input type="date" value={date} min={isoOffset(0)} onChange={(event) => setDate(event.target.value)} required /></label>
          <div className="row">
            <label className="field"><span>Start</span><input type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} required /></label>
            <label className="field"><span>End</span><input type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} required /></label>
          </div>
          <label className="field"><span>Home by</span><input type="time" value={homeBy} onChange={(event) => setHomeBy(event.target.value)} required /></label>
          {(category?.slug ?? "babysitting") === "babysitting" && (
          <div className="checks">
            {children.map((child) => (
              <label key={child.id} className="check">
                <input type="checkbox" checked={selected.includes(child.id)} onChange={() => toggle(child)} />
                {child.name}{child.age !== null ? `, ${child.age}` : ""}
              </label>
            ))}
          </div>
          )}
          <FieldInputs
            fields={(category?.fields ?? []).filter((field) => field.job)}
            values={details}
            onChange={(key, value) => setDetails((current) => ({ ...current, [key]: value }))}
          />
          <label className="field"><span>{category?.rateLabel === "hour" || !category ? "Hourly rate offered" : `Rate offered per ${category.rateLabel}`}</span><input inputMode="decimal" value={rate} onChange={(event) => setRate(event.target.value)} required /></label>
          <p className="muted">{hours} hours · {money(total)} total</p>
          <label className="field"><span>Requirements the club can see</span><textarea value={requirements} onChange={(event) => setRequirements(event.target.value)} /></label>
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
                <span className="muted small">{statusLabel(job.status)} · {money(job.totalCents)}</span>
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
        <Link className="back" to={`/clubs/${id}`}>Club</Link>
        <h1>Club schedule</h1>
      </header>
      {[...groups.entries()].map(([date, list]) => (
        <section key={date} className="stack">
          <h2>{formatDate(date)}</h2>
          {list.map((job) => (
            <Link key={job.id} className="card-link" to={`/bookings/${job.id}`}>
              <span>
                <strong>{formatTime(job.startTime)}–{formatTime(job.endTime)} · {job.provider?.name || "Open"}</strong>
                <span className="muted small">{job.parent.name} · {job.kidsCount} kids · {job.requirements}</span>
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
  const [sample, setSample] = useState("");
  const [link, setLink] = useState("");
  const [existing, setExisting] = useState<{ token: string; role: string; url: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  useTitle("Invite");
  useEffect(() => {
    api<ClubPayload>(`/api/clubs/${id}`).then((data) => setExisting(data.invites)).catch((err) => setError(messageOf(err)));
  }, [id]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const data = await api<{ url: string; sampleMessage: string }>(`/api/clubs/${id}/invites`, {
        body: { role, name, email },
      });
      setLink(data.url);
      setSample(data.sampleMessage);
      const club = await api<ClubPayload>(`/api/clubs/${id}`);
      setExisting(club.invites);
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <div className="stack-lg">
      <header className="page-head">
        <Link className="back" to={`/clubs/${id}`}>Club</Link>
        <h1>Invite</h1>
        <p className="muted">Anyone with the link can join until it expires.</p>
      </header>
      <form className="card stack" style={{ padding: 16 }} onSubmit={submit}>
        <div className="role-pick">
          <button type="button" className={role === "parent" ? "on" : ""} onClick={() => setRole("parent")}>Parent</button>
          <button type="button" className={role === "sitter" ? "on" : ""} onClick={() => setRole("sitter")}>Sitter</button>
        </div>
        <label className="field"><span>Name</span><input value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label className="field"><span>Email, optional</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        <button className="btn btn-primary">Create link</button>
      </form>
      {link && (
        <div className="notice">
          <p><a href={link}>{link}</a></p>
          <button className="btn btn-ghost" type="button" style={{ marginTop: 8 }} onClick={() => navigator.clipboard.writeText(link)}>Copy link</button>
          <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit" }}>{sample}</pre>
        </div>
      )}
      <section className="stack">
        <h2>Active links</h2>
        {existing.map((invite) => (
          <p key={invite.token} className="small"><strong>{invite.role}</strong> · <a href={invite.url}>{invite.url}</a></p>
        ))}
      </section>
      <ErrorNote error={error} />
    </div>
  );
}

export function CreateClub() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [category, setCategory] = useState("babysitting");
  const [error, setError] = useState<string | null>(null);
  useTitle("Start a club");
  useEffect(() => {
    api<{ categories: ServiceCategory[] }>("/api/categories")
      .then((data) => setCategories(data.categories.filter((item) => item.active)))
      .catch(() => undefined);
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const data = await api<{ club: { id: string } }>("/api/clubs", { body: { name, description, category } });
      navigate(`/clubs/${data.club.id}/invite`);
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <form className="stack-lg" onSubmit={submit}>
      <header className="page-head">
        <Link className="back" to="/home">Home</Link>
        <h1>Start a club</h1>
      </header>
      <label className="field"><span>Club name</span><input value={name} onChange={(event) => setName(event.target.value)} required /></label>
      <label className="field"><span>What this club is for</span><textarea value={description} onChange={(event) => setDescription(event.target.value)} /></label>
      <label className="field">
        <span>Service</span>
        <select value={category} onChange={(event) => setCategory(event.target.value)}>
          {categories.map((item) => (
            <option key={item.slug} value={item.slug}>{item.name}</option>
          ))}
        </select>
      </label>
      <p className="notice">
        Each club is one service. The same people can belong to a babysitting club and a lawn club. New services are added in the catalog, not by rewriting screens.
      </p>
      <ErrorNote error={error} />
      <button className="btn btn-primary">Create club</button>
    </form>
  );
}
