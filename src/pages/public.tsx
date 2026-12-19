import { PriceTag } from "../price";
import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { AGE_RULE, ageInYears } from "../../shared/age";
import { brand } from "../../shared/brand";
import { byName, catalog, categoryBySlug } from "../../shared/catalog";
import { demoAccounts, demoPassword, proDemoAccounts } from "../../shared/demo";
import { api } from "../api";
import { useAuth } from "../auth";
import type { Role } from "../types";
import { SpecialtyPicker } from "../specialties";
import { PersonNameFields, PhoneField } from "../fields";
import { splitPersonName } from "../../shared/member-name";
import { ResetDemoButton } from "../pro-demo";
import { AreaBadge, Avatar, BrandLockup, ErrorNote, Splash, messageOf, useTitle, PrivacyPromise } from "../ui";

export function Welcome() {
  useTitle();
  const { user, booting, signIn, applyToken, config } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [magicEmail, setMagicEmail] = useState("");
  const [magicLink, setMagicLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<"none" | "signin" | "code">("none");
  const [signinAs, setSigninAs] = useState<"member" | "pro">("member");
  const [code, setCode] = useState("");
  if (booting) return <Splash />;
  if (user) return <Navigate to={user.role === "admin" ? "/admin" : "/home"} replace />;

  async function passwordSignIn(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(email, password);
      navigate("/home");
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function sendMagic(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ previewUrl: string | null; message: string }>("/api/auth/magic", {
        body: { email: magicEmail },
      });
      setMagicLink(data.previewUrl);
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    if (config?.googleConfigured) {
      window.location.href = "/api/auth/google?role=parent";
      return;
    }
    setBusy(true);
    try {
      const data = await api<{ token: string }>("/api/auth/google/demo", { method: "POST" });
      await applyToken(data.token);
      navigate("/home");
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  function openSignIn(audience: "member" | "pro") {
    if (panel === "signin" && signinAs === audience) {
      setPanel("none");
      return;
    }
    setSigninAs(audience);
    setPanel("signin");
  }

  async function enterDemoAccount(account: { email: string; role: string }) {
    setBusy(true);
    setError(null);
    try {
      await signIn(account.email, demoPassword);
      navigate(account.role === "admin" ? "/admin" : "/home");
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  async function lookupCode(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ token: string }>(`/api/invites/lookup/${encodeURIComponent(code.trim())}`);
      navigate(`/invite/${data.token}`);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card" data-testid="welcome">
        <BrandLockup size={52} className="hero" />
        <h1 style={{ marginTop: 8, marginBottom: 18 }}>Friends you trust. Pros they recommend.</h1>
        <div className="stack">
          <Link className="btn btn-primary btn-block" to="/signup?intent=client">Start or join a circle</Link>
          <Link className="btn btn-ghost btn-block" to="/signup?intent=pro">I'm a new service pro</Link>
          <div className="welcome-signin">
            <p className="welcome-signin-label">Already have an account?</p>
            <div className="signin-pick">
              <button className="btn btn-ghost" type="button" data-testid="open-signin" onClick={() => openSignIn("member")}>Sign in for members</button>
              <button className="btn btn-ghost" type="button" data-testid="open-pro-signin" onClick={() => openSignIn("pro")}>Sign in for pros</button>
            </div>
          </div>
          <button className="btn-text" type="button" onClick={() => setPanel(panel === "code" ? "none" : "code")}>Have an invite code?</button>
        </div>
        <PrivacyPromise variant="compact" />
        {panel === "code" && (
          <form className="stack" onSubmit={lookupCode} style={{ marginTop: 12 }}>
            <label className="field">
              <span>Invite code</span>
              <input value={code} onChange={(event) => setCode(event.target.value)} placeholder="NOBLE" required />
            </label>
            <button className="btn btn-primary btn-block" disabled={busy}>Continue</button>
          </form>
        )}
        {panel !== "signin" && <ErrorNote error={error} />}
        {panel === "signin" && (
          <>
        <form className="stack" onSubmit={passwordSignIn} style={{ marginTop: 12 }}>
          <label className="field">
            <span>Email</span>
            <input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </label>
          <label className="field">
            <span>Password</span>
            <input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          </label>
          <button className="btn btn-primary btn-block" disabled={busy}>Sign in</button>
        </form>
        <form className="stack" onSubmit={sendMagic} style={{ marginTop: 12 }}>
          <label className="field">
            <span>Email me a sign-in link</span>
            <input type="email" value={magicEmail} onChange={(event) => setMagicEmail(event.target.value)} required />
          </label>
          <button className="btn btn-ghost btn-block" disabled={busy}>Send magic link</button>
        </form>
        {magicLink && (
          <p className="success" style={{ marginTop: 12 }}>
            No email server is configured. <a href={magicLink}>Open your sign-in link</a>.
          </p>
        )}
        {(config?.googleConfigured || config?.apple === "on") && (
          <div className="stack" style={{ marginTop: 12 }}>
            {config?.googleConfigured && (
              <button className="btn btn-ghost btn-block" type="button" onClick={google} disabled={busy}>
                Continue with Google
              </button>
            )}
            {config?.apple === "on" && (
              <button
                className="btn btn-ghost btn-block"
                type="button"
                onClick={() => {
                  window.location.href = "/api/auth/apple?role=parent";
                }}
              >
                Continue with Apple
              </button>
            )}
          </div>
        )}
        {config?.demoMode && (
          <>
            {signinAs === "pro" && (
              <details className="fold signin-pro-demos" open style={{ marginTop: 16 }} data-testid="signin-pro-demo-accounts">
                <summary>Try a pro demo account</summary>
                <div className="demo-list">
                  {proDemoAccounts.map((account) => (
                    <button
                      key={account.id}
                      className="demo-row"
                      type="button"
                      data-testid={`signin-pro-demo-${account.id}`}
                      disabled={busy}
                      onClick={() => enterDemoAccount(account)}
                    >
                      <Avatar name={account.name} />
                      <span>
                        <strong>{account.name}</strong>
                        <span className="muted small">{account.detail}</span>
                      </span>
                    </button>
                  ))}
                </div>
                <p className="small muted">Demo password for every profile: {demoPassword}</p>
              </details>
            )}
            <details className="fold" style={{ marginTop: 16 }} data-testid="demo-accounts">
              <summary>Demo accounts</summary>
              <div className="demo-list">
                {demoAccounts.filter((account) => account.featured).map((account) => (
                  <button
                    key={account.id}
                    className="demo-row"
                    data-testid={`demo-${account.id}`}
                    disabled={busy}
                    onClick={() => enterDemoAccount(account)}
                  >
                    <Avatar name={account.name} />
                    <span>
                      <strong>{account.name}</strong>
                      <span className="muted small">{account.detail}</span>
                    </span>
                  </button>
                ))}
              </div>
              <p className="small muted">Demo password for every profile: {demoPassword}</p>
              {config?.demoResetOpen && <ResetDemoButton />}
              {!config.googleConfigured && (
                <button className="btn btn-ghost btn-block" type="button" onClick={google} disabled={busy}>
                  Continue with Google (demo)
                </button>
              )}
            </details>
          </>
        )}
        <ErrorNote error={error} />
        <p style={{ marginTop: 16 }}>
          New here? <Link to="/signup">Create an account</Link>
          {" · "}
          <Link to="/forgot">Forgot password</Link>
        </p>
        <p className="small muted">
          <Link to="/legal/terms">Terms</Link>
          {" · "}
          <Link to="/legal/privacy">Privacy</Link>
          {" · "}
          <Link to="/legal/cancellations">Cancellations</Link>
        </p>
        <p className="small muted" style={{ marginTop: 10 }}>
          Payments run in test mode. Sitters are not background-checked in this version.
        </p>
          </>
        )}
        {panel !== "signin" && (
          <p className="small muted" style={{ marginTop: 16 }}>
            <Link to="/legal/terms">Terms</Link>
            {" · "}
            <Link to="/legal/privacy">Privacy</Link>
          </p>
        )}
      </div>
    </div>
  );
}

function AgeFields({
  role,
  dob,
  setDob,
  adultOk,
  setAdultOk,
  guardianName,
  setGuardianName,
  guardianEmail,
  setGuardianEmail,
  guardianOk,
  setGuardianOk,
}: {
  role: Role;
  dob: string;
  setDob: (value: string) => void;
  adultOk: boolean;
  setAdultOk: (value: boolean) => void;
  guardianName: string;
  setGuardianName: (value: string) => void;
  guardianEmail: string;
  setGuardianEmail: (value: string) => void;
  guardianOk: boolean;
  setGuardianOk: (value: boolean) => void;
}) {
  const age = dob ? ageInYears(dob) : null;
  const teen = role === "sitter" && age !== null && age >= 14 && age < 18;
  const blocked = age !== null && (age < 14 || (role !== "sitter" && age < 18));
  return (
    <>
      <label className="field">
        <span>Date of birth</span>
        <input type="date" value={dob} onChange={(event) => setDob(event.target.value)} required />
      </label>
      {blocked && <p className="error">{AGE_RULE}</p>}
      {!blocked && age !== null && age >= 18 && (
        <label className="check">
          <input type="checkbox" checked={adultOk} onChange={(event) => setAdultOk(event.target.checked)} required />
          I confirm I am at least 18 years old.
        </label>
      )}
      {teen && (
        <fieldset className="stack" data-testid="guardian-consent">
          <legend>Parent or Guardian Consent</legend>
          <label className="field">
            <span>Parent or guardian full name</span>
            <input value={guardianName} onChange={(event) => setGuardianName(event.target.value)} required />
          </label>
          <label className="field">
            <span>Parent or guardian email</span>
            <input type="email" value={guardianEmail} onChange={(event) => setGuardianEmail(event.target.value)} required />
          </label>
          <label className="check">
            <input type="checkbox" checked={guardianOk} onChange={(event) => setGuardianOk(event.target.checked)} required />
            My parent or legal guardian knows I am signing up and will approve my account.
          </label>
        </fieldset>
      )}
    </>
  );
}

export function Signup() {
  useTitle("Create account");
  const { user, booting, applyToken, signIn, config } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const intent = params.get("intent");
  const [role, setRole] = useState<Role>(intent === "pro" ? "sitter" : "parent");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [category, setCategory] = useState("babysitting");
  const [specialties, setSpecialties] = useState<string[]>([]);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [dob, setDob] = useState("");
  const [guardianName, setGuardianName] = useState("");
  const [guardianEmail, setGuardianEmail] = useState("");
  const [guardianOk, setGuardianOk] = useState(false);
  const [businessName, setBusinessName] = useState("");
  const [city, setCity] = useState("");
  const [license, setLicense] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (booting) return <Splash />;
  if (user) return <Navigate to="/home" replace />;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ token: string }>("/api/auth/register", {
        body: {
          role,
          firstName,
          lastName,
          name: `${firstName} ${lastName}`.trim(),
          email,
          phone,
          password,
          category: role === "sitter" ? category : undefined,
          subServices: role === "sitter" ? specialties : undefined,
          dateOfBirth: dob,
          ageConfirmed,
          guardianName,
          guardianEmail,
          guardianConsent: guardianOk,
          businessName: role === "sitter" ? businessName : undefined,
          city: role === "sitter" ? city : undefined,
          license: role === "sitter" ? license : undefined,
          payout: role === "sitter" ? "test" : undefined,
        },
      });
      await applyToken(data.token);
      navigate(role === "parent" ? "/start" : "/home");
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  const showProDemo = config?.demoMode === true && role === "sitter";

  async function enterProDemo(email: string) {
    setBusy(true);
    setError(null);
    try {
      await signIn(email, demoPassword);
      navigate("/home");
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <form className="auth-card stack" data-testid="signup" onSubmit={submit}>
        <BrandLockup size={36} />
        <Link className="back" to="/">Back</Link>
        <h1>{intent === "pro" ? "Set up your business" : intent === "client" ? "Start or join a circle" : `Join ${brand.name}`}</h1>
        <p className="tagline">{intent === "client" ? "Create an account, then start a circle with people you know, or join one you were invited to." : brand.tagline}</p>
        <p className="small muted">{role === "sitter" ? "Pro accounts stay separate from member accounts." : "Member accounts can start circles and invite friends."}</p>
        {!intent && (
          <div className="role-pick">
            <button type="button" className={role === "parent" ? "on" : ""} onClick={() => setRole("parent")}>I'm a member</button>
            <button type="button" className={role === "sitter" ? "on" : ""} onClick={() => setRole("sitter")}>I'm a service pro</button>
          </div>
        )}
        <PersonNameFields firstName={firstName} lastName={lastName} onFirstName={setFirstName} onLastName={setLastName} />
        <label className="field"><span>Email</span><input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
        <PhoneField value={phone} onChange={setPhone} />
        <label className="field"><span>Password</span><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} required /></label>
        <AgeFields
          role={role}
          dob={dob}
          setDob={setDob}
          adultOk={ageConfirmed}
          setAdultOk={setAgeConfirmed}
          guardianName={guardianName}
          setGuardianName={setGuardianName}
          guardianEmail={guardianEmail}
          setGuardianEmail={setGuardianEmail}
          guardianOk={guardianOk}
          setGuardianOk={setGuardianOk}
        />
        {role === "sitter" && (
          <>
            <label className="field">
              <span>Service you'll offer</span>
              <select value={category} onChange={(event) => { setCategory(event.target.value); setSpecialties([]); }}>
                {byName(catalog).map((item) => (
                  <option key={item.slug} value={item.slug}>{item.name}</option>
                ))}
              </select>
            </label>
            <SpecialtyPicker presets={categoryBySlug(category)?.subServices ?? []} selected={specialties} onChange={setSpecialties} />
            {categoryBySlug(category)?.ageGate && dob && (ageInYears(dob) ?? 99) < 18 && (
              <p className="error">Babysitting is only offered by pros who are 18 or older.</p>
            )}
            <label className="field"><span>Business name</span><input value={businessName} onChange={(event) => setBusinessName(event.target.value)} /></label>
            <label className="field"><span>City</span><input value={city} onChange={(event) => setCity(event.target.value)} /></label>
            <label className="field"><span>License, if you have one</span><input value={license} onChange={(event) => setLicense(event.target.value)} /></label>
            <p className="small muted">Payouts stay in test mode. A test payout account is saved with your profile.</p>
          </>
        )}
        <ErrorNote error={error} />
        <button className="btn btn-primary btn-block" disabled={busy || (dob !== "" && ageInYears(dob) !== null && ((ageInYears(dob) ?? 0) < 14 || (role !== "sitter" && (ageInYears(dob) ?? 0) < 18)))}>Create account</button>
      </form>
      {showProDemo && (
        <details className="fold" open style={{ marginTop: 16, width: "min(460px, 100%)" }} data-testid="pro-demo-accounts">
          <summary>Try a pro demo account</summary>
          <div className="demo-list">
            {proDemoAccounts.map((account) => (
              <button
                key={account.id}
                className="demo-row"
                type="button"
                data-testid={`pro-demo-${account.id}`}
                disabled={busy}
                onClick={() => enterProDemo(account.email)}
              >
                <Avatar name={account.name} />
                <span>
                  <strong>{account.name}</strong>
                  <span className="muted small">{account.detail}</span>
                </span>
              </button>
            ))}
          </div>
          <p className="small muted">Demo password for every profile: {demoPassword}</p>
        </details>
      )}
    </div>
  );
}

const magicFlights = new Map<string, Promise<{ needsProfile?: boolean; email?: string; token?: string }>>();

export function Magic() {
  useTitle("Sign in");
  const [params] = useSearchParams();
  const token = params.get("token") || "";
  const { applyToken } = useAuth();
  const navigate = useNavigate();
  const [needs, setNeeds] = useState<{ email: string } | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<Role>("parent");
  const [password, setPassword] = useState("");
  const [dob, setDob] = useState("");
  const [adultOk, setAdultOk] = useState(false);
  const [guardianName, setGuardianName] = useState("");
  const [guardianEmail, setGuardianEmail] = useState("");
  const [guardianOk, setGuardianOk] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setError("That sign-in link is missing.");
      return;
    }
    let flight = magicFlights.get(token);
    if (!flight) {
      flight = api<{ token?: string; needsProfile?: boolean; email?: string }>("/api/auth/magic/consume", { body: { token } });
      magicFlights.set(token, flight);
    }
    let cancel = false;
    flight
      .then(async (data) => {
        if (cancel) return;
        if (data.needsProfile && data.email) {
          setNeeds({ email: data.email });
          return;
        }
        if (data.token) {
          await applyToken(data.token);
          navigate("/home");
        }
      })
      .catch((err) => {
        if (!cancel) setError(messageOf(err));
      });
    return () => {
      cancel = true;
    };
  }, [token, applyToken, navigate]);

  async function finish(event: FormEvent) {
    event.preventDefault();
    try {
      const data = await api<{ token: string }>("/api/auth/magic/finish", {
        body: { token, firstName, lastName, name: `${firstName} ${lastName}`.trim(), phone, role, password, dateOfBirth: dob, ageConfirmed: adultOk, guardianName, guardianEmail, guardianConsent: guardianOk },
      });
      await applyToken(data.token);
      navigate("/home");
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card stack">
        <BrandLockup size={36} />
        <h1>{needs ? "Finish your profile" : "Signing you in"}</h1>
        {needs && (
          <form className="stack" onSubmit={finish}>
            <p className="muted">{needs.email}</p>
            <div className="role-pick">
              <button type="button" className={role === "parent" ? "on" : ""} onClick={() => setRole("parent")}>Member</button>
              <button type="button" className={role === "sitter" ? "on" : ""} onClick={() => setRole("sitter")}>Service pro</button>
            </div>
            <PersonNameFields firstName={firstName} lastName={lastName} onFirstName={setFirstName} onLastName={setLastName} />
            <PhoneField value={phone} onChange={setPhone} />
            <AgeFields role={role} dob={dob} setDob={setDob} adultOk={adultOk} setAdultOk={setAdultOk} guardianName={guardianName} setGuardianName={setGuardianName} guardianEmail={guardianEmail} setGuardianEmail={setGuardianEmail} guardianOk={guardianOk} setGuardianOk={setGuardianOk} />
            <label className="field"><span>Password, optional</span><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
            <button className="btn btn-primary">Continue</button>
          </form>
        )}
        <ErrorNote error={error} />
      </div>
    </div>
  );
}

export function GoogleDone() {
  useTitle("Google");
  const { applyToken } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const token = hash.get("token");
    const message = hash.get("error");
    if (message) {
      setError(message);
      return;
    }
    if (!token) {
      setError("Google didn't return a session.");
      return;
    }
    applyToken(token).then(() => navigate("/home")).catch((err) => setError(messageOf(err)));
  }, [applyToken, navigate]);
  return (
    <div className="auth-wrap">
      <div className="auth-card stack">
        <BrandLockup size={36} />
        <h1>Google</h1>
        <ErrorNote error={error} />
        {!error && <p className="muted">Finishing sign-in…</p>}
      </div>
    </div>
  );
}

