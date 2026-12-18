import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { demoAccounts, demoPassword } from "../../shared/demo";
import { api } from "../api";
import { useAuth } from "../auth";
import { dayNames, dayShort, dollarsToCents, formatTime, isoOffset, money, verificationCopy } from "../format";
import type { Child, User } from "../types";
import { DeleteAccount, ProviderDesk } from "./more";
import { Avatar, ErrorNote, Stars, VerifyPill, messageOf, useTitle } from "../ui";

type SitterCard = User & {
  inMyClubs: boolean;
  clubs: { id: string; name: string; kind?: string }[];
  trust?: { friends: string[]; vouches: number };
};

export function SearchPage() {
  useTitle("Search");
  const [params, setParams] = useSearchParams();
  const [scope, setScope] = useState(params.get("scope") === "out" ? "out" : "in");
  const [q, setQ] = useState("");
  const [maxRate, setMaxRate] = useState("");
  const [minRating, setMinRating] = useState("");
  const [cpr, setCpr] = useState(false);
  const [firstAid, setFirstAid] = useState(false);
  const [transport, setTransport] = useState(false);
  const [pets, setPets] = useState(false);
  const [minKids, setMinKids] = useState("");
  const [date, setDate] = useState("");
  const [category, setCategory] = useState("babysitting");
  const [categories, setCategories] = useState<{ slug: string; name: string }[]>([]);
  const [sitters, setSitters] = useState<SitterCard[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ categories: { slug: string; name: string; active: boolean }[] }>("/api/categories")
      .then((data) => setCategories(data.categories.filter((item) => item.active)))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const query = new URLSearchParams({ scope, category });
    if (q) query.set("q", q);
    if (maxRate) query.set("maxRateCents", String(dollarsToCents(maxRate)));
    if (minRating) query.set("minRating", minRating);
    if (cpr) query.set("cpr", "1");
    if (firstAid) query.set("firstAid", "1");
    if (transport) query.set("transport", "1");
    if (pets) query.set("pets", "1");
    if (minKids) query.set("minKids", minKids);
    if (date) query.set("date", date);
    api<{ sitters: SitterCard[] }>(`/api/search?${query}`)
      .then((data) => setSitters(data.sitters))
      .catch((err) => setError(messageOf(err)));
  }, [scope, q, maxRate, minRating, cpr, firstAid, transport, pets, minKids, date, category]);

  return (
    <div className="stack-lg">
      <header className="page-head">
        <div className="spread">
          <h1>{category === "babysitting" ? "Find a sitter" : "Find a provider"}</h1>
          <Link className="btn btn-clay" to="/book">Book</Link>
        </div>
        <p className="muted">In your clubs, or outside them.</p>
      </header>
      <label className="field">
        <span>Service</span>
        <select value={category} onChange={(event) => setCategory(event.target.value)}>
          {categories.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}
        </select>
      </label>
      <div className="seg">
        <button type="button" className={scope === "in" ? "on" : ""} onClick={() => { setScope("in"); setParams({ scope: "in" }); }}>In my clubs</button>
        <button type="button" className={scope === "out" ? "on" : ""} onClick={() => { setScope("out"); setParams({ scope: "out" }); }}>Outside my clubs</button>
      </div>
      <details className="fold">
        <summary>More filters</summary>
      <div className="filters" style={{ paddingBottom: 8 }}>
        <label className="field"><span>Name</span><input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Sarah" /></label>
        <label className="field"><span>Max hourly rate</span><input inputMode="decimal" value={maxRate} onChange={(event) => setMaxRate(event.target.value)} placeholder="20" /></label>
        <label className="field"><span>Minimum stars</span>
          <select value={minRating} onChange={(event) => setMinRating(event.target.value)}>
            <option value="">Any</option>
            <option value="3">3+</option>
            <option value="4">4+</option>
            <option value="5">5</option>
          </select>
        </label>
        <label className="field"><span>Available on</span><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <label className="field"><span>Can watch at least</span><input inputMode="numeric" value={minKids} onChange={(event) => setMinKids(event.target.value)} placeholder="2" /></label>
        <div className="checks">
          <label className="check"><input type="checkbox" checked={cpr} onChange={(event) => setCpr(event.target.checked)} />CPR</label>
          <label className="check"><input type="checkbox" checked={firstAid} onChange={(event) => setFirstAid(event.target.checked)} />First aid</label>
          <label className="check"><input type="checkbox" checked={transport} onChange={(event) => setTransport(event.target.checked)} />Has a car</label>
          <label className="check"><input type="checkbox" checked={pets} onChange={(event) => setPets(event.target.checked)} />OK with pets</label>
        </div>
      </div>
      </details>
      <p className="muted small">{sitters.length} sitters</p>
      <ErrorNote error={error} />
      <div className="stack">
        {sitters.map((sitter) => (
          <Link key={sitter.id} className="card-link" to={`/sitters/${sitter.id}`}>
            <Avatar name={sitter.name} src={sitter.photoUrl} />
            <span>
              <strong>{sitter.name}</strong>
              <Stars value={sitter.rating} count={sitter.ratingCount} />
              <span className="muted small" style={{ display: "block" }}>
                {sitter.hourlyRateCents ? money(sitter.hourlyRateCents) + "/hr" : "Rate not set"}
                {sitter.maxKids ? ` · up to ${sitter.maxKids}` : ""}
                {sitter.clubs.length ? ` · ${sitter.clubs.map((club) => club.name).join(", ")}` : ""}
                {sitter.trust?.friends?.length ? ` · Friends booked them: ${sitter.trust.friends.join(", ")}` : ""}
                {sitter.trust?.vouches ? ` · ${sitter.trust.vouches} vouches` : ""}
              </span>
            </span>
          </Link>
        ))}
        {sitters.length === 0 && <p className="muted">No sitters match those filters.</p>}
      </div>
    </div>
  );
}

