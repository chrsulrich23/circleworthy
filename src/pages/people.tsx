import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { demoAccounts, demoPassword } from "../../shared/demo";
import { api, ApiError } from "../api";
import { useAuth } from "../auth";
import { childLabel, dayNames, dayShort, dollarsToCents, formatTime, isoOffset, memberSinceLabel } from "../format";
import { anchorCents, ballparkNote, type PricingMode } from "../../shared/price";
import { PriceGapFlag, PriceTag } from "../price";
import { isCareCategory } from "../../shared/care";
import { byName, categoryBySlug, profileFields } from "../../shared/catalog";
import type { Child, ClubSummary, StillVouch, User } from "../types";
import { ResetDemoButton, StillVouchCard } from "../pro-demo";
import { DeleteAccount, ProviderDesk } from "./more";
import { ServiceAreaForm } from "./area";
import { ratingTier } from "../../shared/score";
import { CheckInButton } from "../checkin";
import { reachLine, ShareToCircles } from "../share";
import { SpecialtyPicker, SpecialtyTags } from "../specialties";
import { PhotoGrid } from "../gallery";
import { CircleCrop } from "../crop";
import { resizePhoto } from "../photo";
import { QuoteRequest } from "../quote";
import { SocialLinks, TrustLine } from "../trust";
import { CredentialEditor } from "../credentials";
import { AccessDenied, Avatar, ErrorNote, ScoreLine, Stars, TopProBadge, VerifyPill, WebsiteLink, messageOf, useTitle } from "../ui";
import { RoleBadge } from "../role-badge";
import { ProVouchBadges, VouchForm, VouchTagLine } from "../vouch-form";
import { priceSentimentLabel, type VouchTag, type VouchTagRollup } from "../../shared/vouch";
import { CircleCluster, type ClusterOverlap } from "../cluster";
import { PermitLookup } from "../permit-lookup";
import { formatPublicMemberName, splitPersonName } from "../../shared/member-name";
import { PersonNameFields, PhoneField } from "../fields";

type SitterCard = User & {
  inMyClubs: boolean;
  clubs: { id: string; name: string; kind?: string; category?: string; sharedFrom?: string | null }[];
  otherCircleCount?: number;
  vouchedBy?: string | null;
  priceGap?: boolean;
  lastActiveAt?: string | null;
  stillVouch?: StillVouch | null;
  trust?: { friends: string[]; vouches: number };
  coverage?: "in" | "out" | "unknown";
  specialties?: string[];
  categories?: string[];
};

