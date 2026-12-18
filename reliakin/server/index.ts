import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import { brand } from "../shared/brand.ts";
import { categoryBySlug } from "../shared/catalog.ts";
import { changed, get, all, run, uid, now, migrate } from "./db.ts";
import { seed } from "./seed.ts";
import { syncCatalog } from "./catalog.ts";
import { appleReady } from "./apple.ts";
import { backgroundCheckMode } from "./checks.ts";
import { mailerMode, sendMail } from "./mail.ts";
import { platform } from "./platform.ts";
import { saveDataUrl } from "./uploads.ts";
import {
  authorizeBooking,
  cancellationEffect,
  captureHold,
  chargeBooking,
  feePercent,
  feePercentFor,
  paymentsMode,
  recordPayment,
  splitAmount,
  voidOrRefund,
} from "./payments.ts";
import {
  HttpError,
  type UserRow,
  type BookingRow,
  agentBusinessIds,
  assertCanProvide,
  assertDate,
  assertTime,
  authBody,
  bookingDto,
  businessInviteMessage,
  checkPassword,
  childDto,
  childrenOf,
  clubsFor,
  hashPassword,
  insertBooking,
  isAdmin,
  isMember,
  isProvider,
  loadBooking,
  loadBookings,
  normalizeEmail,
  notify,
  offersCategory,
  privateClub,
  servicesOf,
  trustFor,
  notifyClub,
  optionalText,
  parseJob,
  publicOrigin,
  requiredText,
  sampleInvite,
  sharedClubIds,
  userByEmail,
  userById,
  userDto,
  weekdayOf,
} from "./lib.ts";

migrate();
seed();
syncCatalog();

const app = express();
app.use(cors({ origin: true, allowedHeaders: ["Content-Type", "Authorization"] }));
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: false }));

type Authed = Request & { user: UserRow; token: string };

function me(req: Request) {
  return (req as Authed).user;
}

function bodyOf(req: Request): Record<string, unknown> {
  if (req.body && typeof req.body === "object" && !Array.isArray(req.body)) {
    return req.body as Record<string, unknown>;
  }
  return {};
}

function h(fn: (req: Request, res: Response) => Promise<unknown> | unknown) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.header("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) {
    res.status(401).json({ error: "Sign in required." });
    return;
  }
  const session = get<{ user_id: string; expires_at: string }>(
    "SELECT user_id, expires_at FROM sessions WHERE token = ?",
    [token],
  );
  if (!session || session.expires_at < now()) {
    res.status(401).json({ error: "Your session expired. Sign in again." });
    return;
  }
  const user = userById(session.user_id);
  if (!user || user.deleted_at) {
    res.status(401).json({ error: "Sign in required." });
    return;
  }
  (req as Authed).user = user;
  (req as Authed).token = token;
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (res.headersSent) return;
    if (me(req).role !== "admin") {
      res.status(403).json({ error: "Admin only." });
      return;
    }
    next();
  });
}

function assertEmail(value: unknown) {
  const email = normalizeEmail(value);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Enter a valid email.");
  return email;
}

function dollars(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

function presentBooking(user: UserRow, id: string) {
  const booking = loadBooking(id);
  if (!booking) throw new HttpError(404, "That job doesn't exist.");
  const dto = bookingDto(booking, user);
  if (!dto) throw new HttpError(403, "You can't open that job.");
  return dto;
}

function googleReady() {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}

function publishableKey() {
  const key = process.env.STRIPE_PUBLISHABLE_KEY?.trim() || "";
  if (!key || key.startsWith("pk_live")) return null;
  return key;
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, name: brand.name, tagline: brand.tagline, payments: paymentsMode() });
});

app.get("/api/auth/config", (_req, res) => {
  res.json({
    googleConfigured: googleReady(),
    paymentsMode: paymentsMode(),
    apple: appleReady() ? "on" : "off",
    mailer: mailerMode(),
    backgroundCheck: backgroundCheckMode(),
    stripePublishableKey: publishableKey(),
    domain: brand.domain,
  });
});

app.post("/api/auth/register", h((req, res) => {
  const body = bodyOf(req);
  const email = assertEmail(body.email);
  const name = requiredText(body.name, "Name", 80);
  const password = String(body.password ?? "");
  const role = body.role === "sitter" ? "sitter" : body.role === "parent" ? "parent" : "";
  if (!role) throw new HttpError(400, "Choose Parent or Sitter.");
  if (password.length < 8) throw new HttpError(400, "Use at least 8 characters for the password.");
  if (userByEmail(email)) throw new HttpError(409, "That email already has an account.");
  const listed = Array.isArray(body.categories) ? body.categories.map(String) : [];
  const category = String(body.category || listed[0] || (role === "sitter" ? brand.firstCategory : ""));
  const categories = role === "sitter" ? [...new Set(listed.length ? listed : [category])] : [];
  const ageConfirmed = body.ageConfirmed === true ? 1 : 0;
  if (role === "sitter" && categories.some((slug) => categoryBySlug(slug)?.ageGate) && !ageConfirmed) {
    throw new HttpError(400, "Babysitting providers confirm they are 18 or older.");
  }
  const id = uid("usr");
  const ts = now();
  run(
    `INSERT INTO users (id, email, password_hash, role, name, auth_provider, age_confirmed, created_at)
     VALUES (?, ?, ?, ?, ?, 'email', ?, ?)`,
    [id, email, hashPassword(password), role, name, ageConfirmed, ts],
  );
  if (role === "sitter") {
    for (const slug of categories) {
      if (!categoryBySlug(slug)) continue;
      run(
        `INSERT INTO provider_services (id, user_id, category, active, created_at) VALUES (?, ?, ?, 1, ?)`,
        [uid("svc"), id, slug, ts],
      );
    }
    const businessName = optionalText(body.businessName, 80) || null;
    const license = optionalText(body.license, 160) || null;
    const phone = optionalText(body.phone, 40) || null;
    const city = optionalText(body.city, 60) || null;
    const rateRaw = body.hourlyRateCents;
    const rate = rateRaw === undefined || rateRaw === null || rateRaw === "" ? null : Number(rateRaw);
    if (rate !== null && (!Number.isInteger(rate) || rate < 100)) {
      throw new HttpError(400, "Enter an hourly rate of at least $1.");
    }
    let stripe = optionalText(body.stripeAccountId, 40) || null;
    if (body.payout === "test" || stripe === "test") stripe = `acct_mock_${id.replace(/^usr_/, "").slice(0, 18)}`;
    if (stripe && !/^acct_[A-Za-z0-9]+$/.test(stripe)) {
      throw new HttpError(400, "A Stripe Connect account id starts with acct_.");
    }
    run(
      `UPDATE users SET business_name = ?, license_text = ?, phone = ?, city = ?, hourly_rate_cents = ?, stripe_account_id = ?
       WHERE id = ?`,
      [businessName, license, phone, city, rate, stripe, id],
    );
  } else if (optionalText(body.brokerage, 80) || optionalText(body.license, 160) || optionalText(body.phone, 40)) {
    run("UPDATE users SET brokerage = ?, license_text = ?, phone = ? WHERE id = ?", [
      optionalText(body.brokerage, 80) || null,
      optionalText(body.license, 160) || null,
      optionalText(body.phone, 40) || null,
      id,
    ]);
  }
  const user = userById(id)!;
  res.status(201).json(authBody(user));
}));

app.post("/api/auth/login", h((req, res) => {
  const body = bodyOf(req);
  const email = normalizeEmail(body.email);
  const password = String(body.password ?? "");
  const user = userByEmail(email);
  if (!user || user.deleted_at || !checkPassword(password, user.password_hash)) {
    throw new HttpError(401, "Email or password doesn't match.");
  }
  res.json(authBody(user));
}));

app.post("/api/auth/logout", requireAuth, (req, res) => {
  run("DELETE FROM sessions WHERE token = ?", [(req as Authed).token]);
  res.json({ ok: true });
});

app.post("/api/auth/magic", h(async (req, res) => {
  const email = assertEmail(bodyOf(req).email);
  const token = randomBytes(24).toString("hex");
  const expires = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  run("DELETE FROM magic_links WHERE email = ?", [email]);
  run("INSERT INTO magic_links (token, email, expires_at) VALUES (?, ?, ?)", [token, email, expires]);
  const previewUrl = `${publicOrigin()}/magic?token=${token}`;
  await sendMail({
    to: email,
    subject: `Sign in to ${brand.name}`,
    text: `Open this link within 30 minutes to sign in:\n\n${previewUrl}\n`,
  });
  const preview = mailerMode() === "console" && process.env.MAGIC_LINK_PREVIEW !== "false";
  res.json({
    delivery: preview ? "preview" : mailerMode(),
    message: preview
      ? "Email delivery isn't configured. Open the sign-in link below. It expires in 30 minutes."
      : "Check your email for a sign-in link. It expires in 30 minutes.",
    previewUrl: preview ? previewUrl : null,
    token: preview ? token : null,
  });
}));

app.post("/api/auth/magic/consume", h((req, res) => {
  const token = requiredText(bodyOf(req).token, "Link", 200);
  const link = get<{ email: string; expires_at: string }>("SELECT email, expires_at FROM magic_links WHERE token = ?", [
    token,
  ]);
  if (!link || link.expires_at < now()) throw new HttpError(400, "That sign-in link expired. Request a new one.");
  const user = userByEmail(link.email);
  if (!user) {
    res.json({ needsProfile: true, email: link.email });
    return;
  }
  run("DELETE FROM magic_links WHERE token = ?", [token]);
  res.json(authBody(user));
}));

app.post("/api/auth/magic/finish", h((req, res) => {
  const body = bodyOf(req);
  const token = requiredText(body.token, "Link", 200);
  const link = get<{ email: string; expires_at: string }>("SELECT email, expires_at FROM magic_links WHERE token = ?", [
    token,
  ]);
  if (!link || link.expires_at < now()) throw new HttpError(400, "That sign-in link expired. Request a new one.");
  if (userByEmail(link.email)) throw new HttpError(409, "That email already has an account. Open the link again to sign in.");
  const name = requiredText(body.name, "Name", 80);
  const role = body.role === "sitter" ? "sitter" : body.role === "parent" ? "parent" : "";
  if (!role) throw new HttpError(400, "Choose Parent or Sitter.");
  const password = String(body.password ?? "");
  if (password && password.length < 8) throw new HttpError(400, "Use at least 8 characters for the password.");
  const id = uid("usr");
  run(
    `INSERT INTO users (id, email, password_hash, role, name, auth_provider, created_at)
     VALUES (?, ?, ?, ?, ?, 'email', ?)`,
    [id, link.email, password ? hashPassword(password) : null, role, name, now()],
  );
  run("DELETE FROM magic_links WHERE token = ?", [token]);
  res.status(201).json(authBody(userById(id)!));
}));

