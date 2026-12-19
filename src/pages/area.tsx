import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import { CredentialEditor } from "../credentials";
import { ErrorNote, messageOf, useTitle } from "../ui";

type Place = { kind: "city" | "county"; name: string };

function hasPlace(places: Place[], kind: Place["kind"], name: string) {
  const key = name.trim().toLowerCase();
  return places.some((place) => place.kind === kind && place.name.toLowerCase() === key);
}

export function ServiceAreaForm({ onboarding = false }: { onboarding?: boolean }) {
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const [counties, setCounties] = useState<string[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [places, setPlaces] = useState<Place[]>([]);
  const [zips, setZips] = useState<string[]>([]);
  const [zipDraft, setZipDraft] = useState("");
  const [custom, setCustom] = useState("");
  const [radius, setRadius] = useState("");
  const [baseZip, setBaseZip] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ counties: string[]; cities: string[] }>("/api/service-area/options")
      .then((data) => {
        setCounties(data.counties);
        setCities(data.cities);
      })
      .catch((err) => setError(messageOf(err)));
  }, []);

  useEffect(() => {
    const area = user?.serviceArea;
    if (!area) {
      setBaseZip(user?.zip ?? "");
      return;
    }
    setPlaces(area.places);
    setZips(area.zips);
    setRadius(area.radiusMiles ? String(area.radiusMiles) : "");
    setBaseZip(area.baseZip || user?.zip || "");
    setNote(area.note ?? "");
  }, [user]);

  function toggle(kind: Place["kind"], name: string) {
    setPlaces((current) =>
      hasPlace(current, kind, name) ? current.filter((place) => !(place.kind === kind && place.name.toLowerCase() === name.toLowerCase())) : [...current, { kind, name }],
    );
  }

  function addCustom(kind: Place["kind"]) {
    const name = custom.trim().replace(/\s+/g, " ").replace(/ county$/i, "").replace(/ city$/i, "");
    if (!name) return;
    setPlaces((current) => (hasPlace(current, kind, name) ? current : [...current, { kind, name }]));
    setCustom("");
  }

  function addZip() {
    const found = zipDraft.match(/\d{5}/g) ?? [];
    if (!found.length) return;
    setZips((current) => [...new Set([...current, ...found])].slice(0, 40));
    setZipDraft("");
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await api("/api/me/service-area", {
        method: "PUT",
        body: {
          places,
          zips,
          radiusMiles: radius.trim() ? Number(radius) : null,
          baseZip: baseZip.trim() || null,
          note,
        },
      });
      await refresh();
      setSaved(true);
      if (onboarding) navigate("/home");
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  const extraCounties = places.filter((place) => place.kind === "county" && !counties.some((name) => name.toLowerCase() === place.name.toLowerCase()));
  const extraCities = places.filter((place) => place.kind === "city" && !cities.some((name) => name.toLowerCase() === place.name.toLowerCase()));

  return (
    <form className="stack" data-testid="service-area" onSubmit={save}>
      <section className="stack">
        <h2>Counties</h2>
        <div className="chips">
          {counties.map((name) => (
            <button key={name} type="button" className={hasPlace(places, "county", name) ? "chip on" : "chip"} onClick={() => toggle("county", name)}>
              {name}
            </button>
          ))}
          {extraCounties.map((place) => (
            <button key={place.name} type="button" className="chip on" onClick={() => toggle("county", place.name)}>{place.name}</button>
          ))}
        </div>
      </section>
      <section className="stack">
        <h2>Cities</h2>
        <div className="chips">
          {cities.map((name) => (
            <button key={name} type="button" className={hasPlace(places, "city", name) ? "chip on" : "chip"} onClick={() => toggle("city", name)}>
              {name}
            </button>
          ))}
          {extraCities.map((place) => (
            <button key={place.name} type="button" className="chip on" onClick={() => toggle("city", place.name)}>{place.name}</button>
          ))}
        </div>
      </section>
      <div className="stack">
        <label className="field">
          <span>Add a county or city</span>
          <input value={custom} onChange={(event) => setCustom(event.target.value)} placeholder="Williston" />
        </label>
        <div className="row">
          <button className="btn btn-ghost" type="button" onClick={() => addCustom("city")}>Add city</button>
          <button className="btn btn-ghost" type="button" onClick={() => addCustom("county")}>Add county</button>
        </div>
      </div>
      <section className="stack">
        <h2>ZIP codes</h2>
        <div className="row">
          <label className="field">
            <span>Add ZIPs</span>
            <input value={zipDraft} inputMode="numeric" onChange={(event) => setZipDraft(event.target.value)} placeholder="34470, 34471" />
          </label>
          <button className="btn btn-ghost" type="button" onClick={addZip}>Add</button>
        </div>
        {zips.length > 0 && (
          <div className="chips">
            {zips.map((zip) => (
              <button key={zip} type="button" className="chip on" onClick={() => setZips((current) => current.filter((item) => item !== zip))}>{zip}</button>
            ))}
          </div>
        )}
      </section>
      <section className="stack">
        <h2>Driving radius</h2>
        <div className="row">
          <label className="field">
            <span>Miles</span>
            <input inputMode="numeric" value={radius} onChange={(event) => setRadius(event.target.value)} placeholder="25" />
          </label>
          <label className="field">
            <span>From ZIP</span>
            <input inputMode="numeric" value={baseZip} onChange={(event) => setBaseZip(event.target.value)} placeholder="34471" />
          </label>
        </div>
      </section>
      <label className="field">
        <span>Note, optional</span>
        <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Travel fee outside Marion County" />
      </label>
      {saved && <p className="success">Service area saved.</p>}
      <ErrorNote error={error} />
      <button className="btn btn-primary btn-block" disabled={busy}>Save service area</button>
      {onboarding && (
        <button className="btn btn-text" type="button" onClick={() => navigate("/home")}>Skip for now</button>
      )}
    </form>
  );
}

export function ServiceAreaPage() {
  useTitle("Service area");
  const { user } = useAuth();
  if (user && user.role !== "sitter") return <p>Service areas are for providers.</p>;
  return (
    <div className="stack-lg">
      <header className="page-head">
        <p className="kicker">Optional</p>
        <h1>Where do you work?</h1>
        <p className="muted">Counties, cities, ZIP codes, or a radius from your business ZIP. You can change this later.</p>
      </header>
      <ServiceAreaForm onboarding />
      {user && !user.careOnly && <CredentialEditor onboarding />}
    </div>
  );
}