export function SearchPage() {
  useTitle("Search");
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [refresh, setRefresh] = useState(0);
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
  const [category, setCategory] = useState("all");
  const [specialty, setSpecialty] = useState("");
  const [rateLabel, setRateLabel] = useState("hour");
  const [categories, setCategories] = useState<{ slug: string; name: string; subServices?: string[] }[]>([]);
  const [sitters, setSitters] = useState<SitterCard[]>([]);
  const [circles, setCircles] = useState<ClubSummary[]>([]);
  const [clubId, setClubId] = useState(params.get("club") || "");
  const [sort, setSort] = useState(params.get("sort") === "recent" ? "recent" : "name");
  const [circleArea, setCircleArea] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ categories: { slug: string; name: string; active: boolean; subServices?: string[] }[] }>("/api/categories")
      .then((data) => setCategories(data.categories.filter((item) => item.active)))
      .catch(() => undefined);
    api<{ clubs: ClubSummary[] }>("/api/clubs")
      .then((data) => setCircles(data.clubs))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const query = new URLSearchParams({ scope, category });
    if (q) query.set("q", q);
    if (specialty) query.set("specialty", specialty);
    if (maxRate) query.set("maxRateCents", String(dollarsToCents(maxRate)));
    if (minRating) query.set("minRating", minRating);
    if (cpr) query.set("cpr", "1");
    if (firstAid) query.set("firstAid", "1");
    if (transport) query.set("transport", "1");
    if (pets) query.set("pets", "1");
    if (minKids) query.set("minKids", minKids);
    if (date) query.set("date", date);
    if (clubId) query.set("clubId", clubId);
    if (sort === "recent") query.set("sort", "recent");
    api<{ sitters: SitterCard[]; rateLabel?: string; area?: string | null }>(`/api/search?${query}`)
      .then((data) => {
        setSitters(data.sitters);
        setRateLabel(data.rateLabel || "hour");
        setCircleArea(data.area ?? null);
      })
      .catch((err) => setError(messageOf(err)));
  }, [scope, q, specialty, maxRate, minRating, cpr, firstAid, transport, pets, minKids, date, category, clubId, sort, refresh]);

  return (
    <div className="stack-lg">
      <header className="page-head">
        <div className="spread">
          <h1>Find a pro</h1>
        </div>
        <p className="muted">People your circles already trust, or someone just outside them.</p>
        {circleArea && <p className="small muted" data-testid="search-circle-area">Showing pros for {circleArea}.</p>}
      </header>
      {circles.length > 0 && (
        <label className="field" data-testid="search-circle-switcher">
          <span>Circle</span>
          <select
            value={clubId}
            onChange={(event) => {
              const next = event.target.value;
              setClubId(next);
              setParams((current) => {
                const copy = new URLSearchParams(current);
                if (next) copy.set("club", next);
                else copy.delete("club");
                return copy;
              });
            }}
          >
            <option value="">All my circles</option>
            {circles.map((club) => (
              <option key={club.id} value={club.id}>
                {club.name}{club.area || club.city ? ` · ${club.area || club.city}` : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="card search-bar-card">
        <div className="search-bar-grid">
          <label className="field">
            <span>Name, company, or specialty</span>
            <input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Mold, radon, boarding" />
          </label>
          <label className="field">
            <span>Service</span>
            <select value={category} onChange={(event) => { setCategory(event.target.value); setSpecialty(""); }}>
              <option value="all">Any service</option>
              {byName(categories).map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}
            </select>
          </label>
        </div>
      </div>
      {category !== "all" && (categories.find((item) => item.slug === category)?.subServices ?? []).length > 0 && (
        <div className="chips scroll" data-testid="specialty-filters">
          {(categories.find((item) => item.slug === category)?.subServices ?? []).map((name) => (
            <button key={name} type="button" className={specialty === name ? "chip on" : "chip"} onClick={() => setSpecialty(specialty === name ? "" : name)}>{name}</button>
          ))}
        </div>
      )}
      <div className="seg">
        <button type="button" className={scope === "in" ? "on" : ""} onClick={() => { setScope("in"); setParams({ scope: "in" }); }}>In my circles</button>
        <button type="button" className={scope === "out" ? "on" : ""} onClick={() => { setScope("out"); setParams({ scope: "out" }); }}>Outside my circles</button>
      </div>
      <details className="fold">
        <summary>More filters</summary>
      <div className="filters" style={{ paddingBottom: 8 }}>
        <label className="field"><span>Max price</span><input inputMode="decimal" value={maxRate} onChange={(event) => setMaxRate(event.target.value)} placeholder="95" /></label>
        <p className="small muted">Hourly or per job. Estimate-needed pros stay listed until you set a max.</p>
        <label className="field"><span>Minimum stars</span>
          <select value={minRating} onChange={(event) => setMinRating(event.target.value)}>
            <option value="">Any</option>
            <option value="3">3+</option>
            <option value="4">4+</option>
            <option value="5">5</option>
          </select>
        </label>
        <label className="field"><span>Available on</span><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
        {category === "babysitting" && (
          <>
            <label className="field"><span>Can watch at least</span><input inputMode="numeric" value={minKids} onChange={(event) => setMinKids(event.target.value)} placeholder="2" /></label>
            <div className="checks">
              <label className="check"><input type="checkbox" checked={cpr} onChange={(event) => setCpr(event.target.checked)} />CPR</label>
              <label className="check"><input type="checkbox" checked={firstAid} onChange={(event) => setFirstAid(event.target.checked)} />First aid</label>
              <label className="check"><input type="checkbox" checked={transport} onChange={(event) => setTransport(event.target.checked)} />Has a car</label>
              <label className="check"><input type="checkbox" checked={pets} onChange={(event) => setPets(event.target.checked)} />Good with pets</label>
            </div>
          </>
        )}
      </div>
      </details>
      <div className="chips" data-testid="search-sort">
        <button type="button" className={sort === "name" ? "chip on" : "chip"} onClick={() => setSort("name")}>Name</button>
        <button type="button" className={sort === "recent" ? "chip on" : "chip"} onClick={() => setSort("recent")} data-testid="sort-recent">Recently active <span className="preview-label">Preview</span></button>
      </div>
      <p className="muted small">{sitters.length} {sitters.length === 1 ? "person" : "people"}</p>
      {user?.role === "parent" && !isCareCategory(category) && sitters.some((sitter) => sitter.inMyClubs && !sitter.careOnly) && (
        <QuoteRequest
          pros={sitters.filter((sitter) => sitter.inMyClubs && !sitter.careOnly).map((sitter) => ({ id: sitter.id, name: sitter.name, categories: sitter.categories ?? [] }))}
          defaultCategory={category === "all" ? "" : category}
        />
      )}
      <ErrorNote error={error} />
      <div className="stack">
        {sitters.map((sitter) => {
          const tone = ratingTier(sitter);
          return (
          <article key={sitter.id} className="card stack" style={{ padding: 12, borderLeftWidth: 4, borderLeftColor: tone.color }} data-testid="sitter-card">
            <Link className="person-line" to={`/sitters/${sitter.id}`}>
            <Avatar name={sitter.name} src={sitter.photoUrl} ring={tone.color} />
            <span>
              <strong>{sitter.name}</strong>
              <RoleBadge role="sitter" />
              {sitter.topPro && <TopProBadge />}
              {sitter.companyName && <span className="company-name small" style={{ display: "block" }}>{sitter.companyName}</span>}
              <ScoreLine score={sitter} />
              <span className="muted small" style={{ display: "block" }}>
                <PriceTag person={sitter} unit={rateLabel} />
                {sitter.maxKids ? ` · up to ${sitter.maxKids}` : ""}
              </span>
              {sitter.priceGap && <PriceGapFlag />}
              <SpecialtyTags items={sitter.specialties ?? []} />
              <TrustLine licensed={sitter.licensed} insured={sitter.insured} licenseVerified={sitter.licenseVerified} insuredThrough={sitter.insuredThrough} priceRangeLabel={ballparkNote(sitter.priceRangeLabel)} freeEstimates={sitter.freeEstimates} typicalReply={sitter.typicalReply} />
              {sitter.vouchedBy && <span className="small" style={{ display: "block" }}>Vouched by {sitter.vouchedBy}</span>}
              {sitter.clubs.find((club) => club.sharedFrom) && (
                <span className="small" style={{ display: "block" }}>Shared from {sitter.clubs.find((club) => club.sharedFrom)?.sharedFrom}</span>
              )}
              {reachLine(sitter.clubs, sitter.otherCircleCount) && (
                <span className="small" style={{ display: "block" }}>{reachLine(sitter.clubs, sitter.otherCircleCount)}</span>
              )}
              {sitter.trust?.friends?.length ? <span className="small" style={{ display: "block" }}>Friends booked them: {sitter.trust.friends.join(", ")}</span> : null}
              {sitter.areaLine && <span className="small" style={{ display: "block" }}>{sitter.areaLine}</span>}
              {sitter.teenPro && <span className="pill pill-neutral">Parent-approved teen pro</span>}
              {scope === "out" && (sitter.circleCount ?? 0) >= 1 && (
                <span className="pill pill-trust">Trusted by {sitter.circleCount} {sitter.circleCount === 1 ? "circle" : "circles"}</span>
              )}
              {sitter.coverage === "in" && <span className="pill pill-neutral">{clubId ? "Serves this circle's area" : "Serves your area"}</span>}
              {sitter.coverage === "out" && <span className="small muted" style={{ display: "block" }}>{clubId ? "Outside this circle's Area / City" : "Outside their listed area"}</span>}
            </span>
            </Link>
            <SocialLinks facebookUrl={sitter.facebookUrl} instagramUrl={sitter.instagramUrl} />
            {user?.role === "parent" && (
              <StillVouchCard
                providerId={sitter.id}
                providerName={sitter.name}
                state={sitter.stillVouch}
                onDone={() => setRefresh((count) => count + 1)}
              />
            )}
            {user?.role === "parent" && sitter.clubs.length > 0 && (
              <CheckInButton
                providerId={sitter.id}
                providerName={sitter.name}
                clubs={sitter.clubs.map((club) => ({ id: club.id, name: club.name }))}
                onDone={() => setRefresh((count) => count + 1)}
              />
            )}
          </article>
          );
        })}
        {sitters.length === 0 && <p className="muted">No sitters match those filters.</p>}
      </div>
    </div>
  );
}

type SitterPayload = {
  sitter: User & { phone?: string | null; coverage?: "in" | "out" | "unknown"; vouchTags?: VouchTagRollup[] };
  availability: { id: string; day: number; startTime: string; endTime: string }[];
  reviews: { id: string; stars: number; body: string; createdAt: string; authorName: string; photoUrl?: string | null }[];
  gallery?: { id: string; photoUrl: string; caption?: string | null; kind?: string }[];
  checkIns?: { id: string; stars: number; hireAgain: boolean; body: string | null; createdAt: string; authorName: string }[];
  checkInClubs?: { id: string; name: string }[];
  sharedClubs: { id: string; name: string; note?: string | null; sharedFrom?: string | null }[];
  otherCircleCount?: number;
  viewerClubs: { id: string; name: string; category?: string; kind?: string; isAdmin?: boolean; added: boolean }[];
  trust?: { friendsUsed: { id: string; name: string }[]; vouches: { id: string; body: string; name: string; club: string; priceSentiment?: string | null; tags?: VouchTag[] }[]; vouchTags?: VouchTagRollup[] };
  vouchTags?: VouchTagRollup[];
  priceGap?: boolean;
  stillVouch?: StillVouch | null;
  services?: { category: string; name: string; rateCents: number | null; rateLabel?: string; subServices?: string[]; profile?: Record<string, string | number | boolean> }[];
};

export function SitterPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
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
  const [requestCategory, setRequestCategory] = useState("babysitting");
  const [specialties, setSpecialties] = useState<string[]>([]);
  const [denied, setDenied] = useState(false);
  useTitle(data?.sitter.name || "Sitter");

  const blockedPro = user?.role === "sitter" && id !== user.id;
  function load() {
    if (blockedPro) return;
    api<SitterPayload>(`/api/sitters/${id}`).then((payload) => {
      setData(payload);
      const mode = payload.sitter.pricingMode ?? "hourly";
      setRate(mode === "estimate" ? "" : payload.sitter.hourlyRateCents ? String(payload.sitter.hourlyRateCents / 100) : "");
      setRequestCategory(payload.services?.[0]?.category || "babysitting");
      const shared = payload.viewerClubs.filter((club) => club.added);
      if (shared.length === 1) setClubId(shared[0].id);
    }).catch((err) => {
      if (err instanceof ApiError && err.status === 403) setDenied(true);
      else setError(messageOf(err));
    });
  }
  useEffect(load, [id, blockedPro]);
  useEffect(() => setSelected(children.map((child) => child.id)), [children]);
  if (blockedPro || denied) {
    return (
      <AccessDenied
        title="This profile is for members"
        body="Pros can open their own profile. Other pros stay in the circles that invited them."
        to="/profile"
        action="Your profile"
        testId="pro-profile-blocked"
      />
    );
  }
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
          category: requestCategory,
          date,
          startTime: slot.start,
          endTime: slot.end,
          childIds: requestCategory === "babysitting" ? selected : [],
          hourlyRateCents: (data?.sitter.pricingMode ?? "hourly") === "estimate" ? 100 : (data?.sitter.pricingMode === "per_job" ? anchorCents(data.sitter) ?? 100 : dollarsToCents(rate)),
          requirements,
          instructions,
          specialties,
        },
      });
      window.location.assign(`/bookings/${result.booking.id}`);
    } catch (err) {
      setError(messageOf(err));
    }
  }

  if (!data || !user) {
    return (
      <div className="stack" style={{ padding: 16 }}>
        {error ? <ErrorNote error={error} /> : <p className="muted">Loading…</p>}
        <Link to="/search">Search</Link>
      </div>
    );
  }
  const sitter = data.sitter;
  return (
    <div className="stack-lg" data-testid="sitter-profile">
      <button
        type="button"
        className="back back-btn"
        onClick={() => {
          if (window.history.length > 1) navigate(-1);
          else navigate("/search");
        }}
      >
        Back
      </button>
      <div className="row" style={{ alignItems: "flex-start", borderLeft: `4px solid ${ratingTier(sitter).color}`, paddingLeft: 12 }}>
        <Avatar name={sitter.name} src={sitter.photoUrl} size={72} ring={ratingTier(sitter).color} />
        <div style={{ minWidth: 0 }}>
          <h1>{sitter.name}</h1>
          {sitter.topPro && <TopProBadge />}
          <ProVouchBadges tags={sitter.vouchTags ?? data.vouchTags ?? data.trust?.vouchTags} />
          {!sitter.careOnly && sitter.companyName && <p className="company-name" data-testid="company-name">{sitter.companyName}</p>}
          <p className="muted">{sitter.city}{sitter.age ? ` · ${sitter.age}` : ""}</p>
          {memberSinceLabel(sitter.createdAt) && (
            <p className="small muted" data-testid="member-since">{memberSinceLabel(sitter.createdAt)}</p>
          )}
          {!sitter.careOnly && <WebsiteLink website={sitter.website} />}
          {sitter.teenPro && <span className="pill pill-neutral">Parent-approved teen pro</span>}
          <ScoreLine score={sitter} />
        </div>
      </div>
      {user.role === "parent" && (
        <StillVouchCard
          providerId={sitter.id}
          providerName={sitter.name}
          state={data.stillVouch}
          onDone={load}
        />
      )}
      {user.role === "parent" && (data.checkInClubs?.length ?? 0) > 0 && (
        <CheckInButton
          providerId={sitter.id}
          providerName={sitter.name}
          clubs={data.checkInClubs ?? []}
          onDone={load}
        />
      )}
      <PriceTag person={sitter} unit={data.services?.length === 1 ? data.services[0].rateLabel : "hour"} hero />
      {sitter.pricingMode === "estimate" && !sitter.careOnly && (
        <p className="notice" data-testid="estimate-nudge">
          Request a quote, with a photo if you have one, and they will send a number.
        </p>
      )}
      <TrustLine
        licensed={sitter.careOnly ? false : sitter.licensed}
        insured={sitter.careOnly ? false : sitter.insured}
        licenseVerified={sitter.careOnly ? false : sitter.licenseVerified}
        insuredThrough={sitter.careOnly ? null : sitter.insuredThrough}
        freeEstimates={sitter.careOnly ? false : sitter.freeEstimates}
        priceRangeLabel={sitter.careOnly ? null : ballparkNote(sitter.priceRangeLabel)}
        typicalReply={sitter.typicalReply}
      />
      <SocialLinks facebookUrl={sitter.facebookUrl} instagramUrl={sitter.instagramUrl} />
      {!sitter.careOnly && <PhotoGrid title="Work" photos={data.gallery ?? []} />}
      {user.role === "parent" && !sitter.careOnly && shared.length > 0 && (
        <QuoteRequest
          pros={[{ id: sitter.id, name: sitter.name, categories: (data.services ?? []).map((service) => service.category) }]}
          clubId={shared.length === 1 ? shared[0].id : undefined}
          presetIds={[sitter.id]}
          defaultCategory={data.services?.[0]?.category}
        />
      )}
      {sitter.areaLine && <p>{sitter.areaLine}</p>}
      {sitter.areaNote && <p className="small muted">{sitter.areaNote}</p>}
      {sitter.coverage === "in" && <span className="pill pill-neutral">Serves your area</span>}
      {sitter.coverage === "out" && <p className="small muted">Outside their listed area</p>}
      <div className="checks">
        {sitter.careOnly && sitter.cpr && <span className="pill pill-neutral">CPR</span>}
        {sitter.careOnly && sitter.firstAid && <span className="pill pill-neutral">First aid</span>}
        {sitter.careOnly && sitter.transportation && <span className="pill pill-neutral">Has a car</span>}
        {sitter.careOnly && sitter.pets && <span className="pill pill-neutral">Good with pets</span>}
        {sitter.careOnly && sitter.maxKids && <span className="pill pill-neutral">Up to {sitter.maxKids} kids</span>}
        <VerifyPill status={sitter.verificationStatus} />
      </div>
      {data.priceGap && <PriceGapFlag detail />}
      {sitter.verificationStatus === "verified" && <p className="small muted">Verified by a circle admin.</p>}
      {(data.services ?? []).length > 0 && (
        <div className="checks">
          {(data.services ?? []).map((service) => (
            <span key={service.category} className="pill pill-neutral">{service.name}</span>
          ))}
          {(data.services ?? []).flatMap((service) => service.subServices ?? []).map((item) => (
            <span key={item} className="pill pill-neutral">{item}</span>
          ))}
          {(data.services ?? []).flatMap((service) => profileFields(service.category)
            .filter((field) => !["cpr", "firstAid", "transportation", "pets", "maxKids"].includes(field.key))
            .flatMap((field) => {
              const value = service.profile?.[field.key];
              if (field.type === "boolean") return value ? [field.label] : [];
              if (value === undefined || value === "" || value === null) return [];
              return [`${field.label}: ${value}`];
            })).map((label) => (
            <span key={label} className="pill pill-neutral">{label}</span>
          ))}
        </div>
      )}
      {reachLine(shared, data.otherCircleCount) && <p className="notice">{reachLine(shared, data.otherCircleCount)}.</p>}
      {(data.trust?.friendsUsed.length ?? 0) > 0 && (
        <p className="notice">Friends who already paid {sitter.name}: {data.trust?.friendsUsed.map((friend) => friend.name).join(", ")}.</p>
      )}
      {(data.trust?.vouches ?? []).map((vouch) => (
        <p key={vouch.id} className="notice">Vouched by {vouch.name} · {vouch.club} — {vouch.body}{vouch.priceSentiment ? ` · ${priceSentimentLabel(vouch.priceSentiment)}` : ""}{vouch.tags?.length ? <> · <VouchTagLine tags={vouch.tags} /></> : null}</p>
      ))}
      {user?.role === "parent" && data.sharedClubs[0] && (
        <VouchForm clubId={data.sharedClubs[0].id} providerId={sitter.id} providerName={sitter.name} onDone={load} />
      )}
      {sitter.phone && <p><a href={`tel:${sitter.phone}`}>{sitter.phone}</a></p>}
      <p>{sitter.bio}</p>
      {data.sharedClubs.filter((club) => club.sharedFrom).map((club) => (
        <p key={`${club.id}-from`} className="small">In {club.name} · Shared from {club.sharedFrom}</p>
      ))}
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
            <label className="field"><span>Circle</span>
              <select value={clubId} onChange={(event) => setClubId(event.target.value)} required>
                <option value="">Choose</option>
                {shared.map((club) => <option key={club.id} value={club.id}>{club.name}</option>)}
              </select>
            </label>
          )}
          {shared.length === 0 && <p className="notice">Outside your circles. The request still goes straight to {sitter.name.split(" ")[0]}.</p>}
          {isCareCategory(requestCategory) && requestCategory === "babysitting" && children.length > 0 && (
            <fieldset className="kid-pick" data-testid="which-kids">
              <legend>Which kids?</legend>
              <div className="checks">
                {children.map((child) => (
                  <label key={child.id} className="check">
                    <input type="checkbox" checked={selected.includes(child.id)} onChange={() => setSelected((current) => current.includes(child.id) ? current.filter((item) => item !== child.id) : [...current, child.id])} />
                    <span>{childLabel(child)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {(data.services ?? []).length > 1 && (
            <label className="field"><span>Service</span>
              <select value={requestCategory} onChange={(event) => { setRequestCategory(event.target.value); setSpecialties([]); }}>
                {(data.services ?? []).map((service) => <option key={service.category} value={service.category}>{service.name}</option>)}
              </select>
            </label>
          )}
          <SpecialtyPicker
            label="What's needed"
            presets={categoryBySlug(requestCategory)?.subServices ?? []}
            selected={specialties}
            onChange={setSpecialties}
          />
          {sitter.pricingMode === "estimate" ? (
            <p className="small muted">No hourly total on this request. Ask for a quote above if you want a price first.</p>
          ) : sitter.pricingMode === "per_job" ? (
            <p><PriceTag person={sitter} unit="job" /> <span className="small muted">The time window does not change this price.</span></p>
          ) : (
            <label className="field"><span>{(data.services ?? []).find((service) => service.category === requestCategory)?.rateLabel === "day" ? "Rate per day" : "Hourly rate"}</span><input value={rate} onChange={(event) => setRate(event.target.value)} required /></label>
          )}
          <label className="field"><span>Requirements</span><textarea value={requirements} onChange={(event) => setRequirements(event.target.value)} /></label>
          <label className="field"><span>Private notes</span><textarea value={instructions} onChange={(event) => setInstructions(event.target.value)} /></label>
          <button className="btn btn-clay">Send request</button>
        </form>
      )}
      {user.id !== sitter.id && (
        <ShareToCircles
          providerId={sitter.id}
          fromClubId={shared[0]?.id ?? null}
          targets={data.viewerClubs.filter((club) => !club.added && (club.kind !== "business" && club.kind !== "agents" || club.isAdmin))}
          onDone={() => { load(); refresh(); }}
        />
      )}
      <section data-testid="sitter-checkins">
        <h2>Recent check-ins</h2>
        <div className="stack" style={{ marginTop: 8 }}>
          {(data.checkIns ?? []).map((checkIn) => (
            <article key={checkIn.id} data-testid="check-in-row">
              <Stars value={checkIn.stars} />
              {checkIn.body && <p>{checkIn.body}</p>}
              <p className="small muted">{checkIn.authorName} · {checkIn.hireAgain ? "would hire again" : "would not hire again"}</p>
            </article>
          ))}
          {(data.checkIns ?? []).length === 0 && <p className="muted">No check-ins yet. Anyone in a circle with them can leave one, even without a booking.</p>}
        </div>
      </section>
      <section data-testid="sitter-reviews">
        <h2>Reviews</h2>
        <div className="stack" style={{ marginTop: 8 }}>
          {data.reviews.map((review) => (
            <article key={review.id}>
              <Stars value={review.stars} />
              <p>{review.body}</p>
              {review.photoUrl && <PhotoGrid photos={[{ id: review.id, photoUrl: review.photoUrl, caption: "Finished job", kind: "after" }]} />}
              <p className="small muted">{review.authorName}</p>
            </article>
          ))}
          {data.reviews.length === 0 && <p className="muted">No reviews yet. Only a client who booked can leave one.</p>}
        </div>
      </section>
      <ErrorNote error={error} />
    </div>
  );
}

export function ProfilePage() {
  useTitle("Profile");
  const { user, children, reviews, refresh, logout, signIn, config } = useAuth();
  const [form, setForm] = useState<Record<string, string>>({});
  const [pricingMode, setPricingMode] = useState<PricingMode>("hourly");
  const [flags, setFlags] = useState({ cpr: false, firstAid: false, transportation: false, pets: false, insured: false, freeEstimates: false });
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [kid, setKid] = useState({ name: "", age: "", gender: "", allergies: "", medications: "", notes: "", bedtime: "" });
  const [kidsChoice, setKidsChoice] = useState<boolean | null>(null);
  const [shortNameSaved, setShortNameSaved] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [circles, setCircles] = useState<{ clubs: ClubSummary[]; overlaps: ClusterOverlap[] } | null>(null);
  useEffect(() => {
    api<{ clubs: ClubSummary[]; overlaps: ClusterOverlap[] }>("/api/clubs")
      .then(setCircles)
      .catch(() => setCircles(null));
  }, []);
  useEffect(() => {
    if (!user) return;
    const split = splitPersonName(user.name);
    setForm({
      firstName: user.firstName || split.firstName,
      lastName: user.lastName || split.lastName,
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
      priceMin: user.priceMinCents ? String(user.priceMinCents / 100) : "",
      priceMax: user.priceMaxCents ? String(user.priceMaxCents / 100) : "",
      estimateNote: user.estimateNote ?? "",
      maxKids: user.maxKids ? String(user.maxKids) : "3",
      stripeAccountId: user.stripeAccountId ?? "",
      facebook: user.facebookUrl ?? "",
      instagram: user.instagramUrl ?? "",
      licenseNumber: user.licenseNumber ?? "",
      licenseState: user.licenseState ?? "",
      carrier: user.insuranceCarrier ?? "",
      priceRange: user.priceRangeLabel ?? "",
      replyLabel: user.typicalReplyLabel ?? "",
      companyName: user.companyName ?? "",
      website: user.website ?? "",
    });
    setPricingMode(user.pricingMode ?? "hourly");
    setFlags({
      cpr: user.cpr,
      firstAid: user.firstAid,
      transportation: user.transportation,
      pets: user.pets,
      insured: Boolean(user.insured),
      freeEstimates: Boolean(user.freeEstimates),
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
        firstName: form.firstName,
        lastName: form.lastName,
        name: `${form.firstName ?? ""} ${form.lastName ?? ""}`.trim(),
        phone: form.phone,
        address: form.address,
        city: form.city,
        state: form.state,
        zip: form.zip,
        household: form.household,
      };
      const adult = !profile.minorPro && profile.accountStatus !== "pending_parent_consent";
      if (adult) {
        body.facebookUrl = form.facebook;
        body.instagramUrl = form.instagram;
      }
      if (profile.role === "sitter") {
        const readPrice = (value: string) => {
          if (!value.trim()) return null;
          const cents = dollarsToCents(value);
          if (!Number.isInteger(cents) || cents < 100) return "bad" as const;
          return cents;
        };
        const amount = readPrice(form.rate ?? "");
        const low = readPrice(form.priceMin ?? "");
        const high = readPrice(form.priceMax ?? "");
        if (pricingMode !== "estimate") {
          if (amount === "bad" || low === "bad" || high === "bad") {
            setError("Enter a price of at least $1.");
            return;
          }
          if ((low && !high) || (!low && high)) {
            setError("Enter both ends of the range, or leave the range blank.");
            return;
          }
          if (low && high && low > high) {
            setError("The low price should be less than the high price.");
            return;
          }
          if ((amount ?? 0) < 100 && (low ?? 0) < 100) {
            setError("Enter a price of at least $1.");
            return;
          }
        }
        const mode = profile.careOnly && pricingMode === "estimate" ? "hourly" : pricingMode;
        Object.assign(body, {
          bio: form.bio,
          ...(profile.careOnly ? {} : { companyName: form.companyName, website: form.website }),
          age: form.age ? Number(form.age) : null,
          pricingMode: mode,
          estimateNote: mode === "estimate" ? form.estimateNote : "",
          maxKids: Number(form.maxKids || 1),
          stripeAccountId: form.stripeAccountId,
          cpr: flags.cpr,
          firstAid: flags.firstAid,
          transportation: flags.transportation,
          pets: flags.pets,
        });
        if (mode === "estimate") {
          body.priceMinCents = null;
          body.priceMaxCents = null;
        } else {
          body.hourlyRateCents = amount ?? low;
          body.priceMinCents = low;
          body.priceMaxCents = high;
        }
        if (adult && !profile.careOnly) {
          Object.assign(body, {
            licenseState: form.licenseState,
            insuranceCarrier: form.carrier,
            priceRangeLabel: form.priceRange,
            typicalReplyLabel: form.replyLabel,
            insured: flags.insured,
            freeEstimates: flags.freeEstimates,
          });
        } else if (adult) {
          body.typicalReplyLabel = form.replyLabel;
        }
      }
      await api("/api/me", { method: "PATCH", body });
      await refresh();
      setSaved(true);
    } catch (err) {
      setError(messageOf(err));
    }
  }

  async function addKid(event: FormEvent) {
    event.preventDefault();
    await api("/api/children", {
      body: { ...kid, age: kid.age ? Number(kid.age) : null },
    });
    setKid({ name: "", age: "", gender: "", allergies: "", medications: "", notes: "", bedtime: "" });
    await refresh();
  }

  return (
    <div className="stack-lg">
      <header className="page-head">
        <div className="spread">
          <h1>Your profile</h1>
          <RoleBadge role={user.role} />
          <Link className="btn btn-ghost" to="/help">Help</Link>
        </div>
        {user.teenPro && <span className="pill pill-neutral">Parent-approved teen pro</span>}
        <p className="muted">{user.email}</p>
        {memberSinceLabel(user.createdAt) && (
          <p className="small muted" data-testid="member-since">{memberSinceLabel(user.createdAt)}</p>
        )}
      </header>
      <div className="row">
        <span data-testid="profile-avatar"><Avatar name={user.name} src={user.photoUrl} size={72} /></span>
        <label className="btn btn-ghost">
          Change photo
          <input
            data-testid="profile-photo"
            type="file"
            accept="image/*"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.currentTarget.value = "";
              if (file) setCropFile(file);
            }}
          />
        </label>
      </div>
      {cropFile && (
        <CircleCrop
          file={cropFile}
          onCancel={() => setCropFile(null)}
          onUse={async (photoUrl) => {
            await api("/api/me", { method: "PATCH", body: { photoUrl } });
            await refresh();
            setCropFile(null);
          }}
        />
      )}
      {user.role === "sitter" && <VerifyPill status={user.verificationStatus} />}
      {user.role === "sitter" && (
        <div className="card discover-row" data-testid="top-pro-editor">
          {user.topProEligible ? (
            <>
              <label htmlFor="top-pro-toggle">
                <strong>CircleWorthy Top Pro</strong>
                {user.topPro && <TopProBadge />}
                <span className="muted small" style={{ display: "block" }}>Show this badge on your profile, in search, and in your circles.</span>
              </label>
              <span className="switch">
                <input
                  id="top-pro-toggle"
                  data-testid="top-pro-toggle"
                  type="checkbox"
                  aria-label="Show CircleWorthy Top Pro badge"
                  checked={user.showTopProBadge !== false}
                  onChange={async (event) => {
                    setError(null);
                    try {
                      await api("/api/me", { method: "PATCH", body: { showTopProBadge: event.target.checked } });
                      await refresh();
                    } catch (err) {
                      setError(messageOf(err));
                    }
                  }}
                />
                <span />
              </span>
            </>
          ) : (
            <p data-testid="top-pro-locked" style={{ margin: 0 }}>
              <strong>CircleWorthy Top Pro</strong>
              <span className="muted small" style={{ display: "block" }}>Earn this badge by being in 2+ circles with a 4.8+ rating</span>
            </p>
          )}
        </div>
      )}
      {user.role === "parent" && circles && (
        <section className="stack" data-testid="profile-circles">
          <h2>My circles</h2>
          <CircleCluster circles={circles.clubs} overlaps={circles.overlaps ?? []} canCreate />
        </section>
      )}
      {user.role === "parent" && <PermitLookup compact />}
      {user.role === "sitter" && (user.minorPro || user.accountStatus === "pending_parent_consent" ? (
        <p className="muted" data-testid="circles-only-note">Teen pro profiles are always <strong>My circles only</strong>.</p>
      ) : (
        <div className="card discover-row" data-testid="discoverable-toggle">
          <label htmlFor="discover-outside">
            <strong>Discoverable outside my circles</strong>
            <span className="muted small" style={{ display: "block" }}>Let members in other CircleWorthy circles find you in search, or turn this off to stay in your circles only.</span>
          </label>
          <span className="switch">
            <input
              id="discover-outside"
              type="checkbox"
              aria-label="Discoverable outside my circles"
              checked={user.discoverableOutsideCircles !== false}
              onChange={async (event) => {
                setError(null);
                try {
                  await api("/api/me", { method: "PATCH", body: { discoverableOutsideCircles: event.target.checked } });
                  await refresh();
                } catch (err) {
                  setError(messageOf(err));
                }
              }}
            />
            <span />
          </span>
        </div>
      ))}
      <form className="stack" onSubmit={save}>
        <PersonNameFields
          firstName={form.firstName ?? ""}
          lastName={form.lastName ?? ""}
          onFirstName={(value) => set("firstName", value)}
          onLastName={(value) => set("lastName", value)}
        />
        <PhoneField value={form.phone ?? ""} onChange={(value) => set("phone", value)} />
        <label className="field"><span>Address</span><input value={form.address ?? ""} onChange={(event) => set("address", event.target.value)} /></label>
        <div className="row">
          <label className="field"><span>City</span><input value={form.city ?? ""} onChange={(event) => set("city", event.target.value)} /></label>
          <label className="field"><span>State</span><input value={form.state ?? ""} onChange={(event) => set("state", event.target.value)} /></label>
          <label className="field"><span>ZIP</span><input value={form.zip ?? ""} onChange={(event) => set("zip", event.target.value)} /></label>
        </div>
        {!(user.minorPro || user.accountStatus === "pending_parent_consent") && (
          <>
            <label className="field"><span>Facebook profile or page</span><input value={form.facebook ?? ""} onChange={(event) => set("facebook", event.target.value)} placeholder="https://facebook.com/your-page" /></label>
            <label className="field"><span>Instagram profile</span><input value={form.instagram ?? ""} onChange={(event) => set("instagram", event.target.value)} placeholder="@yourhandle" /></label>
          </>
        )}
        {user.role === "parent" && (
          <div className="card discover-row" data-testid="short-name-toggle">
            <label htmlFor="short-name-toggle">
              <strong>Show first name + last initial only</strong>
              <span className="muted small" style={{ display: "block" }} data-testid="short-name-preview">
                Shows as {formatPublicMemberName(`${form.firstName ?? ""} ${form.lastName ?? ""}`.trim() || user.name, true, { firstName: form.firstName, lastName: form.lastName })} to other members in your circles instead of your full name.
              </span>
              {shortNameSaved && <span className="success small" data-testid="short-name-saved">Saved.</span>}
            </label>
            <span className="switch">
              <input
                id="short-name-toggle"
                data-testid="short-name-toggle-input"
                type="checkbox"
                aria-label="Show first name + last initial only"
                checked={user.shortNameOnly === true}
                onChange={async (event) => {
                  setError(null);
                  setShortNameSaved(false);
                  try {
                    await api("/api/me", { method: "PATCH", body: { shortNameOnly: event.target.checked } });
                    await refresh();
                    setShortNameSaved(true);
                  } catch (err) {
                    setError(messageOf(err));
                  }
                }}
              />
              <span />
            </span>
          </div>
        )}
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
            {!user.careOnly && (
              <>
                <label className="field"><span>Company name, optional</span><input data-testid="company-name-input" value={form.companyName ?? ""} onChange={(event) => set("companyName", event.target.value)} placeholder="Hayes Plumbing" /></label>
                <label className="field"><span>Website, optional</span><input data-testid="website-input" value={form.website ?? ""} onChange={(event) => set("website", event.target.value)} placeholder="example.com" /></label>
              </>
            )}
            <label className="field"><span>Bio</span><textarea value={form.bio ?? ""} onChange={(event) => set("bio", event.target.value)} /></label>
            <div className="row">
              <label className="field"><span>Age</span><input value={form.age ?? ""} onChange={(event) => set("age", event.target.value)} /></label>
              {user.careOnly && <label className="field"><span>Max kids</span><input value={form.maxKids ?? ""} onChange={(event) => set("maxKids", event.target.value)} /></label>}
            </div>
            <div className="stack" data-testid="pricing-editor">
              <span>How you charge</span>
              <div className="seg pricing-modes" role="radiogroup" aria-label="How you charge">
                <button type="button" role="radio" aria-checked={pricingMode === "hourly"} data-testid="pricing-hourly" className={pricingMode === "hourly" ? "on" : ""} onClick={() => setPricingMode("hourly")}>By the hour</button>
                <button type="button" role="radio" aria-checked={pricingMode === "per_job"} data-testid="pricing-job" className={pricingMode === "per_job" ? "on" : ""} onClick={() => setPricingMode("per_job")}>By the job</button>
                {!user.careOnly && <button type="button" role="radio" aria-checked={pricingMode === "estimate"} data-testid="pricing-estimate" className={pricingMode === "estimate" ? "on" : ""} onClick={() => setPricingMode("estimate")}>Estimate needed</button>}
              </div>
              {pricingMode === "estimate" ? (
                <label className="field">
                  <span>Estimate note, optional</span>
                  <input data-testid="estimate-note" value={form.estimateNote ?? ""} onChange={(event) => set("estimateNote", event.target.value)} placeholder="Free on-site or photo estimate" />
                </label>
              ) : (
                <>
                  <label className="field">
                    <span>{pricingMode === "per_job" ? "Price per job" : "Hourly rate"}</span>
                    <input data-testid="price-amount" inputMode="decimal" value={form.rate ?? ""} onChange={(event) => set("rate", event.target.value)} placeholder={pricingMode === "per_job" ? "425" : "24"} />
                  </label>
                  <div className="row">
                    <label className="field"><span>Low end, optional</span><input data-testid="price-min" inputMode="decimal" value={form.priceMin ?? ""} onChange={(event) => set("priceMin", event.target.value)} placeholder={pricingMode === "per_job" ? "375" : "65"} /></label>
                    <label className="field"><span>High end, optional</span><input data-testid="price-max" inputMode="decimal" value={form.priceMax ?? ""} onChange={(event) => set("priceMax", event.target.value)} placeholder={pricingMode === "per_job" ? "550" : "95"} /></label>
                  </div>
                  <p className="small muted">{pricingMode === "per_job" ? "Leave the range blank for one flat job price." : "Leave the range blank for one hourly rate."}</p>
                </>
              )}
            </div>
            {user.careOnly && (
            <div className="checks">
              <label className="check"><input type="checkbox" checked={flags.cpr} onChange={(event) => setFlags({ ...flags, cpr: event.target.checked })} />CPR</label>
              <label className="check"><input type="checkbox" checked={flags.firstAid} onChange={(event) => setFlags({ ...flags, firstAid: event.target.checked })} />First aid</label>
              <label className="check"><input type="checkbox" checked={flags.transportation} onChange={(event) => setFlags({ ...flags, transportation: event.target.checked })} />Has a car</label>
              <label className="check"><input type="checkbox" checked={flags.pets} onChange={(event) => setFlags({ ...flags, pets: event.target.checked })} />Good with pets</label>
            </div>
            )}
            {!(user.minorPro || user.accountStatus === "pending_parent_consent") && (
              <>
                {!user.careOnly && (
                  <>
                    <label className="field"><span>License state</span><input value={form.licenseState ?? ""} onChange={(event) => set("licenseState", event.target.value)} placeholder="FL" /></label>
                    <p className="small muted">Your license number lives in Florida license and insurance below, so it stays in one place.</p>
                    <div className="checks">
                      <label className="check"><input type="checkbox" checked={flags.insured} onChange={(event) => setFlags({ ...flags, insured: event.target.checked })} />Insured</label>
                      <label className="check"><input type="checkbox" checked={flags.freeEstimates} onChange={(event) => setFlags({ ...flags, freeEstimates: event.target.checked })} />Free estimates</label>
                    </div>
                    <label className="field"><span>Insurance carrier</span><input value={form.carrier ?? ""} onChange={(event) => set("carrier", event.target.value)} placeholder="Optional" /></label>
                    <label className="field"><span>Ballpark price</span><input value={form.priceRange ?? ""} onChange={(event) => set("priceRange", event.target.value)} placeholder="$150–$450 typical" /></label>
                  </>
                )}
                <label className="field"><span>Usual reply time</span><input value={form.replyLabel ?? ""} onChange={(event) => set("replyLabel", event.target.value)} placeholder="Usually replies in under 2 hrs" /></label>
              </>
            )}
            <label className="field"><span>Payout account, optional</span><input value={form.stripeAccountId ?? ""} onChange={(event) => set("stripeAccountId", event.target.value)} placeholder="Leave blank until payouts are set up" /></label>
            <p className="small muted">Connect payouts so job payments can go to you. You can leave this blank until payouts are ready. Tips still go to you in full.</p>
          </>
        )}
        {saved && <p className="success">Saved.</p>}
        <ErrorNote error={error} />
        <button className="btn btn-primary btn-block">Save profile</button>
      </form>
      {user.role === "sitter" && !user.careOnly && <CredentialEditor />}
      {user.role === "sitter" && !user.careOnly && <GalleryEditor />}
      {user.role === "sitter" && (
        <section className="stack">
          <h2>Service area</h2>
          <p className="muted">Where you travel for jobs. Customers in this area see you first.</p>
          <ServiceAreaForm />
        </section>
      )}
      {user.role === "sitter" && (
        <details className="fold">
          <summary>Payouts and services</summary>
          <ProviderDesk />
        </details>
      )}
      <DeleteAccount />
      {user.role === "parent" && (
        <section className="stack" data-testid="profile-kids">
          <div className="card discover-row" data-testid="kids-toggle">
            <label htmlFor="has-kids-toggle">
              <strong>I have kids (for babysitting bookings)</strong>
              <span className="muted small" style={{ display: "block" }}>Private — only shared with the babysitter you book</span>
            </label>
            <span className="switch">
              <input
                id="has-kids-toggle"
                data-testid="kids-toggle-input"
                type="checkbox"
                aria-label="I have kids (for babysitting bookings)"
                checked={kidsChoice ?? children.length > 0}
                onChange={(event) => setKidsChoice(event.target.checked)}
              />
              <span />
            </span>
          </div>
          {(kidsChoice ?? children.length > 0) && (
            <>
              <h2>Kids</h2>
              {children.map((child) => <KidEditor key={child.id} child={child} onChange={refresh} />)}
              <form className="card stack" style={{ padding: 14 }} onSubmit={addKid} data-testid="add-child-form">
                <strong>Add a child</strong>
                <label className="field"><span>Name</span><input value={kid.name} onChange={(event) => setKid({ ...kid, name: event.target.value })} required /></label>
                <div className="row">
                  <label className="field"><span>Age</span><input inputMode="numeric" value={kid.age} onChange={(event) => setKid({ ...kid, age: event.target.value })} /></label>
                  <label className="field">
                    <span>Boy or girl</span>
                    <select data-testid="child-gender" value={kid.gender} onChange={(event) => setKid({ ...kid, gender: event.target.value })}>
                      <option value="">Not specified</option>
                      <option value="boy">Boy</option>
                      <option value="girl">Girl</option>
                    </select>
                  </label>
                </div>
                <label className="field"><span>Allergies</span><input value={kid.allergies} onChange={(event) => setKid({ ...kid, allergies: event.target.value })} /></label>
                <label className="field"><span>Medications</span><input value={kid.medications} onChange={(event) => setKid({ ...kid, medications: event.target.value })} /></label>
                <label className="field"><span>Notes</span><input value={kid.notes} onChange={(event) => setKid({ ...kid, notes: event.target.value })} /></label>
                <label className="field"><span>Bedtime</span><input type="time" value={kid.bedtime} onChange={(event) => setKid({ ...kid, bedtime: event.target.value })} /></label>
                <button className="btn btn-ghost">Add</button>
              </form>
            </>
          )}
        </section>
      )}
      <section className="stack" data-testid="profile-reviews">
        <h2>Reviews about you</h2>
        {reviews.length === 0 && <p className="muted">No reviews yet. They show up here after a finished job.</p>}
        {reviews.map((review) => (
          <article key={review.id}>
            <Stars value={review.stars} />
            <p>{review.body}</p>
            <p className="small muted">{review.authorName}</p>
          </article>
        ))}
      </section>
      {config?.demoMode && (
        <details className="fold" data-testid="demo-seats">
          <summary>Try another demo seat</summary>
          <section className="switcher">
            {demoAccounts.filter((account) => account.email !== user.email).map((account) => (
              <button key={account.id} className="btn btn-ghost" type="button" onClick={() => signIn(account.email, demoPassword).then(() => window.location.assign(account.role === "admin" ? "/admin" : "/home"))}>
                {account.name} · {account.role}
              </button>
            ))}
          </section>
          {config?.demoResetOpen && <ResetDemoButton />}
        </details>
      )}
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
      <div className="row">
        <label className="field"><span>Age</span><input inputMode="numeric" value={draft.age ?? ""} onChange={(event) => setDraft({ ...draft, age: event.target.value ? Number(event.target.value) : null })} /></label>
        <label className="field">
          <span>Boy or girl</span>
          <select data-testid="child-gender" value={draft.gender ?? ""} onChange={(event) => setDraft({ ...draft, gender: event.target.value === "boy" || event.target.value === "girl" ? event.target.value : "" })}>
            <option value="">Not specified</option>
            <option value="boy">Boy</option>
            <option value="girl">Girl</option>
          </select>
        </label>
      </div>
      <label className="field"><span>Allergies</span><input value={draft.allergies} onChange={(event) => setDraft({ ...draft, allergies: event.target.value })} /></label>
      <label className="field"><span>Medications</span><input value={draft.medications} onChange={(event) => setDraft({ ...draft, medications: event.target.value })} /></label>
      <label className="field"><span>Notes</span><input value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} /></label>
      <label className="field"><span>Bedtime</span><input type="time" value={draft.bedtime} onChange={(event) => setDraft({ ...draft, bedtime: event.target.value })} /></label>
      <button className="btn btn-ghost">Save child</button>
    </form>
  );
}