app.get("/api/auth/google", h((req, res) => {
  if (!googleReady()) throw new HttpError(400, "Google sign-in isn't configured. Use the demo button or email.");
  const role = req.query.role === "sitter" ? "sitter" : "parent";
  const state = randomBytes(16).toString("hex");
  run("DELETE FROM oauth_states WHERE created_at < ?", [new Date(Date.now() - 15 * 60 * 1000).toISOString()]);
  run("INSERT INTO oauth_states (state, role, created_at) VALUES (?, ?, ?)", [state, role, now()]);
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID!.trim());
  url.searchParams.set("redirect_uri", `${publicOrigin()}/api/auth/google/callback`);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", state);
  res.redirect(url.toString());
}));

app.get("/api/auth/google/callback", h(async (req, res) => {
  const fail = (message: string) => {
    res.redirect(`${publicOrigin()}/auth/google#error=${encodeURIComponent(message)}`);
  };
  try {
    if (!googleReady()) return fail("Google sign-in isn't configured.");
    const code = String(req.query.code ?? "");
    const state = String(req.query.state ?? "");
    const saved = get<{ role: string }>("SELECT role FROM oauth_states WHERE state = ?", [state]);
    run("DELETE FROM oauth_states WHERE state = ?", [state]);
    if (!saved || !code) return fail("Google sign-in didn't complete. Try again.");
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
        client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
        redirect_uri: `${publicOrigin()}/api/auth/google/callback`,
        grant_type: "authorization_code",
      }),
    });
    const tokenJson = (await tokenRes.json()) as { access_token?: string; error?: string };
    if (!tokenRes.ok || !tokenJson.access_token) return fail("Google didn't return a sign-in token.");
    const profileRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const profile = (await profileRes.json()) as { email?: string; name?: string };
    if (!profile.email) return fail("Google didn't share an email address.");
    const email = normalizeEmail(profile.email);
    let user = userByEmail(email);
    if (!user) {
      const role = saved.role === "sitter" ? "sitter" : "parent";
      const id = uid("usr");
      run(
        `INSERT INTO users (id, email, role, name, auth_provider, created_at) VALUES (?, ?, ?, ?, 'google', ?)`,
        [id, email, role, profile.name || email.split("@")[0], now()],
      );
      user = userById(id)!;
    }
    const session = authBody(user);
    res.redirect(`${publicOrigin()}/auth/google#token=${session.token}`);
  } catch (error) {
    console.error(error);
    fail("Google sign-in failed.");
  }
}));

app.post("/api/auth/google/demo", h((_req, res) => {
  const user = userByEmail("maya@ocala.example");
  if (!user) throw new HttpError(500, "The demo Google account is missing.");
  res.json({
    ...authBody(user),
    demo: true,
    message: `Demo Google sign-in as ${user.name}. Real Google OAuth runs when GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set.`,
  });
}));

app.post("/api/auth/apple", (_req, res) => {
  if (!appleReady()) {
    res.status(400).json({
      configured: false,
      error: "Sign in with Apple is off until APPLE_CLIENT_ID, APPLE_TEAM_ID, APPLE_KEY_ID, and APPLE_PRIVATE_KEY are set.",
    });
    return;
  }
  res.status(400).json({
    configured: true,
    error: "Start Sign in with Apple from the button. It uses Apple's redirect.",
  });
});

app.get("/api/me", requireAuth, (req, res) => {
  const user = me(req);
  const reviews = all<{
    id: string;
    stars: number;
    body: string;
    created_at: string;
    author_name: string;
    author_role: string;
  }>(
    `SELECT r.id, r.stars, r.body, r.created_at, u.name AS author_name, u.role AS author_role
     FROM reviews r JOIN users u ON u.id = r.author_id
     WHERE r.subject_id = ? ORDER BY r.created_at DESC`,
    [user.id],
  ).map((row) => ({
    id: row.id,
    stars: row.stars,
    body: row.body,
    createdAt: row.created_at,
    authorName: row.author_name,
    authorRole: row.author_role,
  }));
  res.json({
    user: userDto(user, "self"),
    children: user.role === "parent" ? childrenOf(user.id) : [],
    reviews,
  });
});

app.post("/api/me/onboarding", requireAuth, h((req, res) => {
  const user = me(req);
  const seen = bodyOf(req).seen !== false;
  run("UPDATE users SET onboarding_seen = ? WHERE id = ?", [seen ? 1 : 0, user.id]);
  res.json({ user: userDto(userById(user.id)!, "self") });
}));

app.patch("/api/me", requireAuth, h(async (req, res) => {
  const user = me(req);
  const body = bodyOf(req);
  const sets: string[] = [];
  const params: unknown[] = [];
  const set = (column: string, value: unknown) => {
    sets.push(`${column} = ?`);
    params.push(value);
  };
  if ("name" in body) set("name", requiredText(body.name, "Name", 80));
  if ("phone" in body) set("phone", optionalText(body.phone, 40) || null);
  if ("address" in body) set("address", optionalText(body.address, 120) || null);
  if ("city" in body) set("city", optionalText(body.city, 60) || null);
  if ("state" in body) set("state", optionalText(body.state, 40) || null);
  if ("zip" in body) set("zip", optionalText(body.zip, 12) || null);
    if ("household" in body) set("household", optionalText(body.household, 40) || null);
    if ("brokerage" in body) set("brokerage", optionalText(body.brokerage, 80) || null);
    if ("license" in body) set("license_text", optionalText(body.license, 160) || null);
  if ("photoUrl" in body) {
    if (body.photoUrl === null || body.photoUrl === "") set("photo_url", null);
    else {
      const photo = String(body.photoUrl);
      if (photo.startsWith("data:image/")) {
        try {
          set("photo_url", await saveDataUrl(photo));
        } catch (error) {
          throw new HttpError(400, error instanceof Error ? error.message : "That photo could not be saved.");
        }
      } else if (photo.startsWith("/api/uploads/") || photo.startsWith("https://")) {
        set("photo_url", photo.slice(0, 300));
      } else {
        throw new HttpError(400, "Use a photo from this device.");
      }
    }
  }
  if (user.role === "sitter") {
    if ("bio" in body) set("bio", optionalText(body.bio, 600) || null);
    if ("age" in body) {
      const age = body.age === null || body.age === "" ? null : Number(body.age);
      if (age !== null && (!Number.isInteger(age) || age < 16 || age > 90)) {
        throw new HttpError(400, "Enter an age between 16 and 90.");
      }
      set("age", age);
    }
    if ("hourlyRateCents" in body) {
      const rate = Number(body.hourlyRateCents);
      if (!Number.isInteger(rate) || rate < 100) throw new HttpError(400, "Enter an hourly rate of at least $1.");
      set("hourly_rate_cents", rate);
    }
    if ("maxKids" in body) {
      const max = Number(body.maxKids);
      if (!Number.isInteger(max) || max < 1 || max > 8) throw new HttpError(400, "Max kids should be from 1 to 8.");
      set("max_kids", max);
    }
    const flag = (value: unknown) => (value === true || value === 1 || value === "1" ? 1 : 0);
    if ("cpr" in body) set("cpr_certified", flag(body.cpr));
    if ("firstAid" in body) set("first_aid", flag(body.firstAid));
    if ("transportation" in body) set("own_transportation", flag(body.transportation));
    if ("pets" in body) set("ok_with_pets", flag(body.pets));
    if ("stripeAccountId" in body) {
      const account = optionalText(body.stripeAccountId, 40);
      if (account && !/^acct_[A-Za-z0-9]+$/.test(account)) {
        throw new HttpError(400, "A Stripe Connect account id starts with acct_.");
      }
      set("stripe_account_id", account || null);
    }
  }
  if (sets.length) {
    params.push(user.id);
    run(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`, params);
  }
  res.json({ user: userDto(userById(user.id)!, "self") });
}));

app.get("/api/children", requireAuth, (req, res) => {
  if (me(req).role !== "parent") {
    res.json({ children: [] });
    return;
  }
  res.json({ children: childrenOf(me(req).id) });
});

app.post("/api/children", requireAuth, h((req, res) => {
  const user = me(req);
  if (user.role !== "parent") throw new HttpError(403, "Only parents add kids.");
  const body = bodyOf(req);
  const name = requiredText(body.name, "Name", 80);
  const age = body.age === null || body.age === "" || body.age === undefined ? null : Number(body.age);
  if (age !== null && (!Number.isInteger(age) || age < 0 || age > 18)) throw new HttpError(400, "Age should be 0 to 18.");
  const bedtime = optionalText(body.bedtime, 5);
  if (bedtime) assertTime(bedtime);
  const id = uid("child");
  run(
    `INSERT INTO children (id, parent_id, name, age, allergies, medications, notes, bedtime)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, user.id, name, age, optionalText(body.allergies, 200), optionalText(body.medications, 200), optionalText(body.notes, 400), bedtime],
  );
  res.status(201).json({ child: childDto(get("SELECT * FROM children WHERE id = ?", [id])!) });
}));

app.patch("/api/children/:id", requireAuth, h((req, res) => {
  const user = me(req);
  const existing = get<{ id: string; parent_id: string }>("SELECT id, parent_id FROM children WHERE id = ?", [req.params.id]);
  if (!existing || existing.parent_id !== user.id) throw new HttpError(404, "That child isn't on your profile.");
  const body = bodyOf(req);
  const name = requiredText(body.name, "Name", 80);
  const age = body.age === null || body.age === "" || body.age === undefined ? null : Number(body.age);
  if (age !== null && (!Number.isInteger(age) || age < 0 || age > 18)) throw new HttpError(400, "Age should be 0 to 18.");
  const bedtime = optionalText(body.bedtime, 5);
  if (bedtime) assertTime(bedtime);
  run(
    `UPDATE children SET name = ?, age = ?, allergies = ?, medications = ?, notes = ?, bedtime = ? WHERE id = ?`,
    [name, age, optionalText(body.allergies, 200), optionalText(body.medications, 200), optionalText(body.notes, 400), bedtime, existing.id],
  );
  res.json({ child: childDto(get("SELECT * FROM children WHERE id = ?", [existing.id])!) });
}));