type InviteInfo = {
  clubId: string;
  clubName: string;
  role: Role;
  inviterName: string;
  expired: boolean;
  revoked?: boolean;
  invitedName: string | null;
  memberCount?: number;
  providerCount?: number;
  kind?: "friends" | "business" | "agents";
  area?: string | null;
  city?: string | null;
  businessName?: string | null;
  joinPolicy?: "auto" | "approval";
  code?: string | null;
  service?: string | null;
  serviceName?: string | null;
  ageGate?: boolean;
  note?: string | null;
};

export function InviteAccept() {
  useTitle("Invitation");
  const { token = "" } = useParams();
  const { user, applyToken, signIn } = useAuth();
  const navigate = useNavigate();
  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"login" | "signup">("signup");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [brokerage, setBrokerage] = useState("");
  const [license, setLicense] = useState("");
  const [phone, setPhone] = useState("");
  const [dob, setDob] = useState("");
  const [adultOk, setAdultOk] = useState(false);
  const [guardianName, setGuardianName] = useState("");
  const [guardianEmail, setGuardianEmail] = useState("");
  const [guardianOk, setGuardianOk] = useState(false);

  useEffect(() => {
    api<InviteInfo>(`/api/invites/${token}`)
      .then((data) => {
        setInvite(data);
        if (data.invitedName) {
          const split = splitPersonName(data.invitedName);
          setFirstName(split.firstName);
          setLastName(split.lastName);
        }
      })
      .catch((err) => setError(messageOf(err)));
  }, [token]);

  async function accept() {
    const data = await api<{ clubId: string; pending?: boolean }>(`/api/invites/${token}/accept`, {
      method: "POST",
      body: invite?.kind === "agents" ? { brokerage, license, phone } : {},
    });
    if (data.pending) {
      navigate("/home");
      return;
    }
    navigate(`/clubs/${data.clubId}`);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      if (!user) {
        if (mode === "login") await signIn(email, password);
        else {
          const data = await api<{ token: string }>("/api/auth/register", {
            body: {
              firstName,
              lastName,
              name: `${firstName} ${lastName}`.trim(),
              email,
              phone,
              password,
              role: invite?.role,
              category: invite?.role === "sitter" ? invite.service : undefined,
              dateOfBirth: dob,
              ageConfirmed: adultOk,
              guardianName,
              guardianEmail,
              guardianConsent: guardianOk,
            },
          });
          await applyToken(data.token);
        }
      }
      await accept();
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card stack" data-testid="invite-preview">
        <BrandLockup size={36} />
        <h1>{invite ? invite.clubName : "Invitation"}</h1>
        {invite && (
          <>
            <AreaBadge area={invite.area || invite.city} />
            <p className="tagline">
              {invite.role === "sitter"
                ? `You've been invited as a trusted pro to ${invite.clubName} by ${invite.inviterName}.`
                : `${invite.inviterName} invited you.`}
            </p>
            {invite.serviceName && <p>Trade: {invite.serviceName}</p>}
            {invite.note && <p className="notice">{invite.inviterName}: {invite.note}</p>}
            <p className="invite-stats">{invite.memberCount ?? 0} {(invite.memberCount ?? 0) === 1 ? "member" : "members"} · {invite.providerCount ?? 0} {(invite.providerCount ?? 0) === 1 ? "trusted pro" : "trusted pros"}</p>
            {invite.businessName && <p className="notice">Recommended by {invite.businessName}</p>}
            <p className="small muted">
              {invite.joinPolicy === "approval" ? "The owner approves each request." : "Anyone with this link joins when they accept."}
            </p>
          </>
        )}
        {(invite?.expired || invite?.revoked) && <p className="error">This invite is no longer active. Ask for a new link.</p>}
        {invite && !invite.expired && !invite.revoked && (
          <form className="stack" onSubmit={submit}>
            {!user && (
              <>
                <div className="role-pick">
                  <button type="button" className={mode === "signup" ? "on" : ""} onClick={() => setMode("signup")}>Create account</button>
                  <button type="button" className={mode === "login" ? "on" : ""} onClick={() => setMode("login")}>I have an account</button>
                </div>
                {mode === "signup" && (
                  <>
                    <PersonNameFields firstName={firstName} lastName={lastName} onFirstName={setFirstName} onLastName={setLastName} />
                    <PhoneField value={phone} onChange={setPhone} />
                  </>
                )}
                {mode === "signup" && (
                  <AgeFields
                    role={invite?.role === "sitter" ? "sitter" : "parent"}
                    dob={dob}
                    setDob={setDob}
                    adultOk={adultOk}
                    setAdultOk={setAdultOk}
                    guardianName={guardianName}
                    setGuardianName={setGuardianName}
                    guardianEmail={guardianEmail}
                    setGuardianEmail={setGuardianEmail}
                    guardianOk={guardianOk}
                    setGuardianOk={setGuardianOk}
                  />
                )}
                {mode === "signup" && invite?.kind === "agents" && (
                  <>
                    <label className="field"><span>Brokerage</span><input value={brokerage} onChange={(event) => setBrokerage(event.target.value)} /></label>
                    <label className="field"><span>License number</span><input value={license} onChange={(event) => setLicense(event.target.value)} /></label>
                  </>
                )}
                <label className="field"><span>Email</span><input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
                <label className="field"><span>Password</span><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} required /></label>
              </>
            )}
            <button className="btn btn-primary btn-block">{invite.role === "sitter" ? "Join as a pro" : invite.joinPolicy === "approval" ? "Request to join" : "Join"}</button>
          </form>
        )}
        <ErrorNote error={error} />
        <PrivacyPromise variant="compact" />
      </div>
    </div>
  );
}