function GalleryEditor() {
  const [photos, setPhotos] = useState<{ id: string; photoUrl: string; caption: string | null; kind: string }[]>([]);
  const [caption, setCaption] = useState("");
  const [kind, setKind] = useState("work");
  const [error, setError] = useState<string | null>(null);
  function load() {
    api<{ photos: typeof photos }>("/api/me/gallery").then((data) => setPhotos(data.photos)).catch((err) => setError(messageOf(err)));
  }
  useEffect(load, []);
  async function add(file: File) {
    const photoUrl = await resizePhoto(file);
    const data = await api<{ photos: typeof photos }>("/api/me/gallery", { body: { photoUrl, caption, kind } });
    setPhotos(data.photos);
    setCaption("");
  }
  return (
    <section className="stack" data-testid="gallery-editor">
      <h2>Work photos</h2>
      <p className="muted">Up to 6. Tag a pair as before and after when you have both.</p>
      <PhotoGrid photos={photos} />
      {photos.length < 6 && (
        <div className="stack">
          <label className="field"><span>Caption</span><input value={caption} onChange={(event) => setCaption(event.target.value)} placeholder="Front yard, after the cleanup" /></label>
          <label className="field">
            <span>Tag</span>
            <select value={kind} onChange={(event) => setKind(event.target.value)}>
              <option value="work">Work</option>
              <option value="before">Before</option>
              <option value="after">After</option>
            </select>
          </label>
          <label className="btn btn-ghost">
            Add photo
            <input type="file" accept="image/*" hidden onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) add(file).catch((err) => setError(messageOf(err)));
              event.target.value = "";
            }} />
          </label>
        </div>
      )}
      <div className="stack">
        {photos.map((photo) => (
          <div key={photo.id} className="spread">
            <span className="small">{photo.caption || photo.kind}</span>
            <button className="btn btn-ghost" type="button" onClick={async () => {
              const data = await api<{ photos: typeof photos }>(`/api/me/gallery/${photo.id}`, { method: "DELETE" });
              setPhotos(data.photos);
            }}>Delete</button>
          </div>
        ))}
      </div>
      <ErrorNote error={error} />
    </section>
  );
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
  useEffect(() => {
    if (user?.role === "sitter") load();
  }, [user?.role]);
  if (user && user.role !== "sitter") return <p>Hours are for sitter profiles. <Link to="/home">Home</Link></p>;

  return (
    <div className="stack-lg">
      <header className="page-head">
        <h1>Your hours</h1>
        <p className="muted">Clients request a block. You can still accept open jobs outside these hours.</p>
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