app.delete("/api/children/:id", requireAuth, (req, res) => {
  const result = run("DELETE FROM children WHERE id = ? AND parent_id = ?", [req.params.id, me(req).id]);
  if (!changed(result)) {
    res.status(404).json({ error: "That child isn't on your profile." });
    return;
  }
  res.json({ ok: true });
});

app.get("/api/categories", (_req, res) => {
  const categories = all<{
    slug: string;
    name: string;
    active: number;
    client_noun: string;
    provider_noun: string;
    rate_label: string;
    age_gate: number;
    summary: string;
    fields_json: string;
  }>(
    `SELECT slug, name, active, client_noun, provider_noun, rate_label, age_gate, summary, fields_json
     FROM service_categories ORDER BY sort_order`,
  ).map((row) => ({
    slug: row.slug,
    name: row.name,
    active: row.active === 1,
    clientNoun: row.client_noun,
    providerNoun: row.provider_noun,
    rateLabel: row.rate_label,
    ageGate: row.age_gate === 1,
    summary: row.summary,
    fields: JSON.parse(row.fields_json || "[]"),
  }));
  res.json({ categories });
});

app.get("/api/home", requireAuth, (req, res) => {
  const user = me(req);
  const bookings = loadBookings("b.parent_id = ? OR b.provider_id = ?", [user.id, user.id])
    .map((row) => bookingDto(row, user))
    .filter((row) => row !== null);
  const offerings =
    user.role === "sitter"
      ? loadBookings(
          `b.status = 'requested' AND (
             b.provider_id = ?
             OR (b.provider_id IS NULL AND b.kind = 'open_post' AND b.club_id IN (
               SELECT club_id FROM club_providers WHERE provider_id = ?
             ))
           )`,
          [user.id, user.id],
        )
          .map((row) => bookingDto(row, user))
          .filter((row) => row !== null)
      : [];
  const activity = all<{ id: string; message: string; href: string | null; createdAt: string }>(
    "SELECT id, message, href, created_at AS createdAt FROM activity WHERE user_id = ? ORDER BY created_at DESC LIMIT 12",
    [user.id],
  );
  res.json({
    user: userDto(user, "self"),
    children: user.role === "parent" ? childrenOf(user.id) : [],
    clubs: clubsFor(user),
    bookings,
    offerings,
    activity,
  });
});

app.get("/api/clubs", requireAuth, (req, res) => {
  res.json({ clubs: clubsFor(me(req)) });
});

app.post("/api/clubs", requireAuth, h((req, res) => {
  const user = me(req);
  if (user.role !== "parent") throw new HttpError(403, "Parents start clubs.");
  const body = bodyOf(req);
  const name = requiredText(body.name, "Club name", 80);
  const description = optionalText(body.description, 280);
  const requested = optionalText(body.category, 40) || brand.firstCategory;
  const category = get<{ active: number }>("SELECT active FROM service_categories WHERE slug = ?", [requested]);
  if (!category || category.active !== 1) {
    throw new HttpError(400, "Pick a service that's live.");
  }
  const id = uid("club");
  const ts = now();
  run("INSERT INTO clubs (id, name, description, category, city, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)", [
    id,
    name,
    description,
    requested,
    user.city,
    user.id,
    ts,
  ]);
  run("INSERT INTO club_members (id, club_id, user_id, is_admin, created_at) VALUES (?, ?, ?, 1, ?)", [
    uid("mem"),
    id,
    user.id,
    ts,
  ]);
  res.status(201).json({ club: clubsFor(user).find((club) => club.id === id) });
}));

function loadClub(id: string) {
  const club = get<{
    id: string;
    name: string;
    description: string | null;
    category: string;
    city: string | null;
    created_by: string;
    created_at: string;
    kind: string | null;
    join_policy: string | null;
    invite_policy: string | null;
    business_name: string | null;
    parent_club_id: string | null;
  }>("SELECT * FROM clubs WHERE id = ?", [id]);
  if (!club) throw new HttpError(404, "That club doesn't exist.");
  return club;
}

function isBusinessClub(club: { kind: string | null }) {
  return club.kind === "business";
}

function canInvite(user: UserRow, club: { id: string; invite_policy: string | null }) {
  if (user.role !== "parent" || !isMember(user.id, club.id)) return false;
  if (club.invite_policy === "owners" && !isAdmin(user.id, club.id)) return false;
  return true;
}

function inviteCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(8);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

function emailsIn(text: string) {
  const found = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? [];
  return [...new Set(found.map((email) => email.toLowerCase()))].slice(0, 100);
}

function assertClubViewer(user: UserRow, clubId: string) {
  if (user.role === "admin" || isMember(user.id, clubId) || isProvider(user.id, clubId)) return;
  if (agentBusinessIds(user.id).includes(clubId)) return;
  throw new HttpError(403, "That club is private.");
}

app.get("/api/clubs/:id", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  assertClubViewer(user, club.id);
  const category = get<{ name: string }>("SELECT name FROM service_categories WHERE slug = ?", [club.category]);
  const parentViewer = user.role === "parent" && isMember(user.id, club.id);
  const adminViewer = user.role === "admin" || isAdmin(user.id, club.id);
  const business = isBusinessClub(club);
  const agents = club.kind === "agents";
  const hiddenPeople = privateClub(club.kind) && !adminViewer;
  const members = hiddenPeople
    ? []
    : all<{
        id: string;
        name: string;
        photo_url: string | null;
        city: string | null;
        is_admin: number;
        referrer_id: string | null;
        referrer_name: string | null;
      }>(
        `SELECT u.id, u.name, u.photo_url, u.city, cm.is_admin, cm.referrer_id, ref.name AS referrer_name
         FROM club_members cm
         JOIN users u ON u.id = cm.user_id
         LEFT JOIN users ref ON ref.id = cm.referrer_id
         WHERE cm.club_id = ? ORDER BY cm.is_admin DESC, u.name`,
        [club.id],
      ).map((row) => ({
        id: row.id,
        name: row.name,
        photoUrl: row.photo_url,
        city: row.city,
        isAdmin: row.is_admin === 1,
        referredBy: row.referrer_id ? { id: row.referrer_id, name: row.referrer_name } : null,
      }));
  const providerSource = agents && club.parent_club_id ? loadClub(club.parent_club_id) : club;
  const recommendedBy = privateClub(providerSource.kind) ? providerSource.business_name || providerSource.name : null;
  const providers = all<{
    id: string;
    name: string;
    photo_url: string | null;
    hourly_rate_cents: number | null;
    note: string | null;
    added_by: string | null;
  }>(
    `SELECT u.id, u.name, u.photo_url, u.hourly_rate_cents, cp.note, cp.added_by
     FROM club_providers cp JOIN users u ON u.id = cp.provider_id
     WHERE cp.club_id = ? ORDER BY u.name`,
    [providerSource.id],
  ).map((row) => ({
    id: row.id,
    name: row.name,
    photoUrl: row.photo_url,
    hourlyRateCents: row.hourly_rate_cents,
    note: parentViewer && !hiddenPeople ? row.note : null,
    addedByMe: row.added_by === user.id,
    recommendedBy,
  }));
  const posts = parentViewer && !privateClub(club.kind)
    ? all<{ id: string; body: string; created_at: string; author_id: string; name: string; photo_url: string | null }>(
        `SELECT p.id, p.body, p.created_at, p.author_id, u.name, u.photo_url
         FROM posts p JOIN users u ON u.id = p.author_id
         WHERE p.club_id = ? ORDER BY p.created_at DESC`,
        [club.id],
      ).map((row) => ({
        id: row.id,
        body: row.body,
        createdAt: row.created_at,
        author: { id: row.author_id, name: row.name, photoUrl: row.photo_url },
      }))
    : [];
  const invites = canInvite(user, club)
    ? all<{ token: string; code: string | null; intended_role: string; invited_name: string | null; expires_at: string }>(
        "SELECT token, code, intended_role, invited_name, expires_at FROM invites WHERE club_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY created_at DESC",
        [club.id, now()],
      ).map((row) => ({
        token: row.token,
        code: row.code,
        role: row.intended_role,
        invitedName: row.invited_name,
        expiresAt: row.expires_at,
        url: `${publicOrigin()}/invite/${row.token}`,
      }))
    : [];
  const requests = adminViewer
    ? all<{ id: string; user_id: string; name: string; email: string; created_at: string }>(
        `SELECT r.id, r.user_id, u.name, u.email, r.created_at
         FROM club_join_requests r JOIN users u ON u.id = r.user_id
         WHERE r.club_id = ? AND r.status = 'pending'
         ORDER BY r.created_at`,
        [club.id],
      ).map((row) => ({
        id: row.id,
        userId: row.user_id,
        name: row.name,
        email: row.email,
        createdAt: row.created_at,
      }))
    : [];
  res.json({
    club: {
      id: club.id,
      name: club.name,
      description: club.description ?? "",
      category: club.category,
      categoryName: category?.name ?? club.category,
      city: club.city,
      createdAt: club.created_at,
      kind: agents ? "agents" : business ? "business" : "friends",
      businessName: providerSource.business_name || club.business_name,
      parentClubId: club.parent_club_id,
      joinPolicy: club.join_policy === "approval" ? "approval" : "auto",
      invitePolicy: club.invite_policy === "owners" ? "owners" : "members",
    },
    viewer: parentViewer ? "parent" : "sitter",
    isAdmin: isAdmin(user.id, club.id),
    members,
    providers,
    posts,
    invites,
    requests,
    referrals:
      adminViewer && business
        ? all<{ id: string; name: string; n: number }>(
            `SELECT u.id, u.name, COUNT(*) AS n
             FROM club_members cm JOIN users u ON u.id = cm.referrer_id
             WHERE cm.club_id = ? AND cm.referrer_id IS NOT NULL
             GROUP BY u.id, u.name
             ORDER BY n DESC, u.name`,
            [club.id],
          ).map((row) => ({ agentId: row.id, name: row.name, count: row.n }))
        : [],
    agentGroups:
      adminViewer && business
        ? all<{ id: string; name: string; n: number }>(
            `SELECT c.id, c.name, (SELECT COUNT(*) FROM club_members m WHERE m.club_id = c.id) AS n
             FROM clubs c WHERE c.parent_club_id = ? AND c.kind = 'agents' ORDER BY c.name`,
            [club.id],
          ).map((row) => ({ id: row.id, name: row.name, memberCount: row.n }))
        : [],
  });
}));

