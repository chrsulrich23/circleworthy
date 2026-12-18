import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import { dollarsToCents, isoOffset, money } from "../format";
import { hoursBetween } from "../../shared/time";
import type { Child, ServiceCategory } from "../types";
import { detailPayload, FieldInputs } from "../fields";
import { Avatar, ErrorNote, Stars, messageOf, useTitle } from "../ui";

type Provider = {
  id: string;
  name: string;
  photoUrl: string | null;
  hourlyRateCents: number | null;
  rating: number | null;
  ratingCount: number;
  clubs: { id: string; name: string; category: string; kind?: string }[];
  trust?: { friends: string[]; vouches: number };
};

const cardKey = "reliakin.card";

function savedCard() {
  try {
    const parsed = JSON.parse(localStorage.getItem(cardKey) || "null") as { number?: string; exp?: string; cvc?: string } | null;
    return parsed ?? {};
  } catch {
    return {};
  }
}

export function BookPage() {
  useTitle("Book");
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { user, children } = useAuth();
  const [step, setStep] = useState(0);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [category, setCategory] = useState(params.get("category") || "");
  const [details, setDetails] = useState<Record<string, string | boolean>>({});
  const [providers, setProviders] = useState<Provider[]>([]);
  const [provider, setProvider] = useState<Provider | null>(null);
  const [date, setDate] = useState(isoOffset(1));
  const [startTime, setStartTime] = useState("18:00");
  const [endTime, setEndTime] = useState("22:00");
  const [notes, setNotes] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [clubId, setClubId] = useState("");
  const remembered = savedCard();
  const [card, setCard] = useState(remembered.number ?? "");
  const [exp, setExp] = useState(remembered.exp ?? "");
  const [cvc, setCvc] = useState(remembered.cvc ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ categories: ServiceCategory[] }>("/api/categories")
      .then((data) => setCategories(data.categories.filter((item) => item.active)))
      .catch((err) => setError(messageOf(err)));
  }, []);
  useEffect(() => setSelected(children.map((child) => child.id)), [children]);

  useEffect(() => {
    if (!category) return;
    const wanted = params.get("provider");
    api<{ sitters: Provider[] }>(`/api/search?scope=in&category=${encodeURIComponent(category)}`)
      .then((data) => {
        setProviders(data.sitters);
        const match = wanted ? data.sitters.find((person) => person.id === wanted) : undefined;
        if (match) {
          setProvider(match);
          const clubs = match.clubs.filter((club) => club.kind === "business" || club.kind === "agents" || club.category === category);
          setClubId(params.get("club") || clubs[0]?.id || "");
          setStep(2);
        }
      })
      .catch((err) => setError(messageOf(err)));
  }, [category, params]);

  const service = categories.find((item) => item.slug === category);
  const hours = hoursBetween(startTime, endTime);
  const rate = provider?.hourlyRateCents ?? 0;
  const total = Math.round(rate * hours);
  const matchingClubs = (provider?.clubs ?? []).filter((club) => club.kind === "business" || club.kind === "agents" || club.category === category);
  const jobFields = (service?.fields ?? []).filter((field) => field.job);

  function chooseProvider(next: Provider) {
    setProvider(next);
    const clubs = next.clubs.filter((club) => club.kind === "business" || club.kind === "agents" || club.category === category);
    setClubId(clubs[0]?.id ?? "");
    setStep(2);
  }

  function toggle(child: Child) {
    setSelected((current) => current.includes(child.id) ? current.filter((item) => item !== child.id) : [...current, child.id]);
  }

  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (!provider) return;
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ booking: { id: string } }>("/api/book", {
        body: {
          providerId: provider.id,
          category,
          clubId: clubId || null,
          date,
          startTime,
          endTime,
          childIds: selected,
          hourlyRateCents: rate || dollarsToCents("18"),
          requirements: notes,
          instructions: notes,
          details: detailPayload(jobFields, details),
          cardNumber: card,
          exp,
          cvc,
        },
      });
      localStorage.setItem(cardKey, JSON.stringify({ number: card, exp, cvc }));
      navigate(`/bookings/${data.booking.id}`, { replace: true });
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <div className="stack-lg" data-testid="book-flow">
      <header className="page-head">
        <p className="kicker">Step {step + 1} of 3</p>
        <h1>{step === 0 ? "What do you need?" : step === 1 ? "Who should come?" : "Confirm the visit"}</h1>
      </header>
      {step === 0 && (
        <div className="stack">
          {categories.map((item) => (
            <button
              key={item.slug}
              className="btn btn-ghost btn-block"
              type="button"
              onClick={() => { setCategory(item.slug); setProvider(null); setStep(1); }}
            >
              {item.name}
            </button>
          ))}
        </div>
      )}
      {step === 1 && (
        <div className="stack">
          <button className="btn btn-ghost" type="button" onClick={() => setStep(0)}>Back</button>
          {providers.map((person) => (
            <button key={person.id} className="card-link" type="button" onClick={() => chooseProvider(person)}>
              <Avatar name={person.name} src={person.photoUrl} />
              <span>
                <strong>{person.name}</strong>
                <Stars value={person.rating} count={person.ratingCount} />
                <span className="muted small" style={{ display: "block" }}>
                  {person.hourlyRateCents ? `${money(person.hourlyRateCents)}/hr` : "Rate on request"}
                  {person.trust?.friends?.length ? ` · Friends booked them: ${person.trust.friends.join(", ")}` : ""}
                  {person.trust?.vouches ? ` · ${person.trust.vouches} ${person.trust.vouches === 1 ? "vouch" : "vouches"}` : ""}
                </span>
              </span>
            </button>
          ))}
          {providers.length === 0 && <p className="muted">No one in your clubs offers {service?.name ?? "that"} yet. Invite a friend who knows someone.</p>}
        </div>
      )}
      {step === 2 && provider && (
        <form className="stack" onSubmit={confirm}>
          <button className="btn btn-ghost" type="button" onClick={() => setStep(1)}>Back</button>
          <p><strong>{provider.name}</strong> · {service?.name} · {money(total || 0)}</p>
          {matchingClubs.length > 1 && (
            <label className="field">
              <span>Club</span>
              <select value={clubId} onChange={(event) => setClubId(event.target.value)} required>
                {matchingClubs.map((club) => <option key={club.id} value={club.id}>{club.name}</option>)}
              </select>
            </label>
          )}
          <label className="field"><span>Date</span><input type="date" value={date} min={isoOffset(0)} onChange={(event) => setDate(event.target.value)} required /></label>
          <div className="row">
            <label className="field"><span>Start</span><input type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} required /></label>
            <label className="field"><span>End</span><input type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} required /></label>
          </div>
          {category === "babysitting" && children.length > 0 && (
            <div className="checks">
              {children.map((child) => (
                <label key={child.id} className="check">
                  <input type="checkbox" checked={selected.includes(child.id)} onChange={() => toggle(child)} />
                  {child.name}
                </label>
              ))}
            </div>
          )}
          <FieldInputs fields={jobFields} values={details} onChange={(key, value) => setDetails((current) => ({ ...current, [key]: value }))} />
          <label className="field"><span>Notes</span><textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Gate code, allergies, what done looks like" /></label>
          <label className="field">
            <span>Card{user?.cardLast4 ? ` · ending ${user.cardLast4}` : ""}</span>
            <input value={card} onChange={(event) => setCard(event.target.value)} inputMode="numeric" autoComplete="cc-number" placeholder="4242 4242 4242 4242" required />
          </label>
          <div className="row">
            <label className="field"><span>Exp</span><input value={exp} onChange={(event) => setExp(event.target.value)} placeholder="MM/YY" required /></label>
            <label className="field"><span>CVC</span><input value={cvc} onChange={(event) => setCvc(event.target.value)} inputMode="numeric" required /></label>
          </div>
          <p className="small muted">Cancel more than 24 hours ahead and the hold is released. Inside 24 hours, half is kept.</p>
          <ErrorNote error={error} />
          <button className="btn btn-clay btn-block" disabled={busy || !rate}>Confirm and hold {money(total || 0)}</button>
        </form>
      )}
      {step !== 2 && <ErrorNote error={error} />}
    </div>
  );
}