type SitterPayload = {
  sitter: User & { phone?: string | null };
  availability: { id: string; day: number; startTime: string; endTime: string }[];
  reviews: { id: string; stars: number; body: string; createdAt: string; authorName: string }[];
  sharedClubs: { id: string; name: string; note?: string | null }[];
  viewerClubs: { id: string; name: string; category?: string; kind?: string; isAdmin?: boolean; added: boolean }[];
  trust?: { friendsUsed: { id: string; name: string }[]; vouches: { id: string; body: string; name: string; club: string }[] };
  services?: { category: string; name: string; rateCents: number | null }[];
};

export function SitterPage() {
  const { id = "" } = useParams();
  const { user, children, refresh } = useAuth();
  const [data, setData] = useState<SitterPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [slot, setSlot] = useState<{ day: number; start: string; end: string } | null>(null);
  const [date, setDate] = useState(isoOffset(1));
  const [clubId, setClubId] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [requirements, setRequirements] = useState("");
  const [instructions, setInstructions] = useState("");
  const [rate, setRate] = useState("");
  useTitle(data?.sitter.name || "Sitter");

  function load() {
    api<SitterPayload>(`/api/sitters/${id}`).then((payload) => {
      setData(payload);
      setRate(payload.sitter.hourlyRateCents ? String(payload.sitter.hourlyRateCents / 100) : "18");
      const shared = payload.viewerClubs.filter((club) => club.added);
      if (shared.length === 1) setClubId(shared[0].id);
    }).catch((err) => setError(messageOf(err)));
  }
  useEffect(load, [id]);
  useEffect(() => setSelected(children.map((child) => child.id)), [children]);
  const shared = data?.viewerClubs.filter((club) => club.added) ?? [];

  async function request(event: FormEvent) {
    event.preventDefault();
    if (!slot) {
      setError("Pick an open block first.");
      return;
    }
    setError(null);
    try {
      const result = await api<{ booking: { id: string } }>(`/api/sitters/${id}/request`, {
        body: {
          clubId: clubId || null,
          date,
          startTime: slot.start,
          endTime: slot.end,
          childIds: selected,
          hourlyRateCents: dollarsToCents(rate),
          requirements,
          instructions,
        },
      });
      window.location.assign(`/bookings/${result.booking.id}`);
    } catch (err) {
      setError(messageOf(err));
    }
  }

  if (!data || !user) return <ErrorNote error={error} />;
  const sitter = data.sitter;
  return (
    <div className="stack-lg" data-testid="sitter-profile">
      <Link className="back" to="/search">Search</Link>
      <div className="row">
        <Avatar name={sitter.name} src={sitter.photoUrl} size={72} />
        <div>
          <h1>{sitter.name}</h1>
          <p className="muted">{sitter.city}{sitter.age ? ` · ${sitter.age}` : ""}</p>
          <Stars value={sitter.rating} count={sitter.ratingCount} />
        </div>
      </div>
      <p style={{ fontFamily: "var(--serif)", fontSize: "1.6rem" }}>{sitter.hourlyRateCents ? `${money(sitter.hourlyRateCents)}/hr` : "Rate not set"}</p>
      <div className="checks">
        {sitter.cpr && <span className="pill pill-good">CPR</span>}
        {sitter.firstAid && <span className="pill pill-good">First aid</span>}
        {sitter.transportation && <span className="pill pill-neutral">Has a car</span>}
        {sitter.pets && <span className="pill pill-neutral">OK with pets</span>}
        {sitter.maxKids && <span className="pill pill-neutral">Up to {sitter.maxKids} kids</span>}
        <VerifyPill status={sitter.verificationStatus} />
      </div>
      <p className="small muted">The badge is set by an admin. A background-check company can be plugged in later. It is not connected now. {verificationCopy(sitter.verificationStatus)}.</p>
      {(data.services ?? []).length > 0 && (
        <div className="checks">
          {(data.services ?? []).map((service) => (
            <span key={service.category} className="pill pill-neutral">{service.name}{service.rateCents ? ` · ${money(service.rateCents)}` : ""}</span>
          ))}
        </div>
      )}
      {(data.trust?.friendsUsed.length ?? 0) > 0 && (
        <p className="notice">Friends who already paid {sitter.name}: {data.trust?.friendsUsed.map((friend) => friend.name).join(", ")}.</p>
      )}
      {(data.trust?.vouches ?? []).map((vouch) => (
        <p key={vouch.id} className="notice">{vouch.name} vouched in {vouch.club}: {vouch.body}</p>
      ))}
      {user?.role === "parent" && data.sharedClubs[0] && (
        <form className="stack" onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const text = new FormData(form).get("vouch");
          await api("/api/vouches", { body: { clubId: data.sharedClubs[0].id, providerId: sitter.id, body: String(text || "") } });
          form.reset();
          load();
        }}>
          <label className="field"><span>Vouch for {sitter.name}</span><textarea name="vouch" required placeholder="Why people in the club can trust them." /></label>
          <button className="btn btn-ghost" type="submit">Vouch</button>
        </form>
      )}
      {sitter.phone && <p><a href={`tel:${sitter.phone}`}>{sitter.phone}</a></p>}
      <p>{sitter.bio}</p>
      {data.sharedClubs.filter((club) => club.note).map((club) => (
        <p key={club.id} className="notice">Note for {club.name}: {club.note}</p>
      ))}
      <section>
        <h2>Hours</h2>
        <div className="week" style={{ marginTop: 8 }}>
          {dayShort.map((label, day) => {
            const blocks = data.availability.filter((block) => block.day === day);
            return (
              <div key={label} className="day">
                <strong>{label}</strong>
                <div>
                  {blocks.length === 0 && <span className="muted small">Off</span>}
                  {blocks.map((block) => (
                    <button
                      key={block.id}
                      type="button"
                      className={slot?.day === day && slot.start === block.startTime ? "slot on" : "slot"}
                      onClick={() => {
                        setSlot({ day, start: block.startTime, end: block.endTime });
                        const today = new Date().getDay();
                        const delta = (day - today + 7) % 7;
                        setDate(isoOffset(delta));
                      }}
                    >
                      {formatTime(block.startTime)}–{formatTime(block.endTime)}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
      {user.role === "parent" && user.id !== sitter.id && (
        <form className="card stack" style={{ padding: 16 }} onSubmit={request}>
          <h2>Request a time</h2>
          <p className="muted">{slot ? `${dayNames[slot.day]} ${formatTime(slot.start)}–${formatTime(slot.end)}` : "Tap an open block above."}</p>
          <label className="field"><span>Date</span><input type="date" value={date} min={isoOffset(0)} onChange={(event) => setDate(event.target.value)} required /></label>
          {shared.length > 1 && (
            <label className="field"><span>Club</span>
              <select value={clubId} onChange={(event) => setClubId(event.target.value)} required>
                <option value="">Choose</option>
                {shared.map((club) => <option key={club.id} value={club.id}>{club.name}</option>)}
              </select>
            </label>
          )}
          {shared.length === 0 && <p className="notice">Outside your clubs. The request still goes straight to {sitter.name.split(" ")[0]}.</p>}
          <div className="checks">
            {children.map((child) => (
              <label key={child.id} className="check">
                <input type="checkbox" checked={selected.includes(child.id)} onChange={() => setSelected((current) => current.includes(child.id) ? current.filter((item) => item !== child.id) : [...current, child.id])} />
                {child.name}
              </label>
            ))}
          </div>
          <label className="field"><span>Hourly rate</span><input value={rate} onChange={(event) => setRate(event.target.value)} required /></label>
          <label className="field"><span>Requirements</span><textarea value={requirements} onChange={(event) => setRequirements(event.target.value)} /></label>
          <label className="field"><span>Private notes</span><textarea value={instructions} onChange={(event) => setInstructions(event.target.value)} /></label>
          <button className="btn btn-clay">Send request</button>
        </form>
      )}
      {user.role === "parent" && (
        <div className="stack">
          {data.viewerClubs.filter((club) => !club.added && (club.kind !== "business" && club.kind !== "agents" || club.isAdmin)).map((club) => (
            <button key={club.id} className="btn btn-ghost" type="button" onClick={async () => {
              await api(`/api/clubs/${club.id}/providers`, { body: { providerId: sitter.id } });
              load();
              refresh();
            }}>Add to {club.name}</button>
          ))}
        </div>
      )}
      <section data-testid="sitter-reviews">
        <h2>Reviews</h2>
        <div className="stack" style={{ marginTop: 8 }}>
          {data.reviews.map((review) => (
            <article key={review.id}>
              <Stars value={review.stars} />
              <p>{review.body}</p>
              <p className="small muted">{review.authorName}</p>
            </article>
          ))}
          {data.reviews.length === 0 && <p className="muted">No reviews yet. Only a parent who booked can leave one.</p>}
        </div>
      </section>
      <ErrorNote error={error} />
    </div>
  );
}

export function ProfilePage() {
  useTitle("Profile");
  const { user, children, reviews, refresh, logout, signIn } = useAuth();
  const [form, setForm] = useState<Record<string, string>>({});
  const [flags, setFlags] = useState({ cpr: false, firstAid: false, transportation: false, pets: false });
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [kid, setKid] = useState({ name: "", age: "", allergies: "", medications: "", notes: "", bedtime: "" });
  useEffect(() => {
    if (!user) return;
    setForm({
      name: user.name,
      phone: user.phone ?? "",
      address: user.address ?? "",
      city: user.city ?? "",
      state: user.state ?? "",
      zip: user.zip ?? "",
      household: user.household ?? "",
      bio: user.bio ?? "",
      age: user.age ? String(user.age) : "",
      rate: user.hourlyRateCents ? String(user.hourlyRateCents / 100) : "",
      maxKids: user.maxKids ? String(user.maxKids) : "3",
      stripeAccountId: user.stripeAccountId ?? "",
    });
    setFlags({
      cpr: user.cpr,
      firstAid: user.firstAid,
      transportation: user.transportation,
      pets: user.pets,
    });
  }, [user]);
  if (!user) return null;
  const profile = user;

  function set(key: string, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSaved(false);
    try {
      const body: Record<string, unknown> = {
        name: form.name,
        phone: form.phone,
        address: form.address,
        city: form.city,
        state: form.state,
        zip: form.zip,
        household: form.household,
      };
      if (profile.role === "sitter") {
        Object.assign(body, {
          bio: form.bio,
          age: form.age ? Number(form.age) : null,
          hourlyRateCents: dollarsToCents(form.rate || "0"),
          maxKids: Number(form.maxKids || 1),
          stripeAccountId: form.stripeAccountId,
          ...flags,
        });
      }
      await api("/api/me", { method: "PATCH", body });
      await refresh();
      setSaved(true);
    } catch (err) {
      setError(messageOf(err));
    }
  }

  async function onPhoto(file: File) {
    const photoUrl = await resizePhoto(file);
    await api("/api/me", { method: "PATCH", body: { photoUrl } });
    await refresh();
  }

  async function addKid(event: FormEvent) {
    event.preventDefault();
    await api("/api/children", {
      body: { ...kid, age: kid.age ? Number(kid.age) : null },
    });
    setKid({ name: "", age: "", allergies: "", medications: "", notes: "", bedtime: "" });
    await refresh();
  }

  return (
    <div className="stack-lg">
      <header className="page-head">
        <div className="spread">
          <h1>Your profile</h1>
          <Link className="btn btn-ghost" to="/help">Help</Link>
        </div>
        <p className="muted">{user.email}</p>
      </header>
      <div className="row">
        <Avatar name={user.name} src={user.photoUrl} size={72} />
        <label className="btn btn-ghost">
          Change photo
          <input type="file" accept="image/*" hidden onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onPhoto(file).catch((err) => setError(messageOf(err)));
          }} />
        </label>
      </div>
      {user.role === "sitter" && <VerifyPill status={user.verificationStatus} />}
      <form className="stack" onSubmit={save}>
        <label className="field"><span>Name</span><input value={form.name ?? ""} onChange={(event) => set("name", event.target.value)} /></label>
        <label className="field"><span>Phone</span><input value={form.phone ?? ""} onChange={(event) => set("phone", event.target.value)} /></label>
        <label className="field"><span>Address</span><input value={form.address ?? ""} onChange={(event) => set("address", event.target.value)} /></label>
        <div className="row">
          <label className="field"><span>City</span><input value={form.city ?? ""} onChange={(event) => set("city", event.target.value)} /></label>
          <label className="field"><span>State</span><input value={form.state ?? ""} onChange={(event) => set("state", event.target.value)} /></label>
          <label className="field"><span>ZIP</span><input value={form.zip ?? ""} onChange={(event) => set("zip", event.target.value)} /></label>
        </div>
        {user.role === "parent" && (
          <label className="field"><span>Household</span>
            <select value={form.household ?? ""} onChange={(event) => set("household", event.target.value)}>
              <option value="">Prefer not to say</option>
              <option>Single</option>
              <option>Married</option>
              <option>Partnered</option>
            </select>
          </label>
        )}
        {user.role === "sitter" && (
          <>
            <label className="field"><span>Bio</span><textarea value={form.bio ?? ""} onChange={(event) => set("bio", event.target.value)} /></label>
            <div className="row">
              <label className="field"><span>Age</span><input value={form.age ?? ""} onChange={(event) => set("age", event.target.value)} /></label>
              <label className="field"><span>Hourly rate</span><input value={form.rate ?? ""} onChange={(event) => set("rate", event.target.value)} /></label>
              <label className="field"><span>Max kids</span><input value={form.maxKids ?? ""} onChange={(event) => set("maxKids", event.target.value)} /></label>
            </div>
            <div className="checks">
              <label className="check"><input type="checkbox" checked={flags.cpr} onChange={(event) => setFlags({ ...flags, cpr: event.target.checked })} />CPR</label>
              <label className="check"><input type="checkbox" checked={flags.firstAid} onChange={(event) => setFlags({ ...flags, firstAid: event.target.checked })} />First aid</label>
              <label className="check"><input type="checkbox" checked={flags.transportation} onChange={(event) => setFlags({ ...flags, transportation: event.target.checked })} />Has a car</label>
              <label className="check"><input type="checkbox" checked={flags.pets} onChange={(event) => setFlags({ ...flags, pets: event.target.checked })} />OK with pets</label>
            </div>
            <label className="field"><span>Stripe Connect account id</span><input value={form.stripeAccountId ?? ""} onChange={(event) => set("stripeAccountId", event.target.value)} placeholder="acct_..." /></label>
            <p className="small muted">Payouts are designed for Stripe Connect. Without an acct_ id, a test charge stays on the platform and the fee split is still saved on the booking.</p>
          </>
        )}
        {saved && <p className="success">Saved.</p>}
        <ErrorNote error={error} />
        <button className="btn btn-primary btn-block">Save profile</button>
      </form>
      {user.role === "sitter" && (
        <details className="fold">
          <summary>Payouts and services</summary>
          <ProviderDesk />
        </details>
      )}
      <DeleteAccount />
      {user.role === "parent" && (
        <section className="stack">
          <h2>Kids</h2>
          {children.map((child) => <KidEditor key={child.id} child={child} onChange={refresh} />)}
          <form className="card stack" style={{ padding: 14 }} onSubmit={addKid}>
            <strong>Add a child</strong>
            <label className="field"><span>Name</span><input value={kid.name} onChange={(event) => setKid({ ...kid, name: event.target.value })} required /></label>
            <label className="field"><span>Age</span><input value={kid.age} onChange={(event) => setKid({ ...kid, age: event.target.value })} /></label>
            <label className="field"><span>Allergies</span><input value={kid.allergies} onChange={(event) => setKid({ ...kid, allergies: event.target.value })} /></label>
            <label className="field"><span>Medications</span><input value={kid.medications} onChange={(event) => setKid({ ...kid, medications: event.target.value })} /></label>
            <label className="field"><span>Notes</span><input value={kid.notes} onChange={(event) => setKid({ ...kid, notes: event.target.value })} /></label>
            <label className="field"><span>Bedtime</span><input type="time" value={kid.bedtime} onChange={(event) => setKid({ ...kid, bedtime: event.target.value })} /></label>
            <button className="btn btn-ghost">Add</button>
          </form>
        </section>
      )}
      {reviews.length > 0 && (
        <section className="stack">
          <h2>Reviews about you</h2>
          {reviews.map((review) => (
            <article key={review.id}>
              <Stars value={review.stars} />
              <p>{review.body}</p>
              <p className="small muted">{review.authorName}</p>
            </article>
          ))}
        </section>
      )}
      <details className="fold">
        <summary>Try another demo seat</summary>
      <section className="switcher">
        {demoAccounts.filter((account) => account.email !== user.email).map((account) => (
          <button key={account.id} className="btn btn-ghost" type="button" onClick={() => signIn(account.email, demoPassword).then(() => window.location.assign(account.role === "admin" ? "/admin" : "/home"))}>
            {account.name} · {account.role}
          </button>
        ))}
      </section>
      </details>
      {user.role === "admin" && <Link className="btn btn-primary btn-block" to="/admin">Open admin</Link>}
      <button className="btn btn-danger" type="button" onClick={() => logout().then(() => window.location.assign("/"))}>Sign out</button>
    </div>
  );
}

function KidEditor({ child, onChange }: { child: Child; onChange: () => Promise<void> }) {
  const [draft, setDraft] = useState(child);
  useEffect(() => setDraft(child), [child]);
  return (
    <form className="card stack" style={{ padding: 14 }} onSubmit={async (event) => {
      event.preventDefault();
      await api(`/api/children/${child.id}`, { method: "PATCH", body: { ...draft, age: draft.age === null ? null : Number(draft.age) } });
      await onChange();
    }}>
      <div className="spread"><strong>{child.name}</strong>
        <button className="btn btn-danger" type="button" onClick={async () => {
          await api(`/api/children/${child.id}`, { method: "DELETE" });
          await onChange();
        }}>Remove</button>
      </div>
      <label className="field"><span>Name</span><input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
      <label className="field"><span>Age</span><input value={draft.age ?? ""} onChange={(event) => setDraft({ ...draft, age: event.target.value ? Number(event.target.value) : null })} /></label>
      <label className="field"><span>Allergies</span><input value={draft.allergies} onChange={(event) => setDraft({ ...draft, allergies: event.target.value })} /></label>
      <label className="field"><span>Medications</span><input value={draft.medications} onChange={(event) => setDraft({ ...draft, medications: event.target.value })} /></label>
      <label className="field"><span>Notes</span><input value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} /></label>
      <label className="field"><span>Bedtime</span><input type="time" value={draft.bedtime} onChange={(event) => setDraft({ ...draft, bedtime: event.target.value })} /></label>
      <button className="btn btn-ghost">Save child</button>
    </form>
  );
}

function resizePhoto(file: File) {
  return new Promise<string>((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      const scale = Math.min(1, 480 / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Could not read that photo."));
        return;
      }
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    image.onerror = () => reject(new Error("Could not read that photo."));
    image.src = url;
  });
}

export function HoursPage() {
  useTitle("Hours");
  const { user } = useAuth();
  const [blocks, setBlocks] = useState<{ id: string; day: number; startTime: string; endTime: string }[]>([]);
  const [day, setDay] = useState(5);
  const [startTime, setStartTime] = useState("16:00");
  const [endTime, setEndTime] = useState("21:00");
  const [error, setError] = useState<string | null>(null);
  function load() {
    api<{ blocks: { id: string; day: number; startTime: string; endTime: string }[] }>("/api/availability")
      .then((data) => setBlocks(data.blocks))
      .catch((err) => setError(messageOf(err)));
  }
  useEffect(load, []);
  if (user && user.role !== "sitter") return <p>Hours are for sitter profiles. <Link to="/home">Home</Link></p>;

  return (
    <div className="stack-lg">
      <header className="page-head">
        <h1>Your hours</h1>
        <p className="muted">Parents request a block. You can still accept open jobs outside these hours.</p>
      </header>
      <form className="card stack" style={{ padding: 14 }} onSubmit={async (event) => {
        event.preventDefault();
        try {
          await api("/api/availability", { body: { day, startTime, endTime } });
          load();
        } catch (err) {
          setError(messageOf(err));
        }
      }}>
        <label className="field"><span>Day</span>
          <select value={day} onChange={(event) => setDay(Number(event.target.value))}>
            {dayNames.map((name, index) => <option key={name} value={index}>{name}</option>)}
          </select>
        </label>
        <div className="row">
          <label className="field"><span>Start</span><input type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} /></label>
          <label className="field"><span>End</span><input type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} /></label>
        </div>
        <button className="btn btn-primary">Add block</button>
      </form>
      <div className="stack">
        {blocks.map((block) => (
          <div key={block.id} className="spread">
            <span>{dayNames[block.day]} · {formatTime(block.startTime)}–{formatTime(block.endTime)}</span>
            <button className="btn btn-ghost" type="button" onClick={async () => {
              await api(`/api/availability/${block.id}`, { method: "DELETE" });
              load();
            }}>Remove</button>
          </div>
        ))}
      </div>
      <Link to="/bookings">See open offerings</Link>
      <ErrorNote error={error} />
    </div>
  );
}