app.post("/api/clubs/:id/posts", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  if (privateClub(club.kind)) throw new HttpError(403, "This club doesn't have a member feed.");
  if (user.role !== "parent" || !isMember(user.id, club.id)) {
    throw new HttpError(403, "Only parents in this club can post.");
  }
  const text = requiredText(bodyOf(req).body, "Post", 2000);
  const id = uid("post");
  run("INSERT INTO posts (id, club_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)", [
    id,
    club.id,
    user.id,
    text,
    now(),
  ]);
  notifyClub(club.id, `${user.name} posted in ${club.name}.`, `/clubs/${club.id}`, { except: user.id });
  res.status(201).json({ id });
}));

function clubJobs(user: UserRow, clubId: string) {
  assertClubViewer(user, clubId);
  const club = loadClub(clubId);
  const jobs = loadBookings("b.club_id = ? AND b.status NOT IN ('cancelled', 'declined')", [clubId])
    .map((row) => bookingDto(row, user))
    .filter((row) => row !== null);
  if (privateClub(club.kind) && user.role !== "admin" && !isAdmin(user.id, club.id)) {
    return jobs.filter((job) => job.parent.id === user.id || job.provider?.id === user.id);
  }
  return jobs;
}

app.get("/api/clubs/:id/board", requireAuth, h((req, res) => {
  res.json({ jobs: clubJobs(me(req), req.params.id) });
}));

app.get("/api/clubs/:id/schedule", requireAuth, h((req, res) => {
  res.json({ jobs: clubJobs(me(req), req.params.id) });
}));

app.post("/api/clubs/:id/jobs", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  if (user.role !== "parent" || !isMember(user.id, club.id)) {
    throw new HttpError(403, "Only parents in this club can post a job.");
  }
  const draft = parseJob(user, bodyOf(req), club.category);
  const id = insertBooking({
    clubId: club.id,
    category: club.category,
    parentId: user.id,
    providerId: null,
    kind: "open_post",
    draft,
  });
  const offered =
    club.category === brand.firstCategory
      ? `${user.name} is offering ${dollars(draft.total)} to watch ${draft.kidsCount} ${draft.kidsCount === 1 ? "child" : "children"} on ${draft.date}.`
      : `${user.name} posted a ${categoryBySlug(club.category)?.name ?? club.category} job for ${dollars(draft.total)} on ${draft.date}.`;
  notifyClub(club.id, offered, `/bookings/${id}`, { except: user.id, sitters: true });
  res.status(201).json({ booking: presentBooking(user, id) });
}));

function freshCode() {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = inviteCode();
    if (!get("SELECT 1 AS ok FROM invites WHERE code = ?", [code])) return code;
  }
  return inviteCode();
}

async function createInvite(input: {
  club: ReturnType<typeof loadClub>;
  user: UserRow;
  role: "parent" | "sitter";
  name: string | null;
  email: string | null;
  referrerId?: string | null;
}) {
  if (input.email) assertEmail(input.email);
  const token = randomBytes(9).toString("hex");
  const code = freshCode();
  const expires = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  const id = uid("inv");
  run(
    `INSERT INTO invites (id, club_id, token, code, email, invited_name, intended_role, created_by, referrer_id, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, input.club.id, token, code, input.email, input.name, input.role, input.user.id, input.referrerId ?? null, now(), expires],
  );
  const url = `${publicOrigin()}/invite/${token}`;
  const sampleMessage = privateClub(input.club.kind)
    ? businessInviteMessage(input.club.business_name || input.club.name, url)
    : sampleInvite(input.club.name, input.user.name, url, input.name);
  if (input.email) {
    await sendMail({
      to: input.email,
      subject: `You're invited to ${input.club.name}`,
      text: sampleMessage,
    });
  }
  return {
    id,
    token,
    code,
    url,
    role: input.role,
    sampleMessage,
    referrerId: input.referrerId ?? null,
    clubId: input.club.id,
  };
}

function loadInvite(tokenOrCode: string) {
  return get<{
    id: string;
    club_id: string;
    token: string;
    code: string | null;
    invited_name: string | null;
    intended_role: string;
    expires_at: string;
    revoked_at: string | null;
    created_by: string;
    referrer_id: string | null;
  }>(
    `SELECT id, club_id, token, code, invited_name, intended_role, expires_at, revoked_at, created_by, referrer_id
     FROM invites WHERE token = ? OR code = ?`,
    [tokenOrCode, tokenOrCode],
  );
}

app.post("/api/clubs/:id/invites", requireAuth, h(async (req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  if (!canInvite(user, club)) throw new HttpError(403, "You can't invite people to this club.");
  const body = bodyOf(req);
  const role = body.role === "sitter" ? "sitter" : "parent";
  if (privateClub(club.kind) && role === "sitter") {
    throw new HttpError(403, "The owner adds pros directly.");
  }
  const created = await createInvite({
    club,
    user,
    role,
    name: optionalText(body.name, 80) || null,
    email: optionalText(body.email, 120) || null,
  });
  res.status(201).json(created);
}));

app.post("/api/clubs/:id/invites/bulk", requireAuth, h(async (req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  if (!isAdmin(user.id, club.id) || !privateClub(club.kind)) {
    throw new HttpError(403, "The owner sends the bulk invite.");
  }
  const body = bodyOf(req);
  const text = String(body.csv ?? body.emails ?? "");
  const emails = emailsIn(text);
  if (!emails.length) throw new HttpError(400, "Add at least one email.");
  const invites = [];
  for (const email of emails) {
    invites.push(await createInvite({ club, user, role: "parent", name: null, email }));
  }
  res.status(201).json({ sent: invites.length, message: invites[0]?.sampleMessage ?? "", invites });
}));

app.post("/api/clubs/:id/invites/:token/revoke", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  if (!isAdmin(user.id, club.id)) throw new HttpError(403, "Only the owner can revoke an invite.");
  const result = run(
    "UPDATE invites SET revoked_at = ? WHERE club_id = ? AND (token = ? OR code = ?) AND revoked_at IS NULL",
    [now(), club.id, req.params.token, req.params.token],
  );
  if (!changed(result)) throw new HttpError(404, "That invite isn't active.");
  res.json({ ok: true });
}));

app.patch("/api/clubs/:id", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  if (!isAdmin(user.id, club.id)) throw new HttpError(403, "Only the owner can change club settings.");
  const body = bodyOf(req);
  const joinPolicy = body.joinPolicy === "approval" ? "approval" : body.joinPolicy === "auto" ? "auto" : null;
  const invitePolicy = body.invitePolicy === "owners" ? "owners" : body.invitePolicy === "members" ? "members" : null;
  if (joinPolicy) run("UPDATE clubs SET join_policy = ? WHERE id = ?", [joinPolicy, club.id]);
  if (invitePolicy) run("UPDATE clubs SET invite_policy = ? WHERE id = ?", [invitePolicy, club.id]);
  res.json({ ok: true, joinPolicy: joinPolicy ?? club.join_policy, invitePolicy: invitePolicy ?? club.invite_policy });
}));

app.post("/api/clubs/:id/requests/:requestId", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  if (!isAdmin(user.id, club.id)) throw new HttpError(403, "Only the owner can decide requests.");
  const request = get<{ id: string; user_id: string; status: string; invite_id: string | null }>(
    "SELECT id, user_id, status, invite_id FROM club_join_requests WHERE id = ? AND club_id = ?",
    [req.params.requestId, club.id],
  );
  if (!request || request.status !== "pending") throw new HttpError(404, "That request isn't waiting.");
  const approve = bodyOf(req).action !== "deny";
  run("UPDATE club_join_requests SET status = ?, decided_at = ?, decided_by = ? WHERE id = ?", [
    approve ? "approved" : "denied",
    now(),
    user.id,
    request.id,
  ]);
  if (approve && !isMember(request.user_id, club.id)) {
    const invite = request.invite_id
      ? get<{ referrer_id: string | null }>("SELECT referrer_id FROM invites WHERE id = ?", [request.invite_id])
      : null;
    run(
      "INSERT INTO club_members (id, club_id, user_id, is_admin, referrer_id, created_at) VALUES (?, ?, ?, 0, ?, ?)",
      [uid("mem"), club.id, request.user_id, invite?.referrer_id ?? null, now()],
    );
  }
  res.json({ ok: true, status: approve ? "approved" : "denied" });
}));

app.get("/api/invites/lookup/:code", (req, res) => {
  const invite = loadInvite(req.params.code);
  if (!invite) {
    res.status(404).json({ error: "That code doesn't match an invite." });
    return;
  }
  res.json({ token: invite.token, code: invite.code });
});

app.get("/api/invites/:token", (req, res) => {
  const invite = loadInvite(req.params.token);
  if (!invite) {
    res.status(404).json({ error: "That invite doesn't exist." });
    return;
  }
  const club = get<{
    name: string;
    city: string | null;
    kind: string | null;
    business_name: string | null;
    join_policy: string | null;
  }>("SELECT name, city, kind, business_name, join_policy FROM clubs WHERE id = ?", [invite.club_id]);
  const inviter = get<{ name: string }>("SELECT name FROM users WHERE id = ?", [invite.created_by]);
  const memberCount = Number(get<{ n: number }>("SELECT COUNT(*) AS n FROM club_members WHERE club_id = ?", [invite.club_id])?.n ?? 0);
  const providerCount = Number(
    get<{ n: number }>("SELECT COUNT(*) AS n FROM club_providers WHERE club_id = ?", [invite.club_id])?.n ?? 0,
  );
  res.json({
    token: invite.token,
    code: invite.code,
    clubId: invite.club_id,
    clubName: club?.name ?? "a club",
    city: club?.city ?? null,
    kind: club?.kind === "agents" ? "agents" : club?.kind === "business" ? "business" : "friends",
    businessName: club?.business_name ?? null,
    invitedName: invite.invited_name,
    role: invite.intended_role,
    inviterName: inviter?.name ?? "A member",
    memberCount,
    providerCount,
    joinPolicy: club?.join_policy === "approval" ? "approval" : "auto",
    expired: invite.expires_at < now(),
    revoked: Boolean(invite.revoked_at),
  });
});