export function StartPage() {
  useTitle("Your circle");
  const { user } = useAuth();
  const navigate = useNavigate();
  const member = user?.role !== "sitter";
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const data = await api<{ token: string }>(`/api/invites/lookup/${encodeURIComponent(code.trim())}`);
      navigate(`/invite/${data.token}`);
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <div className="stack-lg">
      <header className="page-head">
        <h1>{member ? "Join a circle, or start one" : "Join a circle"}</h1>
        <p className="muted">A circle is your people — neighbors, school, church, friends, or family — passing along the helpers they trust. You can be in as many circles as you have in real life.</p>
      </header>
      <form className="stack" onSubmit={submit}>
        <label className="field"><span>Invite code</span><input value={code} onChange={(event) => setCode(event.target.value)} placeholder="NOBLE" required /></label>
        <button className="btn btn-primary btn-block">Join with a code</button>
      </form>
      {member && <Link className="btn btn-clay btn-block" to="/clubs/new">Start a circle</Link>}
      <ErrorNote error={error} />
    </div>
  );
}

export function SharePage() {
  const { token = "" } = useParams();
  const [data, setData] = useState<{ clubName: string; businessName: string | null; sharedBy: string; providers: { id: string; name: string; hourlyRateCents: number | null; pricingMode?: string | null; priceMinCents?: number | null; priceMaxCents?: number | null; estimateNote?: string | null; recommendedBy: string; areaLine?: string | null }[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useTitle(data?.clubName || "Trusted pros");
  useEffect(() => {
    api<NonNullable<typeof data>>(`/api/shares/${token}`).then(setData).catch((err) => setError(messageOf(err)));
  }, [token]);
  return (
    <div className="auth-wrap">
      <div className="auth-card stack">
        <BrandLockup size={36} />
        <h1>{data?.businessName || data?.clubName || "Trusted pros"}</h1>
        {data && <p className="tagline">{data.sharedBy} shared these pros.</p>}
        {data?.providers.map((pro) => (
          <article key={pro.id} className="card" style={{ padding: 14 }}>
            <strong>{pro.name}</strong>
            <p className="small"><PriceTag person={pro} /></p>
            <p className="small">Recommended by {pro.recommendedBy}</p>
            {pro.areaLine && <p className="small">{pro.areaLine}</p>}
          </article>
        ))}
        <Link className="btn btn-primary btn-block" to="/signup?intent=client">Book with an account</Link>
        <ErrorNote error={error} />
      </div>
    </div>
  );
}