app.post("/api/invites/:token/accept", requireAuth, h((req, res) => {
  const user = me(req);
  const invite = loadInvite(req.params.token);
  if (!invite) throw new HttpError(404, "That invite doesn't exist.");
  if (invite.revoked_at) throw new HttpError(400, "This invite was revoked.");
  if (invite.expires_at < now()) throw new HttpError(400, "This invite expired.");
  if (user.role !== invite.intended_role) {
    throw new HttpError(400, `This invite is for a ${invite.intended_role} account.`);
  }
  const club = loadClub(invite.club_id);
  const body = bodyOf(req);
  if (optionalText(body.brokerage, 80) || optionalText(body.license, 160) || optionalText(body.phone, 40)) {
    run("UPDATE users SET brokerage = COALESCE(?, brokerage), license_text = COALESCE(?, license_text), phone = COALESCE(?, phone) WHERE id = ?", [
      optionalText(body.brokerage, 80) || null,
      optionalText(body.license, 160) || null,
      optionalText(body.phone, 40) || null,
      user.id,
    ]);
  }
  if (user.role === "parent" && club.join_policy === "approval" && !isMember(user.id, club.id) && !isAdmin(user.id, club.id)) {
    run(
      `INSERT INTO club_join_requests (id, club_id, user_id, invite_id, status, created_at)
       VALUES (?, ?, ?, ?, 'pending', ?)
       ON CONFLICT(club_id, user_id) DO UPDATE SET status = 'pending', invite_id = excluded.invite_id, created_at = excluded.created_at, decided_at = NULL, decided_by = NULL`,
      [uid("req"), club.id, user.id, invite.id, now()],
    );
    notifyClub(club.id, `${user.name} asked to join ${club.name}.`, `/clubs/${club.id}`, { except: user.id });
    res.json({ clubId: club.id, pending: true });
    return;
  }
  if (user.role === "parent") {
    if (!isMember(user.id, club.id)) {
      run(
        "INSERT INTO club_members (id, club_id, user_id, is_admin, referrer_id, created_at) VALUES (?, ?, ?, 0, ?, ?)",
        [uid("mem"), club.id, user.id, invite.referrer_id, now()],
      );
    }
  } else if (!isProvider(user.id, club.id)) {
    if (privateClub(club.kind)) throw new HttpError(403, "The owner adds pros to this club.");
    run("INSERT INTO club_providers (id, club_id, provider_id, added_by, created_at) VALUES (?, ?, ?, ?, ?)", [
      uid("prov"),
      club.id,
      user.id,
      null,
      now(),
    ]);
  }
  notifyClub(club.id, `${user.name} joined ${club.name}.`, `/clubs/${club.id}`, { except: user.id, sitters: true });
  res.json({ clubId: club.id, pending: false, referrerId: invite.referrer_id });
}));

function agentClubFor(user: UserRow, clubId: string) {
  const club = loadClub(clubId);
  if (club.kind !== "agents" || !club.parent_club_id) throw new HttpError(404, "That isn't an agent group.");
  if (!isMember(user.id, club.id)) throw new HttpError(403, "Only agent partners can share from this group.");
  return club;
}

app.post("/api/clubs/:id/share", requireAuth, h(async (req, res) => {
  const user = me(req);
  const club = agentClubFor(user, req.params.id);
  const parent = loadClub(club.parent_club_id!);
  const email = optionalText(bodyOf(req).email, 120) || null;
  if (email) assertEmail(email);
  const token = randomBytes(9).toString("hex");
  const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  run(
    "INSERT INTO share_links (id, club_id, token, created_by, email, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [uid("share"), parent.id, token, user.id, email, now(), expires],
  );
  const url = `${publicOrigin()}/share/${token}`;
  const text = `${user.name} shared the pros trusted by ${parent.business_name || parent.name}.\n\n${url}`;
  if (email) await sendMail({ to: email, subject: `Pros trusted by ${parent.business_name || parent.name}`, text });
  res.status(201).json({ url, token });
}));

app.get("/api/shares/:token", (req, res) => {
  const link = get<{ club_id: string; expires_at: string; created_by: string }>(
    "SELECT club_id, expires_at, created_by FROM share_links WHERE token = ?",
    [req.params.token],
  );
  if (!link || link.expires_at < now()) {
    res.status(404).json({ error: "That link expired." });
    return;
  }
  const club = loadClub(link.club_id);
  const agent = get<{ name: string }>("SELECT name FROM users WHERE id = ?", [link.created_by]);
  const providers = all<{ id: string; name: string; hourly_rate_cents: number | null; rating: number | null }>(
    `SELECT u.id, u.name, u.hourly_rate_cents,
            (SELECT AVG(stars) FROM reviews r WHERE r.subject_id = u.id) AS rating
     FROM club_providers cp JOIN users u ON u.id = cp.provider_id
     WHERE cp.club_id = ? ORDER BY u.name`,
    [club.id],
  ).map((row) => ({
    id: row.id,
    name: row.name,
    hourlyRateCents: row.hourly_rate_cents,
    rating: row.rating,
    recommendedBy: club.business_name || club.name,
  }));
  res.json({
    clubName: club.name,
    businessName: club.business_name,
    sharedBy: agent?.name ?? "An agent",
    providers,
  });
});

app.post("/api/clubs/:id/refer", requireAuth, h(async (req, res) => {
  const user = me(req);
  const club = agentClubFor(user, req.params.id);
  const parent = loadClub(club.parent_club_id!);
  const body = bodyOf(req);
  const email = optionalText(body.email, 120);
  if (!email) throw new HttpError(400, "Add your client's email.");
  const created = await createInvite({
    club: parent,
    user,
    role: "parent",
    name: optionalText(body.name, 80) || null,
    email,
    referrerId: user.id,
  });
  res.status(201).json(created);
}));

app.post("/api/clubs/:id/providers", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  if (user.role !== "parent" || !isMember(user.id, club.id)) throw new HttpError(403, "Only club parents can add a sitter.");
  if (privateClub(club.kind) && !isAdmin(user.id, club.id)) {
    throw new HttpError(403, "Only the owner adds pros to this club.");
  }
  const providerId = requiredText(bodyOf(req).providerId, "Sitter", 80);
  const provider = userById(providerId);
  if (!provider || provider.role !== "sitter") throw new HttpError(404, "That sitter doesn't exist.");
  if (isProvider(provider.id, club.id)) throw new HttpError(409, "That sitter is already in this club.");
  run("INSERT INTO club_providers (id, club_id, provider_id, added_by, note, created_at) VALUES (?, ?, ?, ?, ?, ?)", [
    uid("prov"),
    club.id,
    provider.id,
    user.id,
    optionalText(bodyOf(req).note, 280) || null,
    now(),
  ]);
  notify(provider.id, `${user.name} added you to ${club.name}.`, `/clubs/${club.id}`);
  res.status(201).json({ ok: true });
}));

app.patch("/api/clubs/:id/providers/:providerId", requireAuth, h((req, res) => {
  const user = me(req);
  if (user.role !== "parent" || !isMember(user.id, req.params.id)) throw new HttpError(403, "Only club parents can edit notes.");
  const result = run("UPDATE club_providers SET note = ? WHERE club_id = ? AND provider_id = ?", [
    optionalText(bodyOf(req).note, 280) || null,
    req.params.id,
    req.params.providerId,
  ]);
  if (!changed(result)) throw new HttpError(404, "That sitter isn't in this club.");
  res.json({ ok: true });
}));

app.delete("/api/clubs/:id/providers/:providerId", requireAuth, h((req, res) => {
  const user = me(req);
  const row = get<{ added_by: string | null }>("SELECT added_by FROM club_providers WHERE club_id = ? AND provider_id = ?", [
    req.params.id,
    req.params.providerId,
  ]);
  if (!row) throw new HttpError(404, "That sitter isn't in this club.");
  const club = loadClub(req.params.id);
  if (privateClub(club.kind) && !isAdmin(user.id, club.id)) {
    throw new HttpError(403, "Only the owner removes pros from this club.");
  }
  if (!isAdmin(user.id, req.params.id) && row.added_by !== user.id) {
    throw new HttpError(403, "Only a club admin, or the parent who added this sitter, can remove them.");
  }
  run("DELETE FROM club_providers WHERE club_id = ? AND provider_id = ?", [req.params.id, req.params.providerId]);
  res.json({ ok: true });
}));

app.post("/api/clubs/:id/members/:userId/admin", requireAuth, h((req, res) => {
  const user = me(req);
  if (!isAdmin(user.id, req.params.id)) throw new HttpError(403, "Only a club admin can change admins.");
  const target = get("SELECT 1 AS ok FROM club_members WHERE club_id = ? AND user_id = ?", [req.params.id, req.params.userId]);
  if (!target) throw new HttpError(404, "That parent isn't in this club.");
  const makeAdmin = bodyOf(req).admin !== false;
  if (!makeAdmin) {
    const admins = get<{ n: number }>("SELECT COUNT(*) AS n FROM club_members WHERE club_id = ? AND is_admin = 1", [
      req.params.id,
    ]);
    if (isAdmin(req.params.userId, req.params.id) && Number(admins?.n) <= 1) {
      throw new HttpError(400, "A club needs at least one admin.");
    }
  }
  run("UPDATE club_members SET is_admin = ? WHERE club_id = ? AND user_id = ?", [
    makeAdmin ? 1 : 0,
    req.params.id,
    req.params.userId,
  ]);
  res.json({ ok: true });
}));

app.delete("/api/clubs/:id/members/:userId", requireAuth, h((req, res) => {
  const user = me(req);
  if (!isAdmin(user.id, req.params.id)) throw new HttpError(403, "Only a club admin can remove a parent.");
  if (isAdmin(req.params.userId, req.params.id)) {
    const admins = get<{ n: number }>("SELECT COUNT(*) AS n FROM club_members WHERE club_id = ? AND is_admin = 1", [
      req.params.id,
    ]);
    if (Number(admins?.n) <= 1) throw new HttpError(400, "A club needs at least one admin.");
  }
  const result = run("DELETE FROM club_members WHERE club_id = ? AND user_id = ?", [req.params.id, req.params.userId]);
  if (!changed(result)) throw new HttpError(404, "That parent isn't in this club.");
  res.json({ ok: true });
}));

app.get("/api/search", requireAuth, h((req, res) => {
  const user = me(req);
  const scope = req.query.scope === "out" ? "out" : "in";
  const q = String(req.query.q ?? "").trim();
  const maxRate = req.query.maxRateCents ? Number(req.query.maxRateCents) : -1;
  const minRating = req.query.minRating ? Number(req.query.minRating) : -1;
  const cpr = req.query.cpr === "1" ? 1 : 0;
  const firstAid = req.query.firstAid === "1" ? 1 : 0;
  const transport = req.query.transport === "1" ? 1 : 0;
  const pets = req.query.pets === "1" ? 1 : 0;
  const minKids = req.query.minKids ? Number(req.query.minKids) : -1;
  const date = String(req.query.date ?? "");
  let weekday = -1;
  if (date) {
    assertDate(date);
    weekday = weekdayOf(date);
  }
  const requestedCategory = String(req.query.category || brand.firstCategory);
  const category = categoryBySlug(requestedCategory)?.slug ?? brand.firstCategory;
  const like = `%${q}%`;
  const rows = all<UserRow>(
    `SELECT * FROM users u
     WHERE u.role = 'sitter' AND u.id != ? AND u.deleted_at IS NULL
       AND (
         EXISTS (SELECT 1 FROM provider_services ps WHERE ps.user_id = u.id AND ps.category = ? AND ps.active = 1)
         OR (? = ? AND NOT EXISTS (SELECT 1 FROM provider_services ps WHERE ps.user_id = u.id))
       )
       AND (? != ? OR u.age_confirmed = 1)
       AND (? = '' OR u.name LIKE ? COLLATE NOCASE OR IFNULL(u.bio, '') LIKE ? COLLATE NOCASE)
       AND (? < 0 OR IFNULL(u.hourly_rate_cents, 0) <= ?)
       AND (? = 0 OR u.cpr_certified = 1)
       AND (? = 0 OR u.first_aid = 1)
       AND (? = 0 OR u.own_transportation = 1)
       AND (? = 0 OR u.ok_with_pets = 1)
       AND (? < 0 OR IFNULL(u.max_kids, 0) >= ?)
       AND (? < 0 OR EXISTS (
         SELECT 1 FROM availability a WHERE a.provider_id = u.id AND a.day_of_week = ?
       ))
       AND (? < 0 OR IFNULL((SELECT AVG(stars) FROM reviews r WHERE r.subject_id = u.id), 0) >= ?)
       AND (
         (? = 'in' AND (
           EXISTS (
             SELECT 1 FROM club_providers cp
             JOIN club_members cm ON cm.club_id = cp.club_id
             WHERE cp.provider_id = u.id AND cm.user_id = ?
           )
           OR EXISTS (
             SELECT 1 FROM club_providers cp
             JOIN clubs agents ON agents.parent_club_id = cp.club_id AND agents.kind = 'agents'
             JOIN club_members cm ON cm.club_id = agents.id AND cm.user_id = ?
             WHERE cp.provider_id = u.id
           )
         ))
         OR
         (? = 'out' AND NOT EXISTS (
           SELECT 1 FROM club_providers cp
           JOIN club_members cm ON cm.club_id = cp.club_id
           WHERE cp.provider_id = u.id AND cm.user_id = ?
         ) AND NOT EXISTS (
           SELECT 1 FROM club_providers cp
           JOIN clubs agents ON agents.parent_club_id = cp.club_id AND agents.kind = 'agents'
           JOIN club_members cm ON cm.club_id = agents.id AND cm.user_id = ?
           WHERE cp.provider_id = u.id
         ))
       )
     ORDER BY u.name`,
    [
      user.id,
      category,
      category,
      brand.firstCategory,
      category,
      brand.firstCategory,
      q,
      like,
      like,
      maxRate,
      maxRate,
      cpr,
      firstAid,
      transport,
      pets,
      minKids,
      minKids,
      weekday,
      weekday,
      minRating,
      minRating,
      scope,
      user.id,
      user.id,
      scope,
      user.id,
      user.id,
    ],
  );
  const sitters = rows.map((row) => {
    const clubs = all<{ id: string; name: string; category: string; kind: string | null }>(
      `SELECT c.id, c.name, c.category, c.kind FROM clubs c
       JOIN club_providers cp ON cp.club_id = c.id AND cp.provider_id = ?
       JOIN club_members cm ON cm.club_id = c.id AND cm.user_id = ?
       UNION
       SELECT parent.id, parent.name, parent.category, parent.kind FROM clubs parent
       JOIN club_providers cp ON cp.club_id = parent.id AND cp.provider_id = ?
       JOIN clubs agents ON agents.parent_club_id = parent.id AND agents.kind = 'agents'
       JOIN club_members cm ON cm.club_id = agents.id AND cm.user_id = ?
       ORDER BY name`,
      [row.id, user.id, row.id, user.id],
    );
    const trust = trustFor(row.id, user.id);
    return {
      ...userDto(row, "card"),
      inMyClubs: clubs.length > 0,
      clubs,
      trust: {
        friends: trust.friendsUsed.map((friend) => friend.name),
        vouches: trust.vouches.length,
      },
    };
  });
  res.json({ sitters, scope });
}));

app.get("/api/sitters/:id", requireAuth, h((req, res) => {
  const user = me(req);
  const sitter = userById(req.params.id);
  if (!sitter || sitter.role !== "sitter") throw new HttpError(404, "That sitter doesn't exist.");
  const availability = all<{ id: string; day_of_week: number; start_time: string; end_time: string }>(
    "SELECT id, day_of_week, start_time, end_time FROM availability WHERE provider_id = ? ORDER BY day_of_week, start_time",
    [sitter.id],
  ).map((row) => ({ id: row.id, day: row.day_of_week, startTime: row.start_time, endTime: row.end_time }));
  const reviews = all<{
    id: string;
    stars: number;
    body: string;
    created_at: string;
    author_id: string;
    author_name: string;
    club_kind: string | null;
  }>(
    `SELECT r.id, r.stars, r.body, r.created_at, r.author_id, u.name AS author_name, c.kind AS club_kind
     FROM reviews r
     JOIN users u ON u.id = r.author_id
     LEFT JOIN bookings b ON b.id = r.booking_id
     LEFT JOIN clubs c ON c.id = b.club_id
     WHERE r.subject_id = ? AND u.role = 'parent'
     ORDER BY r.created_at DESC`,
    [sitter.id],
  ).map((row) => {
    const hide =
      privateClub(row.club_kind) &&
      row.author_id !== user.id &&
      user.role !== "admin" &&
      user.id !== sitter.id;
    return {
      id: row.id,
      stars: row.stars,
      body: row.body,
      createdAt: row.created_at,
      authorId: hide ? null : row.author_id,
      authorName: hide ? "A client" : row.author_name,
    };
  });
  const shared = all<{ id: string; name: string; note: string | null }>(
    `SELECT c.id, c.name, cp.note
     FROM club_providers cp
     JOIN clubs c ON c.id = cp.club_id
     JOIN club_members cm ON cm.club_id = c.id AND cm.user_id = ?
     WHERE cp.provider_id = ?
     ORDER BY c.name`,
    [user.id, sitter.id],
  ).map((row) => ({ id: row.id, name: row.name, note: row.note }));
  const viewerClubs =
    user.role === "parent"
      ? all<{ id: string; name: string; category: string; kind: string | null; is_admin: number; added: number }>(
          `SELECT c.id, c.name, c.category, c.kind, cm.is_admin,
                  EXISTS(SELECT 1 FROM club_providers cp WHERE cp.club_id = c.id AND cp.provider_id = ?) AS added
           FROM clubs c JOIN club_members cm ON cm.club_id = c.id AND cm.user_id = ?
           ORDER BY c.name`,
          [sitter.id, user.id],
        ).map((row) => ({
          id: row.id,
          name: row.name,
          category: row.category,
          kind: row.kind === "business" || row.kind === "agents" ? row.kind : "friends",
          isAdmin: row.is_admin === 1,
          added: row.added === 1,
        }))
      : [];
  const base = userDto(sitter, user.id === sitter.id ? "self" : "card");
  const sitterView = user.id !== sitter.id && shared.length ? { ...base, phone: sitter.phone } : base;
  res.json({
    sitter: sitterView,
    availability,
    reviews,
    services: servicesOf(sitter.id),
    trust: trustFor(sitter.id, user.id),
    sharedClubs: user.role === "parent" ? shared : shared.map(({ note: _note, ...rest }) => rest),
    viewerClubs,
  });
}));

app.post("/api/sitters/:id/request", requireAuth, h((req, res) => {
  const user = me(req);
  const sitter = userById(req.params.id);
  if (!sitter || sitter.role !== "sitter") throw new HttpError(404, "That sitter doesn't exist.");
  const body = bodyOf(req);
  const shared = sharedClubIds(user.id, sitter.id);
  const viaAgent = agentBusinessIds(user.id).filter((id) => isProvider(sitter.id, id));
  let clubId = body.clubId ? String(body.clubId) : null;
  if (!clubId && shared.length === 0 && viaAgent.length === 1) clubId = viaAgent[0];
  if (shared.length && !clubId) throw new HttpError(400, "Choose which club this booking belongs to.");
  if (clubId && !shared.includes(clubId) && !viaAgent.includes(clubId)) {
    throw new HttpError(400, "That provider isn't in that club.");
  }
  if (!shared.length && clubId && !viaAgent.includes(clubId)) {
    throw new HttpError(400, "This provider isn't in one of your clubs yet.");
  }
  const bookedClub = clubId ? loadClub(clubId) : null;
  const requestedCategory = String(body.category || bookedClub?.category || brand.firstCategory);
  const category = bookedClub && !privateClub(bookedClub.kind) ? bookedClub.category : requestedCategory;
  if (!categoryBySlug(category)) throw new HttpError(400, "Pick a service.");
  if (!offersCategory(sitter.id, category)) throw new HttpError(400, "That provider doesn't offer this service.");
  assertCanProvide(sitter, category);
  const draft = parseJob(user, body, category);
  const id = insertBooking({
    clubId,
    category,
    parentId: user.id,
    providerId: sitter.id,
    kind: "direct_request",
    draft,
  });
  notify(sitter.id, `${user.name} requested you on ${draft.date}, ${draft.startTime}–${draft.endTime}.`, `/bookings/${id}`);
  res.status(201).json({ booking: presentBooking(user, id) });
}));

app.post("/api/book", requireAuth, h(async (req, res) => {
  const user = me(req);
  const body = bodyOf(req);
  const sitter = userById(String(body.providerId ?? ""));
  if (!sitter || sitter.role !== "sitter") throw new HttpError(404, "That provider doesn't exist.");
  const shared = sharedClubIds(user.id, sitter.id);
  const viaAgent = agentBusinessIds(user.id).filter((id) => isProvider(sitter.id, id));
  let clubId = body.clubId ? String(body.clubId) : null;
  if (!clubId && shared.length === 0 && viaAgent.length === 1) clubId = viaAgent[0];
  if (shared.length && !clubId) throw new HttpError(400, "Choose which club this booking belongs to.");
  if (clubId && !shared.includes(clubId) && !viaAgent.includes(clubId)) {
    throw new HttpError(400, "That provider isn't in that club.");
  }
  if (!shared.length && clubId && !viaAgent.includes(clubId)) {
    throw new HttpError(400, "This provider isn't in one of your clubs yet.");
  }
  const bookedClub = clubId ? loadClub(clubId) : null;
  const requestedCategory = String(body.category || bookedClub?.category || brand.firstCategory);
  const category = bookedClub && !privateClub(bookedClub.kind) ? bookedClub.category : requestedCategory;
  if (!categoryBySlug(category)) throw new HttpError(400, "Pick a service.");
  if (!offersCategory(sitter.id, category)) throw new HttpError(400, "That provider doesn't offer this service.");
  assertCanProvide(sitter, category);
  const card = String(body.cardNumber ?? "");
  const exp = String(body.exp ?? "").trim();
  const cvc = String(body.cvc ?? "").trim();
  if (!/^\d{2}\/\d{2}$/.test(exp) || !/^\d{3,4}$/.test(cvc)) {
    throw new HttpError(400, "Enter the expiration and security code.");
  }
  const draft = parseJob(user, body, category);
  const id = insertBooking({
    clubId,
    category,
    parentId: user.id,
    providerId: sitter.id,
    kind: "direct_request",
    status: "confirmed",
    draft,
  });
  try {
    const created = loadBooking(id);
    if (!created) throw new HttpError(500, "The booking was not saved.");
    const authorized = await authorizeBooking({
      bookingId: created.id,
      totalCents: created.total_cents,
      cardNumber: card,
      destinationAccount: created.provider_stripe,
      category: created.category,
    });
    run(
      `UPDATE bookings SET payment_status = 'authorized', payment_provider = ?, payment_intent_id = ?,
        platform_fee_cents = ?, provider_payout_cents = ?, updated_at = ?
       WHERE id = ? AND status = 'confirmed' AND payment_status = 'unpaid'`,
      [authorized.provider, authorized.paymentIntentId, authorized.feeCents, authorized.payoutCents, now(), id],
    );
    const last4 = card.replace(/\D/g, "").slice(-4);
    run("UPDATE users SET card_last4 = ? WHERE id = ?", [last4, user.id]);
    notify(sitter.id, `${user.name} booked you on ${draft.date}, ${draft.startTime}–${draft.endTime}, and placed a hold for ${dollars(draft.total)}.`, `/bookings/${id}`);
    res.status(201).json({
      booking: presentBooking(user, id),
      held: true,
      provider: authorized.provider,
      cardLast4: last4,
      warning: authorized.warning ?? null,
    });
  } catch (error) {
    run("DELETE FROM payment_events WHERE booking_id = ?", [id]);
    run("DELETE FROM bookings WHERE id = ?", [id]);
    throw error;
  }
}));

app.get("/api/availability", requireAuth, (req, res) => {
  const user = me(req);
  if (user.role !== "sitter") {
    res.json({ blocks: [] });
    return;
  }
  const blocks = all<{ id: string; day_of_week: number; start_time: string; end_time: string }>(
    "SELECT id, day_of_week, start_time, end_time FROM availability WHERE provider_id = ? ORDER BY day_of_week, start_time",
    [user.id],
  ).map((row) => ({ id: row.id, day: row.day_of_week, startTime: row.start_time, endTime: row.end_time }));
  res.json({ blocks });
});

app.post("/api/availability", requireAuth, h((req, res) => {
  const user = me(req);
  if (user.role !== "sitter") throw new HttpError(403, "Sitters set their own hours.");
  const body = bodyOf(req);
  const day = Number(body.day);
  if (!Number.isInteger(day) || day < 0 || day > 6) throw new HttpError(400, "Pick a day.");
  const startTime = requiredText(body.startTime, "Start time", 5);
  const endTime = requiredText(body.endTime, "End time", 5);
  assertTime(startTime);
  assertTime(endTime);
  if (startTime === endTime) throw new HttpError(400, "Start and end need to be different.");
  run("INSERT INTO availability (id, provider_id, day_of_week, start_time, end_time) VALUES (?, ?, ?, ?, ?)", [
    uid("av"),
    user.id,
    day,
    startTime,
    endTime,
  ]);
  res.status(201).json({ ok: true });
}));

app.delete("/api/availability/:id", requireAuth, (req, res) => {
  const result = run("DELETE FROM availability WHERE id = ? AND provider_id = ?", [req.params.id, me(req).id]);
  if (!changed(result)) {
    res.status(404).json({ error: "That time block isn't yours." });
    return;
  }
  res.json({ ok: true });
});

app.get("/api/bookings", requireAuth, (req, res) => {
  const user = me(req);
  const bookings = loadBookings("b.parent_id = ? OR b.provider_id = ?", [user.id, user.id])
    .map((row) => bookingDto(row, user))
    .filter((row) => row !== null);
  res.json({ bookings });
});

app.get("/api/offerings", requireAuth, (req, res) => {
  const user = me(req);
  if (user.role !== "sitter") {
    res.json({ offerings: [] });
    return;
  }
  const offerings = loadBookings(
    `b.status = 'requested' AND (
       b.provider_id = ?
       OR (b.provider_id IS NULL AND b.kind = 'open_post' AND b.club_id IN (
         SELECT club_id FROM club_providers WHERE provider_id = ?
       ))
     )`,
    [user.id, user.id],
  )
    .map((row) => bookingDto(row, user))
    .filter((row) => row !== null);
  res.json({ offerings });
});

app.get("/api/bookings/:id", requireAuth, h((req, res) => {
  res.json({ booking: presentBooking(me(req), req.params.id) });
}));

function transition(_booking: BookingRow, sql: string, params: unknown[], failure: string) {
  const result = run(sql, params);
  if (!changed(result)) throw new HttpError(409, failure);
}

app.post("/api/bookings/:id/accept", requireAuth, h((req, res) => {
  const user = me(req);
  const booking = loadBooking(req.params.id);
  if (!booking) throw new HttpError(404, "That job doesn't exist.");
  const direct = booking.kind === "direct_request" && booking.provider_id === user.id;
  const open =
    booking.kind === "open_post" &&
    !booking.provider_id &&
    booking.club_id &&
    isProvider(user.id, booking.club_id);
  if (user.role !== "sitter" || (!direct && !open)) throw new HttpError(403, "You can't accept this job.");
  if (!offersCategory(user.id, booking.category)) throw new HttpError(403, "Add this service on your profile before accepting.");
  assertCanProvide(user, booking.category);
  transition(
    booking,
    `UPDATE bookings SET provider_id = ?, status = 'confirmed', updated_at = ?
     WHERE id = ? AND status = 'requested' AND (provider_id IS NULL OR provider_id = ?)`,
    [user.id, now(), booking.id, user.id],
    "Someone already took this job.",
  );
  notify(booking.parent_id, `${user.name} accepted your ${booking.service_date} job.`, `/bookings/${booking.id}`);
  res.json({ booking: presentBooking(user, booking.id) });
}));

app.post("/api/bookings/:id/decline", requireAuth, h((req, res) => {
  const user = me(req);
  const booking = loadBooking(req.params.id);
  if (!booking) throw new HttpError(404, "That job doesn't exist.");
  if (booking.kind !== "direct_request" || booking.provider_id !== user.id) {
    throw new HttpError(403, "Only the requested sitter can decline.");
  }
  transition(
    booking,
    "UPDATE bookings SET status = 'declined', updated_at = ? WHERE id = ? AND status = 'requested' AND provider_id = ?",
    [now(), booking.id, user.id],
    "That request is no longer open.",
  );
  notify(booking.parent_id, `${user.name} declined the ${booking.service_date} request.`, `/bookings/${booking.id}`);
  res.json({ booking: presentBooking(user, booking.id) });
}));

app.post("/api/bookings/:id/start", requireAuth, h((req, res) => {
  const user = me(req);
  const booking = loadBooking(req.params.id);
  if (!booking) throw new HttpError(404, "That job doesn't exist.");
  if (booking.parent_id !== user.id && booking.provider_id !== user.id) throw new HttpError(403, "You aren't on this job.");
  transition(
    booking,
    `UPDATE bookings SET status = 'in_progress', updated_at = ?
     WHERE id = ? AND status = 'confirmed' AND (parent_id = ? OR provider_id = ?)`,
    [now(), booking.id, user.id, user.id],
    "Only a confirmed job can start.",
  );
  const other = user.id === booking.parent_id ? booking.provider_id : booking.parent_id;
  if (other) notify(other, `${user.name} marked the job in progress.`, `/bookings/${booking.id}`);
  res.json({ booking: presentBooking(user, booking.id) });
}));

app.post("/api/bookings/:id/complete", requireAuth, h(async (req, res) => {
  const user = me(req);
  const booking = loadBooking(req.params.id);
  if (!booking) throw new HttpError(404, "That job doesn't exist.");
  if (booking.parent_id !== user.id && booking.provider_id !== user.id) throw new HttpError(403, "You aren't on this job.");
  transition(
    booking,
    `UPDATE bookings SET status = 'completed', updated_at = ?
     WHERE id = ? AND status = 'in_progress' AND (parent_id = ? OR provider_id = ?)`,
    [now(), booking.id, user.id, user.id],
    "The job needs to be in progress before it can finish.",
  );
  if (booking.payment_status === "authorized") {
    const captured = await captureHold({
      bookingId: booking.id,
      paymentIntentId: booking.payment_intent_id,
      totalCents: booking.total_cents,
      feeCents: booking.platform_fee_cents ?? 0,
      payoutCents: booking.provider_payout_cents ?? booking.total_cents,
      provider: booking.payment_provider,
      destinationAccount: booking.provider_stripe,
    });
    run(
      `UPDATE bookings SET status = 'paid', payment_status = 'paid', payout_status = 'paid', payout_id = ?,
        payment_provider = ?, updated_at = ? WHERE id = ?`,
      [captured.paymentIntentId, captured.provider, now(), booking.id],
    );
  }
  const other = user.id === booking.parent_id ? booking.provider_id : booking.parent_id;
  if (other) notify(other, `${user.name} marked the job finished.`, `/bookings/${booking.id}`);
  res.json({ booking: presentBooking(user, booking.id) });
}));

app.post("/api/bookings/:id/cancel", requireAuth, h(async (req, res) => {
  const user = me(req);
  const booking = loadBooking(req.params.id);
  if (!booking) throw new HttpError(404, "That job doesn't exist.");
  if (booking.parent_id !== user.id) throw new HttpError(403, "Only the client can cancel.");
  const plan = cancellationEffect({
    status: booking.status,
    paymentStatus: booking.payment_status,
    totalCents: booking.total_cents,
    serviceDate: booking.service_date,
    startTime: booking.start_time,
  });
  if (plan.effect === "blocked") throw new HttpError(409, plan.reason);
  transition(
    booking,
    `UPDATE bookings SET status = 'cancelled', updated_at = ?
     WHERE id = ? AND parent_id = ? AND status IN ('requested', 'confirmed')`,
    [now(), booking.id, user.id],
    "This job can't be cancelled now.",
  );
  if (plan.effect === "void") {
    await voidOrRefund({
      bookingId: booking.id,
      paymentIntentId: booking.payment_intent_id,
      paymentStatus: booking.payment_status,
      amountCents: booking.total_cents,
      provider: booking.payment_provider,
    });
    run("UPDATE bookings SET payment_status = 'refunded', refund_cents = total_cents, payout_status = 'void' WHERE id = ?", [booking.id]);
  } else if (plan.effect === "partial") {
    await voidOrRefund({
      bookingId: booking.id,
      paymentIntentId: booking.payment_intent_id,
      paymentStatus: "authorized",
      amountCents: plan.refundCents,
      provider: booking.payment_provider,
    });
    const kept = splitAmount(plan.keepCents, feePercentFor(booking.category));
    recordPayment({
      bookingId: booking.id,
      kind: "capture",
      amountCents: plan.keepCents,
      feeCents: kept.feeCents,
      provider: booking.payment_provider || "mock",
      note: "Cancellation fee",
    });
    recordPayment({
      bookingId: booking.id,
      kind: "payout",
      amountCents: kept.payoutCents,
      feeCents: kept.feeCents,
      provider: booking.payment_provider || "mock",
      note: "Cancellation fee",
    });
    run(
      `UPDATE bookings SET payment_status = 'partial', refund_cents = ?, platform_fee_cents = ?, provider_payout_cents = ?, payout_status = 'paid'
       WHERE id = ?`,
      [plan.refundCents, kept.feeCents, kept.payoutCents, booking.id],
    );
  }
  if (booking.provider_id) {
    notify(booking.provider_id, `${user.name} cancelled the ${booking.service_date} job. ${plan.reason}`, `/bookings/${booking.id}`);
  }
  res.json({ booking: presentBooking(user, booking.id), cancellation: plan });
}));

app.post("/api/bookings/:id/pay", requireAuth, h(async (req, res) => {
  const user = me(req);
  const booking = loadBooking(req.params.id);
  if (!booking) throw new HttpError(404, "That job doesn't exist.");
  if (booking.parent_id !== user.id) throw new HttpError(403, "Only the client pays.");
  if (booking.payment_status === "paid" || booking.payment_status === "authorized") {
    throw new HttpError(409, booking.payment_status === "paid" ? "This job is already paid." : "A hold is already on this job.");
  }
  const hold = booking.status === "confirmed";
  const captureNow = booking.status === "completed";
  if (!hold && !captureNow) throw new HttpError(409, "Pay once the job is confirmed, or after it is finished.");
  const body = bodyOf(req);
  const card = String(body.cardNumber ?? "");
  const exp = String(body.exp ?? "").trim();
  const cvc = String(body.cvc ?? "").trim();
  if (!/^\d{2}\/\d{2}$/.test(exp) || !/^\d{3,4}$/.test(cvc)) {
    throw new HttpError(400, "Enter the expiration and security code.");
  }
  if (hold) {
    const authorized = await authorizeBooking({
      bookingId: booking.id,
      totalCents: booking.total_cents,
      cardNumber: card,
      destinationAccount: booking.provider_stripe,
      category: booking.category,
    });
    run(
      `UPDATE bookings SET payment_status = 'authorized', payment_provider = ?, payment_intent_id = ?,
        platform_fee_cents = ?, provider_payout_cents = ?, updated_at = ?
       WHERE id = ? AND status = 'confirmed' AND payment_status = 'unpaid'`,
      [authorized.provider, authorized.paymentIntentId, authorized.feeCents, authorized.payoutCents, now(), booking.id],
    );
    if (booking.provider_id) notify(booking.provider_id, `${user.name} placed a hold for ${dollars(booking.total_cents)}.`, `/bookings/${booking.id}`);
    res.json({ booking: presentBooking(user, booking.id), warning: authorized.warning ?? null, provider: authorized.provider, held: true });
    return;
  }
  const charge = await chargeBooking({
    bookingId: booking.id,
    totalCents: booking.total_cents,
    cardNumber: card,
    destinationAccount: booking.provider_stripe,
    category: booking.category,
  });
  const ts = now();
  run(
    `UPDATE bookings SET status = 'paid', payment_status = 'paid', payout_status = 'paid', payment_provider = ?, payment_intent_id = ?,
      platform_fee_cents = ?, provider_payout_cents = ?, payout_id = ?, updated_at = ?
     WHERE id = ? AND status = 'completed'`,
    [charge.provider, charge.paymentIntentId, charge.feeCents, charge.payoutCents, charge.paymentIntentId, ts, booking.id],
  );
  if (booking.provider_id) {
    notify(booking.provider_id, `${user.name} paid ${dollars(booking.total_cents)}.`, `/bookings/${booking.id}`);
  }
  notify(user.id, "Payment recorded. You can both leave a review.", `/bookings/${booking.id}`);
  res.json({ booking: presentBooking(user, booking.id), warning: charge.warning ?? null, provider: charge.provider });
}));

app.post("/api/bookings/:id/review", requireAuth, h((req, res) => {
  const user = me(req);
  const booking = loadBooking(req.params.id);
  if (!booking) throw new HttpError(404, "That job doesn't exist.");
  if (booking.status !== "paid" && booking.status !== "reviewed") {
    throw new HttpError(409, "Reviews open after the job is paid.");
  }
  let subjectId = "";
  if (user.id === booking.parent_id) {
    if (!booking.provider_id) throw new HttpError(400, "This job doesn't have a sitter yet.");
    subjectId = booking.provider_id;
  } else if (user.id === booking.provider_id) {
    subjectId = booking.parent_id;
  } else {
    throw new HttpError(403, "Only the parent and sitter on this job can review.");
  }
  const existing = get("SELECT 1 AS ok FROM reviews WHERE booking_id = ? AND author_id = ?", [booking.id, user.id]);
  if (existing) throw new HttpError(409, "You already reviewed this job.");
  const body = bodyOf(req);
  const stars = Number(body.stars);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new HttpError(400, "Choose 1 to 5 stars.");
  const text = requiredText(body.body, "Review", 1000);
  run(
    `INSERT INTO reviews (id, booking_id, author_id, subject_id, stars, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [uid("rev"), booking.id, user.id, subjectId, stars, text, now()],
  );
  const count = get<{ n: number }>("SELECT COUNT(*) AS n FROM reviews WHERE booking_id = ?", [booking.id]);
  if (Number(count?.n) >= 2) {
    run("UPDATE bookings SET status = 'reviewed', updated_at = ? WHERE id = ?", [now(), booking.id]);
  }
  notify(subjectId, `${user.name} left you a review.`, `/bookings/${booking.id}`);
  res.status(201).json({ booking: presentBooking(user, booking.id) });
}));

app.get("/api/admin/summary", requireAdmin, (_req, res) => {
  const count = (sql: string) => Number(get<{ n: number }>(sql)?.n ?? 0);
  const users = all<{
    id: string;
    name: string;
    email: string;
    role: string;
    city: string | null;
    verification_status: string;
    created_at: string;
  }>(
    "SELECT id, name, email, role, city, verification_status, created_at FROM users ORDER BY created_at DESC",
  ).map((row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    city: row.city,
    verificationStatus: row.verification_status,
    createdAt: row.created_at,
  }));
  const clubs = all<{ id: string; name: string; category: string; city: string | null; members: number; sitters: number }>(
    `SELECT c.id, c.name, c.category, c.city,
            (SELECT COUNT(*) FROM club_members m WHERE m.club_id = c.id) AS members,
            (SELECT COUNT(*) FROM club_providers p WHERE p.club_id = c.id) AS sitters
     FROM clubs c ORDER BY c.name`,
  );
  const bookings = all<{
    id: string;
    status: string;
    service_date: string;
    total_cents: number;
    platform_fee_cents: number | null;
    parent_name: string;
    provider_name: string | null;
    club_name: string | null;
    payment_provider: string | null;
  }>(
    `SELECT b.id, b.status, b.service_date, b.total_cents, b.platform_fee_cents, b.parent_name,
            sp.name AS provider_name, c.name AS club_name, b.payment_provider
     FROM bookings b
     LEFT JOIN users sp ON sp.id = b.provider_id
     LEFT JOIN clubs c ON c.id = b.club_id
     ORDER BY b.service_date DESC`,
  ).map((row) => ({
    id: row.id,
    status: row.status,
    date: row.service_date,
    totalCents: row.total_cents,
    feeCents: row.platform_fee_cents,
    parentName: row.parent_name,
    providerName: row.provider_name,
    clubName: row.club_name,
    paymentProvider: row.payment_provider,
  }));
  const categories = all<{ slug: string; name: string; active: number; fee_percent: number }>(
    "SELECT slug, name, active, fee_percent FROM service_categories ORDER BY sort_order",
  ).map((row) => ({ slug: row.slug, name: row.name, active: row.active === 1, feePercent: row.fee_percent }));
  res.json({
    counts: {
      users: count("SELECT COUNT(*) AS n FROM users"),
      parents: count("SELECT COUNT(*) AS n FROM users WHERE role = 'parent'"),
      sitters: count("SELECT COUNT(*) AS n FROM users WHERE role = 'sitter'"),
      clubs: count("SELECT COUNT(*) AS n FROM clubs"),
      bookings: count("SELECT COUNT(*) AS n FROM bookings"),
    },
    users,
    clubs,
    bookings,
    categories,
  });
});

app.post("/api/admin/users/:id/verification", requireAdmin, h((req, res) => {
  const status = String(bodyOf(req).status ?? "");
  if (!["none", "pending", "verified"].includes(status)) {
    throw new HttpError(400, "Status must be none, pending, or verified.");
  }
  const result = run("UPDATE users SET verification_status = ? WHERE id = ? AND role = 'sitter'", [status, req.params.id]);
  if (!changed(result)) throw new HttpError(404, "That sitter doesn't exist.");
  res.json({ ok: true });
}));

app.use("/api", platform);

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "That API route doesn't exist." });
});

if (process.env.NODE_ENV === "production") {
  const dist = path.join(process.cwd(), "dist");
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api")) {
        next();
        return;
      }
      res.sendFile(path.join(dist, "index.html"));
    });
  }
}

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong." });
});

const port = Number(process.env.PORT || 8787);
app.listen(port, () => {
  console.log(`${brand.name} API on http://127.0.0.1:${port} (payments: ${paymentsMode()}, fee ${feePercent()}%)`);
});
