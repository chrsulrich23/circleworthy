import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import { coverageFor, parseServiceArea, storedArea, suggestedCities, suggestedCounties, areaLine } from "../shared/area.ts";
import {
  cityFromArea,
  coverageForCircleArea,
  coverageRank,
  parseCircleArea,
  suggestedCircleAreas,
} from "../shared/circle-area.ts";
import { ageInYears } from "../shared/age.ts";
import { brand } from "../shared/brand.ts";
import { parseVouchTags, rollupVouchTags, type VouchTag } from "../shared/vouch.ts";
import { joinPersonName, splitPersonName } from "../shared/member-name.ts";
import { categoryBySlug, cleanSubServices } from "../shared/catalog.ts";
import { normalizePricingMode, priceHeadline } from "../shared/price.ts";
import { isCareCategory, isCareOnly } from "../shared/care.ts";
import { askCategoryName, isAskCategory } from "../shared/ask.ts";
import { isCircleColor } from "../shared/circle-color.ts";
import { circleGroup, circleIsSocial } from "../shared/groups.ts";
import { cleanSmsPhone } from "../shared/qr.ts";
import { exactEtaMessage, formatClockTime, normalizeClockTime } from "../shared/time.ts";
import { changed, get, all, run, uid, now, migrate, transaction } from "./db.ts";
import { resetDemo, seed } from "./seed.ts";
import { ensureCircleGroups, syncCatalog } from "./catalog.ts";
import { appleReady } from "./apple.ts";
import { demoModeEnabled, demoResetOpen, demoResetStatus } from "./demo-mode.ts";
import { backgroundCheckMode } from "./checks.ts";
import { mailerMode, sendMail } from "./mail.ts";
import { platform } from "./platform.ts";
import { saveDataUrl } from "./uploads.ts";
import { mountCredentialRoutes } from "./credentials-routes.ts";
import { mountPermitRoutes } from "./permit-routes.ts";
import { coiReminderFor } from "./credentials.ts";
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
  accountIsActive,
  agentBusinessIds,
  applySignupAge,
  validateSignupAge,
  assertCanProvide,
  assertDate,
  assertTime,
  authBody,
  bookingDto,
  businessInviteMessage,
  checkPassword,
  childDto,
  childGender,
  childrenOf,
  circleShowcase,
  clubsFor,
  markCircleViewed,
  overlapsFor,
  topProMap,
  hashPassword,
  insertBooking,
  isAdmin,
  isMember,
  isProvider,
  loadBooking,
  loadBookings,
  normalizeEmail,
  notify,
  notifyGuardian,
  offersCategory,
  privateClub,
  servicesOf,
  specialtiesOf,
  trustFor,
  priceGapFlag,
  touchActive,
  lastActiveAt,
  notifyClub,
  optionalText,
  circleFeed,
  parseJob,
  draftForProvider,
  galleryFor,
  licenseDetails,
  providerIsCareOnly,
  normalizeSocialUrl,
  proIsMinor,
  providerNetwork,
  publicTrust,
  viewerCircles,
  publicOrigin,
  trackRequestOrigin,
  ratingExpr,
  requiredPhone,
  requiredText,
  readPersonName,
  sampleInvite,
  scoreFor,
  sharedClubIds,
  userByEmail,
  userById,
  userDto,
  shownMemberName,
  shownMemberNameById,
  circleFacingName,
  companyLabel,
  websiteValue,
  weekdayOf,
  morningSummary,
  saveStillVouch,
  stillVouchState,
} from "./lib.ts";

migrate();
ensureCircleGroups();
seed();
syncCatalog();
ensureCircleGroups();

const app = express();
app.use(trackRequestOrigin);
app.use(cors({ origin: true, allowedHeaders: ["Content-Type", "Authorization", "X-InspectBid-Key"] }));
app.use(express.json({ limit: "4mb" }));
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

app.get("/api/consent/:token", h((req, res) => {
  const teen = get<UserRow>("SELECT * FROM users WHERE consent_token = ?", [req.params.token]);
  if (!teen || teen.role !== "sitter") throw new HttpError(404, "That approval link isn't valid.");
  const trades = servicesOf(teen.id).map((service) => service.name);
  res.json({
    name: teen.name,
    age: teen.date_of_birth ? ageInYears(teen.date_of_birth) : null,
    trades,
    status: teen.guardian_consent_status === "approved" ? "approved" : "pending",
  });
}));

app.post("/api/consent/:token", h((req, res) => {
  const teen = get<UserRow>("SELECT * FROM users WHERE consent_token = ?", [req.params.token]);
  if (!teen || teen.role !== "sitter") throw new HttpError(404, "That approval link isn't valid.");
  if (teen.guardian_consent_status === "approved") {
    res.json({ ok: true, status: "approved" });
    return;
  }
  if (bodyOf(req).confirmed !== true) throw new HttpError(400, "Confirm you approve this account.");
  const ts = now();
  run(
    `UPDATE users SET account_status = 'active', guardian_consent_status = 'approved', guardian_consented_at = ?, age_verified_at = ?, discoverable_outside_circles = 0 WHERE id = ?`,
    [ts, ts, teen.id],
  );
  res.json({ ok: true, status: "approved" });
}));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, name: brand.name, tagline: brand.tagline, payments: paymentsMode() });
});

app.get("/api/auth/config", (_req, res) => {
  res.json({
    googleConfigured: googleReady(),
    demoMode: demoModeEnabled(),
    demoResetOpen: demoResetOpen(),
    paymentsMode: paymentsMode(),
    apple: appleReady() ? "on" : "off",
    mailer: mailerMode(),
    backgroundCheck: backgroundCheckMode(),
    stripePublishableKey: publishableKey(),
    domain: brand.domain,
  });
});

app.post("/api/auth/register", h(async (req, res) => {
  const body = bodyOf(req);
  const email = assertEmail(body.email);
  const person = readPersonName(body);
  const phone = requiredPhone(body.phone);
  const password = String(body.password ?? "");
  const role = body.role === "sitter" ? "sitter" : body.role === "parent" ? "parent" : "";
  if (!role) throw new HttpError(400, "Choose member or service pro.");
  if (password.length < 8) throw new HttpError(400, "Use at least 8 characters for the password.");
  if (userByEmail(email)) throw new HttpError(409, "That email already has an account.");
  const listed = Array.isArray(body.categories) ? body.categories.map(String) : [];
  const category = String(body.category || listed[0] || (role === "sitter" ? brand.firstCategory : ""));
  const categories = role === "sitter" ? [...new Set(listed.length ? listed : [category])] : [];
  const ageConfirmed = body.ageConfirmed === true ? 1 : 0;
  if (role === "sitter" && categories.some((slug) => categoryBySlug(slug)?.ageGate) && !ageConfirmed) {
    throw new HttpError(400, "Babysitting providers confirm they are 18 or older.");
  }
  validateSignupAge(role, email, body, categories);
  const rateRaw = body.hourlyRateCents;
  const rate = rateRaw === undefined || rateRaw === null || rateRaw === "" ? null : Number(rateRaw);
  if (role === "sitter" && rate !== null && (!Number.isInteger(rate) || rate < 100)) {
    throw new HttpError(400, "Enter an hourly rate of at least $1.");
  }
  let stripe = optionalText(body.stripeAccountId, 40) || null;
  const id = uid("usr");
  if (role === "sitter") {
    if (body.payout === "test" || stripe === "test") stripe = `acct_mock_${id.replace(/^usr_/, "").slice(0, 18)}`;
    if (stripe && !/^acct_[A-Za-z0-9_]+$/.test(stripe)) {
      throw new HttpError(400, "A Stripe Connect account id starts with acct_.");
    }
  }
  const ts = now();
  let aged: ReturnType<typeof applySignupAge> | undefined;
  transaction(() => {
    run(
      `INSERT INTO users (id, email, password_hash, role, name, first_name, last_name, phone, auth_provider, age_confirmed, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'email', ?, ?)`,
      [id, email, hashPassword(password), role, person.name, person.firstName, person.lastName, phone, ageConfirmed, ts],
    );
    if (role === "sitter") {
      const chosen = cleanSubServices(body.subServices);
      for (const slug of categories) {
        if (!categoryBySlug(slug)) continue;
        const profile = slug === categories[0] && chosen.length ? JSON.stringify({ subServices: chosen }) : "{}";
        run(
          `INSERT INTO provider_services (id, user_id, category, profile_json, active, created_at) VALUES (?, ?, ?, ?, 1, ?)`,
          [uid("svc"), id, slug, profile, ts],
        );
      }
      const businessName = optionalText(body.businessName, 80) || null;
      const license = optionalText(body.license, 160) || null;
      const city = optionalText(body.city, 60) || null;
      run(
        `UPDATE users SET business_name = ?, company_name = ?, license_text = ?, phone = ?, city = ?, hourly_rate_cents = ?, stripe_account_id = ?
         WHERE id = ?`,
        [businessName, businessName, license, phone, city, rate, stripe, id],
      );
    } else if (optionalText(body.brokerage, 80) || optionalText(body.license, 160)) {
      run("UPDATE users SET brokerage = ?, license_text = ? WHERE id = ?", [
        optionalText(body.brokerage, 80) || null,
        optionalText(body.license, 160) || null,
        id,
      ]);
    }
    aged = applySignupAge(id, role, body, categories);
  });
  const user = userById(id)!;
  if (aged?.pending && aged.guardianEmail && aged.consentUrl) {
    const trades = servicesOf(id).map((service) => service.name).join(", ") || "a service";
    await sendMail({
      to: aged.guardianEmail,
      subject: `Approve ${user.name}'s ${brand.name} account`,
      text: `${user.name} is ${aged.age} and wants to offer ${trades} on ${brand.name}.\n\nTheir profile stays inside the private circles that invite them. You are copied on booking requests. Any payout account has to be held by an adult.\n\nApprove the account:\n${aged.consentUrl}\n`,
    });
  }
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
  touchActive(user.id);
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

app.post("/api/auth/magic/finish", h(async (req, res) => {
  const body = bodyOf(req);
  const token = requiredText(body.token, "Link", 200);
  const link = get<{ email: string; expires_at: string }>("SELECT email, expires_at FROM magic_links WHERE token = ?", [
    token,
  ]);
  if (!link || link.expires_at < now()) throw new HttpError(400, "That sign-in link expired. Request a new one.");
  if (userByEmail(link.email)) throw new HttpError(409, "That email already has an account. Open the link again to sign in.");
  const person = readPersonName(body);
  const phone = requiredPhone(body.phone);
  const role = body.role === "sitter" ? "sitter" : body.role === "parent" ? "parent" : "";
  if (!role) throw new HttpError(400, "Choose member or service pro.");
  const password = String(body.password ?? "");
  if (password && password.length < 8) throw new HttpError(400, "Use at least 8 characters for the password.");
  validateSignupAge(role, link.email, body, []);
  const id = uid("usr");
  let aged: ReturnType<typeof applySignupAge> | undefined;
  transaction(() => {
    run(
      `INSERT INTO users (id, email, password_hash, role, name, first_name, last_name, phone, auth_provider, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'email', ?)`,
      [id, link.email, password ? hashPassword(password) : null, role, person.name, person.firstName, person.lastName, phone, now()],
    );
    aged = applySignupAge(id, role, body, []);
    run("DELETE FROM magic_links WHERE token = ?", [token]);
  });
  const user = userById(id)!;
  if (aged?.pending && aged.guardianEmail && aged.consentUrl) {
    await sendMail({
      to: aged.guardianEmail,
      subject: `Approve ${user.name}'s ${brand.name} account`,
      text: `${user.name} is ${aged.age} and wants to join ${brand.name} as a service pro.\n\nApprove the account:\n${aged.consentUrl}\n`,
    });
  }
  res.status(201).json(authBody(user));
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
      const profile = (await profileRes.json()) as { email?: string; name?: string; given_name?: string; family_name?: string };
    if (!profile.email) return fail("Google didn't share an email address.");
    const email = normalizeEmail(profile.email);
    let user = userByEmail(email);
    if (!user) {
      const role = saved.role === "sitter" ? "sitter" : "parent";
      const id = uid("usr");
      const split = splitPersonName(profile.name || email.split("@")[0]);
      const firstName = String(profile.given_name ?? "").trim() || split.firstName;
      const lastName = String(profile.family_name ?? "").trim() || split.lastName;
      const name = joinPersonName(firstName, lastName) || profile.name || email.split("@")[0];
      run(
        `INSERT INTO users (id, email, role, name, first_name, last_name, auth_provider, created_at) VALUES (?, ?, ?, ?, ?, ?, 'google', ?)`,
        [id, email, role, name, firstName || null, lastName || null, now()],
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
  if (!demoModeEnabled()) throw new HttpError(403, "Demo sign-in is disabled.");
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
    author_id: string;
    author_name: string;
    author_role: string;
    short_name_only: number;
  }>(
    `SELECT r.id, r.stars, r.body, r.created_at, r.author_id, u.name AS author_name, u.role AS author_role, u.short_name_only
     FROM reviews r JOIN users u ON u.id = r.author_id
     WHERE r.subject_id = ? ORDER BY r.created_at DESC`,
    [user.id],
  ).map((row) => ({
    id: row.id,
    stars: row.stars,
    body: row.body,
    createdAt: row.created_at,
    authorName: shownMemberName(user.id, {
      id: row.author_id,
      name: row.author_name,
      role: row.author_role,
      short_name_only: row.short_name_only,
    }),
    authorRole: row.author_role,
  }));
  res.json({
    user: userDto(user, "self"),
    children: user.role === "parent" ? childrenOf(user.id) : [],
    reviews,
  });
});

app.get("/api/service-area/options", (_req, res) => {
  res.json({ counties: suggestedCounties, cities: suggestedCities });
});

app.get("/api/circle-area/options", (_req, res) => {
  res.json({ areas: suggestedCircleAreas });
});

app.put("/api/me/service-area", requireAuth, h((req, res) => {
  const user = me(req);
  if (user.role !== "sitter") throw new HttpError(403, "Service areas are for providers.");
  let area;
  try {
    area = parseServiceArea(bodyOf(req));
  } catch (error) {
    throw new HttpError(400, error instanceof Error ? error.message : "That service area isn't valid.");
  }
  run("UPDATE users SET service_area_json = ? WHERE id = ?", [JSON.stringify(area), user.id]);
  res.json({ user: userDto(userById(user.id)!, "self"), serviceArea: area });
}));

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
  if ("firstName" in body || "lastName" in body || "name" in body) {
    const person = readPersonName({
      firstName: "firstName" in body ? body.firstName : user.first_name,
      lastName: "lastName" in body ? body.lastName : user.last_name,
      name: "name" in body ? body.name : undefined,
    });
    set("first_name", person.firstName);
    set("last_name", person.lastName);
    set("name", person.name);
  }
  if ("shortNameOnly" in body) {
    if (user.role !== "parent") throw new HttpError(403, "Short names are a member privacy option.");
    set("short_name_only", body.shortNameOnly === true || body.shortNameOnly === 1 || body.shortNameOnly === "1" ? 1 : 0);
  }
  if ("phone" in body) set("phone", requiredPhone(body.phone));
  if ("address" in body) set("address", optionalText(body.address, 120) || null);
  if ("city" in body) set("city", optionalText(body.city, 60) || null);
  if ("state" in body) set("state", optionalText(body.state, 40) || null);
  if ("zip" in body) set("zip", optionalText(body.zip, 12) || null);
    if ("household" in body) set("household", optionalText(body.household, 40) || null);
    if ("brokerage" in body) set("brokerage", optionalText(body.brokerage, 80) || null);
    if ("license" in body) set("license_text", optionalText(body.license, 160) || null);
  if ("facebookUrl" in body || "instagramUrl" in body) {
    if (proIsMinor(user)) throw new HttpError(403, "Social profiles are for members and pros who are 18 or older.");
    if ("facebookUrl" in body) set("facebook_url", normalizeSocialUrl("facebook", body.facebookUrl));
    if ("instagramUrl" in body) set("instagram_url", normalizeSocialUrl("instagram", body.instagramUrl));
  }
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
    const careOnly = providerIsCareOnly(user.id);
    if ("bio" in body) set("bio", optionalText(body.bio, 600) || null);
    if (!careOnly && "companyName" in body) {
      const company = optionalText(body.companyName, 80) || null;
      set("company_name", company);
      set("business_name", company);
    }
    if (!careOnly && "website" in body) set("website", websiteValue(body.website));
    if ("pricingMode" in body || "hourlyRateCents" in body || "priceMinCents" in body || "priceMaxCents" in body || "estimateNote" in body) {
      let modeRaw = "pricingMode" in body ? body.pricingMode : user.pricing_mode;
      if (careOnly && modeRaw === "estimate") modeRaw = "hourly";
      if ("pricingMode" in body && modeRaw !== "hourly" && modeRaw !== "per_job" && modeRaw !== "estimate") {
        throw new HttpError(400, "Pick by the hour, by the job, or estimate needed.");
      }
      const mode = normalizePricingMode(modeRaw);
      const readBound = (key: "priceMinCents" | "priceMaxCents", current: number | null) => {
        if (!(key in body)) return current;
        const raw = body[key];
        if (raw === null || raw === "") return null;
        const amount = Number(raw);
        if (!Number.isInteger(amount) || amount < 100) throw new HttpError(400, "Enter a price of at least $1.");
        return amount;
      };
      let nextRate = user.hourly_rate_cents;
      if ("hourlyRateCents" in body) {
        const raw = body.hourlyRateCents;
        if (raw === null || raw === "") nextRate = null;
        else {
          const rate = Number(raw);
          if (!Number.isInteger(rate) || rate < 100) throw new HttpError(400, "Enter a price of at least $1.");
          nextRate = rate;
        }
      }
      const nextMin = readBound("priceMinCents", user.price_min_cents);
      const nextMax = readBound("priceMaxCents", user.price_max_cents);
      if ((nextMin && !nextMax) || (!nextMin && nextMax)) {
        throw new HttpError(400, "Enter both ends of the range, or leave the range blank.");
      }
      if (nextMin && nextMax && nextMin > nextMax) throw new HttpError(400, "The low price should be less than the high price.");
      if (mode !== "estimate" && !(nextRate && nextRate >= 100) && !(nextMin && nextMin >= 100)) {
        throw new HttpError(400, "Enter a price of at least $1.");
      }
      if ("pricingMode" in body) set("pricing_mode", mode);
      if ("hourlyRateCents" in body) set("hourly_rate_cents", nextRate);
      if (mode === "estimate") {
        set("price_min_cents", null);
        set("price_max_cents", null);
      } else {
        if ("priceMinCents" in body) set("price_min_cents", nextMin);
        if ("priceMaxCents" in body) set("price_max_cents", nextMax);
      }
      if (!careOnly && "estimateNote" in body) set("estimate_note", optionalText(body.estimateNote, 140) || null);
    }
    if (careOnly && "maxKids" in body) {
      const max = Number(body.maxKids);
      if (!Number.isInteger(max) || max < 1 || max > 8) throw new HttpError(400, "Max kids should be from 1 to 8.");
      set("max_kids", max);
    }
    const flag = (value: unknown) => (value === true || value === 1 || value === "1" ? 1 : 0);
    if (careOnly && "cpr" in body) set("cpr_certified", flag(body.cpr));
    if (careOnly && "firstAid" in body) set("first_aid", flag(body.firstAid));
    if (careOnly && "transportation" in body) set("own_transportation", flag(body.transportation));
    if (careOnly && "pets" in body) set("ok_with_pets", flag(body.pets));
    if (proIsMinor(user)) set("discoverable_outside_circles", 0);
    else if ("discoverableOutsideCircles" in body) {
      set("discoverable_outside_circles", body.discoverableOutsideCircles === true || body.discoverableOutsideCircles === 1 ? 1 : 0);
    }
    if (proIsMinor(user) && ("licenseNumber" in body || "licenseState" in body || "insured" in body || "insuranceCarrier" in body || "priceRangeLabel" in body || "freeEstimates" in body || "typicalReplyLabel" in body || "inspectbidOptIn" in body || "licenseType" in body)) {
      throw new HttpError(403, "License and pricing details are for pros who are 18 or older.");
    }
    if (careOnly && ("licenseNumber" in body || "licenseState" in body || "licenseType" in body || "insured" in body || "insuranceCarrier" in body || "inspectbidOptIn" in body || "coiExpiresOn" in body || "coiCoverageType" in body)) {
      throw new HttpError(403, "Babysitters do not use license, insurance, or InspectBid tools.");
    }
    if (!proIsMinor(user)) {
      let licenseChanged = false;
      if (!careOnly && "licenseNumber" in body) {
        const next = optionalText(body.licenseNumber, 40) || null;
        set("license_number", next);
        if ((user.license_number || "") !== (next || "")) licenseChanged = true;
      }
      if (!careOnly && "licenseType" in body) {
        const nextType = optionalText(body.licenseType, 8).toUpperCase() || null;
        set("license_type", nextType);
        if ((user.license_type || "") !== (nextType || "")) licenseChanged = true;
      }
      if (licenseChanged) {
        set("license_verified", 0);
        set("license_verified_at", null);
        set("license_status", null);
      }
      if (!careOnly && "inspectbidOptIn" in body) set("inspectbid_opt_in", flag(body.inspectbidOptIn));
      if (!careOnly && "licenseState" in body) {
        const state = optionalText(body.licenseState, 2).toUpperCase();
        if (state && !/^[A-Z]{2}$/.test(state)) throw new HttpError(400, "Use a two-letter state, like FL.");
        set("license_state", state || null);
      }
      if (!careOnly && "insuranceCarrier" in body) set("insurance_carrier", optionalText(body.insuranceCarrier, 80) || null);
      if (!careOnly && "priceRangeLabel" in body) set("price_range_label", optionalText(body.priceRangeLabel, 80) || null);
      if (!careOnly && "freeEstimates" in body) set("free_estimates", flag(body.freeEstimates));
      if ("typicalReplyLabel" in body) set("typical_reply_label", optionalText(body.typicalReplyLabel, 80) || null);
    }
    if ("showTopProBadge" in body) {
      const on = body.showTopProBadge === true || body.showTopProBadge === 1 || body.showTopProBadge === "1";
      set("show_top_pro_badge", on ? 1 : 0);
    }
    if ("stripeAccountId" in body) {
      const account = optionalText(body.stripeAccountId, 40);
      if (account && !/^acct_[A-Za-z0-9_]+$/.test(account)) {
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

async function storedPhoto(value: unknown) {
  const photo = String(value ?? "").trim();
  if (!photo) throw new HttpError(400, "Add a photo.");
  if (photo.startsWith("data:image/")) {
    try {
      return await saveDataUrl(photo);
    } catch (error) {
      throw new HttpError(400, error instanceof Error ? error.message : "That photo could not be saved.");
    }
  }
  if (photo.startsWith("/api/uploads/") || photo.startsWith("/gallery/")) return photo.slice(0, 300);
  throw new HttpError(400, "Use a photo from this device.");
}

app.get("/api/me/gallery", requireAuth, (req, res) => {
  const user = me(req);
  if (user.role !== "sitter" || providerIsCareOnly(user.id)) {
    res.json({ photos: [] });
    return;
  }
  res.json({ photos: galleryFor(user.id) });
});

app.post("/api/me/gallery", requireAuth, h(async (req, res) => {
  const user = me(req);
  if (user.role !== "sitter") throw new HttpError(403, "Work photos are for pros.");
  if (providerIsCareOnly(user.id)) throw new HttpError(403, "Work photos are for home and trade pros.");
  const count = Number(get<{ n: number }>("SELECT COUNT(*) AS n FROM pro_gallery_photos WHERE provider_id = ?", [user.id])?.n ?? 0);
  if (count >= 6) throw new HttpError(400, "A gallery holds up to 6 photos.");
  const body = bodyOf(req);
  const kind = body.kind === "before" || body.kind === "after" ? body.kind : "work";
  const id = uid("gal");
  run(
    "INSERT INTO pro_gallery_photos (id, provider_id, photo_url, caption, kind, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    [id, user.id, await storedPhoto(body.photoUrl), optionalText(body.caption, 140) || null, kind, now()],
  );
  res.status(201).json({ photos: galleryFor(user.id) });
}));

app.delete("/api/me/gallery/:id", requireAuth, (req, res) => {
  const result = run("DELETE FROM pro_gallery_photos WHERE id = ? AND provider_id = ?", [req.params.id, me(req).id]);
  if (!changed(result)) {
    res.status(404).json({ error: "That photo isn't in your gallery." });
    return;
  }
  res.json({ photos: galleryFor(me(req).id) });
});

function ensureDirectThread(clientId: string, providerId: string) {
  const existing = get<{ id: string }>(
    "SELECT id FROM threads WHERE booking_id IS NULL AND client_id = ? AND provider_id = ?",
    [clientId, providerId],
  );
  if (existing) return existing.id;
  const id = uid("thr");
  run("INSERT INTO threads (id, booking_id, client_id, provider_id, created_at) VALUES (?, NULL, ?, ?, ?)", [
    id,
    clientId,
    providerId,
    now(),
  ]);
  return id;
}

function quotePro(user: UserRow, providerId: string, clubId: string | null) {
  const provider = userById(providerId);
  if (!provider || provider.role !== "sitter" || !accountIsActive(provider)) throw new HttpError(404, "That pro doesn't exist.");
  if (provider.id === user.id) throw new HttpError(400, "Pick someone else.");
  if (proIsMinor(provider)) throw new HttpError(400, "Quote requests go to adult pros.");
  if (clubId) {
    if (!isMember(user.id, clubId)) throw new HttpError(403, "That circle is private.");
    if (!isProvider(provider.id, clubId)) throw new HttpError(400, "Choose pros from this circle.");
  } else if (
    sharedClubIds(user.id, provider.id).length === 0 &&
    !agentBusinessIds(user.id).some((id) => isProvider(provider.id, id))
  ) {
    throw new HttpError(400, "Choose pros your circles already trust.");
  }
  return provider;
}

app.get("/api/quote-requests", requireAuth, (req, res) => {
  const user = me(req);
  const sent = all<{
    id: string;
    description: string;
    category: string;
    category_name: string | null;
    created_at: string;
    provider_id: string;
    provider_name: string;
    thread_id: string;
  }>(
    `SELECT q.id, q.description, q.category, sc.name AS category_name, q.created_at,
            r.provider_id, u.name AS provider_name, r.thread_id
     FROM quote_requests q
     JOIN quote_request_recipients r ON r.request_id = q.id
     JOIN users u ON u.id = r.provider_id
     LEFT JOIN service_categories sc ON sc.slug = q.category
     WHERE q.client_id = ?
     ORDER BY q.created_at DESC`,
    [user.id],
  );
  const received = all<{
    id: string;
    description: string;
    category: string;
    category_name: string | null;
    created_at: string;
    client_name: string;
    thread_id: string;
  }>(
    `SELECT q.id, q.description, q.category, sc.name AS category_name, q.created_at, u.name AS client_name, r.thread_id
     FROM quote_request_recipients r
     JOIN quote_requests q ON q.id = r.request_id
     JOIN users u ON u.id = q.client_id
     LEFT JOIN service_categories sc ON sc.slug = q.category
     WHERE r.provider_id = ?
     ORDER BY q.created_at DESC`,
    [user.id],
  );
  const photosOf = (id: string) =>
    all<{ photo_url: string }>("SELECT photo_url FROM quote_request_photos WHERE request_id = ?", [id]).map((row) => row.photo_url);
  res.json({
    sent: sent.map((row) => ({
      id: row.id,
      description: row.description,
      category: row.category,
      categoryName: row.category_name,
      createdAt: row.created_at,
      providerId: row.provider_id,
      providerName: row.provider_name,
      threadId: row.thread_id,
      photos: photosOf(row.id),
    })),
    received: received.map((row) => ({
      id: row.id,
      description: row.description,
      category: row.category,
      categoryName: row.category_name,
      createdAt: row.created_at,
      fromName: row.client_name,
      threadId: row.thread_id,
      photos: photosOf(row.id),
    })),
  });
});

app.post("/api/quote-requests", requireAuth, h(async (req, res) => {
  const user = me(req);
  if (!accountIsActive(user)) throw new HttpError(403, "A parent or guardian still needs to approve this account.");
  const body = bodyOf(req);
  const description = requiredText(body.description, "Job description", 800);
  const category = requiredText(body.category, "Trade", 40);
  if (!categoryBySlug(category)) throw new HttpError(400, "Pick a trade.");
  const clubId = optionalText(body.clubId, 40) || null;
  if (clubId) loadClub(clubId);
  const ids = Array.isArray(body.providerIds) ? [...new Set(body.providerIds.map((id) => String(id)))] : [];
  if (ids.length < 1 || ids.length > 3) throw new HttpError(400, "Choose 1 to 3 pros.");
  const photos = Array.isArray(body.photos) ? body.photos : [];
  if (photos.length > 2) throw new HttpError(400, "Attach up to 2 photos.");
  const providers = ids.map((id) => quotePro(user, id, clubId));
  const savedPhotos: string[] = [];
  for (const photo of photos) savedPhotos.push(await storedPhoto(photo));
  const id = uid("qreq");
  const ts = now();
  run("INSERT INTO quote_requests (id, client_id, club_id, category, description, created_at) VALUES (?, ?, ?, ?, ?, ?)", [
    id,
    user.id,
    clubId,
    category,
    description,
    ts,
  ]);
  for (const photo of savedPhotos) {
    run("INSERT INTO quote_request_photos (id, request_id, photo_url) VALUES (?, ?, ?)", [uid("qpic"), id, photo]);
  }
  const categoryName = categoryBySlug(category)?.name ?? "a job";
  const recipients = providers.map((provider) => {
    const threadId = ensureDirectThread(user.id, provider.id);
    const lines = [`Quote request · ${categoryName}`, "", description];
    for (const photo of savedPhotos) lines.push("", `Photo: ${photo}`);
    run("INSERT INTO messages (id, thread_id, sender_id, body, created_at) VALUES (?, ?, ?, ?, ?)", [
      uid("msg"),
      threadId,
      user.id,
      lines.join("\n"),
      ts,
    ]);
    run(
      "INSERT INTO quote_request_recipients (id, request_id, provider_id, thread_id, created_at) VALUES (?, ?, ?, ?, ?)",
      [uid("qto"), id, provider.id, threadId, ts],
    );
    notify(provider.id, `${user.name} asked you for a quote.`, `/inbox/${threadId}`);
    return { providerId: provider.id, name: provider.name, threadId };
  });
  res.status(201).json({ id, recipients });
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
  const gender = childGender(body.gender);
  const id = uid("child");
  run(
    `INSERT INTO children (id, parent_id, name, age, gender, allergies, medications, notes, bedtime)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, user.id, name, age, gender, optionalText(body.allergies, 200), optionalText(body.medications, 200), optionalText(body.notes, 400), bedtime],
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
  const gender = childGender(body.gender);
  run(
    `UPDATE children SET name = ?, age = ?, gender = ?, allergies = ?, medications = ?, notes = ?, bedtime = ? WHERE id = ?`,
    [name, age, gender, optionalText(body.allergies, 200), optionalText(body.medications, 200), optionalText(body.notes, 400), bedtime, existing.id],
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
     FROM service_categories WHERE active = 1 ORDER BY sort_order`,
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
    subServices: categoryBySlug(row.slug)?.subServices ?? [],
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
  const activity = all<{ id: string; message: string; href: string | null; createdAt: string; readAt: string | null }>(
    "SELECT id, message, href, created_at AS createdAt, read_at AS readAt FROM activity WHERE user_id = ? ORDER BY created_at DESC LIMIT 12",
    [user.id],
  );
  const unreadNotifications = Number(
    get<{ n: number }>("SELECT COUNT(*) AS n FROM activity WHERE user_id = ? AND read_at IS NULL", [user.id])?.n ?? 0,
  );
  const clubs = clubsFor(user);
  res.json({
    user: userDto(user, "self"),
    children: user.role === "parent" ? childrenOf(user.id) : [],
    clubs,
    overlaps: user.role === "sitter" ? [] : overlapsFor(clubs, user),
    bookings,
    offerings,
    activity,
    unreadNotifications,
    feed: user.role === "parent" ? circleFeed(user.id) : [],
    reach: user.role === "sitter" ? providerNetwork(user.id) : null,
    morning: user.role === "sitter" ? morningSummary(user.id) : null,
    coiReminder: user.role === "sitter" ? coiReminderFor(user) : null,
  });
});

app.post("/api/demo/reset", h((req, res) => {
  const status = demoResetStatus(process.env, req.header("x-demo-reset-token") || undefined);
  if (status === 403) throw new HttpError(403, "Demo reset is only available in demo mode.");
  if (status === 401) throw new HttpError(401, "Demo reset token required.");
  resetDemo();
  res.json({ ok: true, resetAt: new Date().toISOString() });
}));

app.get("/api/clubs", requireAuth, (req, res) => {
  const user = me(req);
  const clubs = clubsFor(user);
  res.json({ clubs, overlaps: user.role === "sitter" ? [] : overlapsFor(clubs, user) });
});

app.post("/api/clubs", requireAuth, h((req, res) => {
  const user = me(req);
  if (user.role === "sitter") {
    throw new HttpError(403, "Only members can create circles. Pros join circles by invitation.");
  }
  const body = bodyOf(req);
  if (!String(user.email ?? "").trim()) throw new HttpError(400, "Add your email before creating a circle.");
  let creatorPhone = String(user.phone ?? "").trim();
  if (!creatorPhone && "creatorPhone" in body) {
    creatorPhone = requiredPhone(body.creatorPhone);
    run("UPDATE users SET phone = ? WHERE id = ?", [creatorPhone, user.id]);
  }
  if (!creatorPhone) throw new HttpError(400, "Add your phone number before creating a circle.");
  const name = requiredText(body.name, "Circle name", 80);
  const description = optionalText(body.description, 280);
  const context = optionalText(body.context, 40);
  const requested = context === "agents" ? "agents" : optionalText(body.category, 40) || "friends";
  const group = circleGroup(requested);
  if (!group) throw new HttpError(400, "Pick who this circle is for.");
  const id = uid("club");
  const ts = now();
  const color = "color" in body && String(body.color ?? "").trim() ? String(body.color).trim() : null;
  if (color && !isCircleColor(color)) throw new HttpError(400, "Pick a circle color.");
  let area: string | null;
  try {
    area = parseCircleArea(body.area ?? body.city, user.city ? `${user.city}${user.state ? `, ${user.state}` : ""}` : null);
  } catch (error) {
    throw new HttpError(400, error instanceof Error ? error.message : "Name the Area / City this circle covers.");
  }
  const city = cityFromArea(area) || user.city;
  const agents = group.slug === "agents";
  try {
    run(
      "INSERT INTO clubs (id, name, description, category, city, area, created_by, created_at, color, kind, join_policy, invite_policy, hide_members) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'auto', ?, ?)",
      [
        id,
        name,
        description,
        group.slug,
        city,
        area,
        user.id,
        ts,
        color,
        agents ? "agents" : "friends",
        agents ? "owners" : "members",
        agents || group.slug === "business" ? 1 : 0,
      ],
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/FOREIGN KEY/i.test(message)) throw new HttpError(400, "Pick who this circle is for.");
    throw error;
  }
  run("INSERT INTO club_members (id, club_id, user_id, is_admin, created_at) VALUES (?, ?, ?, 1, ?)", [
    uid("mem"),
    id,
    user.id,
    ts,
  ]);
  const club = clubsFor(user).find((item) => item.id === id) ?? {
    id,
    name,
    description: description ?? "",
    category: group.slug,
    categoryName: group.name,
    city,
    area,
    kind: agents ? ("agents" as const) : ("friends" as const),
    businessName: null,
    joinPolicy: "auto" as const,
    invitePolicy: agents ? ("owners" as const) : ("members" as const),
    isAdmin: true,
    memberCount: 1,
    sitterCount: 0,
    color,
    pros: [],
  };
  res.status(201).json({ club });
}));

function loadClub(id: string) {
  const club = get<{
    id: string;
    name: string;
    description: string | null;
    category: string;
    city: string | null;
    area: string | null;
    created_by: string;
    created_at: string;
    kind: string | null;
    join_policy: string | null;
    invite_policy: string | null;
    business_name: string | null;
    parent_club_id: string | null;
    color: string | null;
    hide_members: number | null;
  }>("SELECT * FROM clubs WHERE id = ?", [id]);
  if (!club) throw new HttpError(404, "That circle doesn't exist.");
  return club;
}

function isBusinessClub(club: { kind: string | null }) {
  return club.kind === "business";
}

function serviceForCircle(club: { category: string; kind: string | null }, body: Record<string, unknown>) {
  if (circleIsSocial(club.category) || privateClub(club.kind)) {
    const requested = optionalText(body.category, 40) || brand.firstCategory;
    if (!categoryBySlug(requested)) throw new HttpError(400, "Pick a service.");
    return requested;
  }
  if (!categoryBySlug(club.category)) throw new HttpError(400, "Pick a service.");
  return club.category;
}

function canInvite(user: UserRow, club: { id: string; invite_policy: string | null }) {
  if (!isMember(user.id, club.id)) return false;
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

function importablePros(userId: string, clubId: string) {
  const rows = all<{
    id: string;
    name: string;
    photo_url: string | null;
    company_name: string | null;
    business_name: string | null;
    source_id: string;
    source_name: string;
  }>(
    `SELECT u.id, u.name, u.photo_url, u.company_name, u.business_name, src.id AS source_id, src.name AS source_name
     FROM club_providers cp
     JOIN users u ON u.id = cp.provider_id
     JOIN clubs src ON src.id = cp.club_id
     WHERE cp.club_id != ?
       AND cp.club_id IN (
         SELECT club_id FROM club_members WHERE user_id = ?
         UNION
         SELECT parent.id FROM clubs parent
         JOIN clubs agents ON agents.parent_club_id = parent.id AND agents.kind = 'agents'
         JOIN club_members cm ON cm.club_id = agents.id AND cm.user_id = ?
       )
       AND NOT EXISTS (
         SELECT 1 FROM club_providers have
         WHERE have.club_id = ? AND have.provider_id = u.id
       )
     ORDER BY u.name, src.name`,
    [clubId, userId, userId, clubId],
  );
  const services = new Map<string, { slug: string; name: string }[]>();
  const ids = [...new Set(rows.map((row) => row.id))];
  if (ids.length) {
    const marks = ids.map(() => "?").join(", ");
    for (const row of all<{ user_id: string; slug: string; name: string }>(
      `SELECT ps.user_id, sc.slug, sc.name
       FROM provider_services ps
       JOIN service_categories sc ON sc.slug = ps.category
       WHERE ps.active = 1 AND ps.user_id IN (${marks})
       ORDER BY sc.sort_order, sc.name`,
      ids,
    )) {
      const list = services.get(row.user_id) ?? [];
      if (!list.some((item) => item.slug === row.slug)) list.push({ slug: row.slug, name: row.name });
      services.set(row.user_id, list);
    }
  }
  return rows.map((row) => {
    const trades = services.get(row.id) ?? [];
    return {
      id: row.id,
      name: row.name,
      companyName: companyLabel(row),
      photoUrl: row.photo_url,
      sourceId: row.source_id,
      sourceName: row.source_name,
      services: trades,
      serviceLabel: trades.map((trade) => trade.name).join(" · "),
    };
  });
}

function assertClubViewer(user: UserRow, clubId: string) {
  if (user.role === "admin" || isMember(user.id, clubId) || isProvider(user.id, clubId)) return;
  if (agentBusinessIds(user.id).includes(clubId)) return;
  throw new HttpError(403, "That circle is private.");
}

app.get("/api/clubs/:id", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  assertClubViewer(user, club.id);
  const category = get<{ name: string }>("SELECT name FROM service_categories WHERE slug = ?", [club.category]);
  const categoryName = circleGroup(club.category)?.name ?? category?.name ?? club.category;
  const proViewer = user.role === "sitter";
  const parentViewer = isMember(user.id, club.id) && !proViewer;
  const adminViewer = user.role === "admin" || isAdmin(user.id, club.id);
  const business = isBusinessClub(club);
  const agents = club.kind === "agents";
  const hideMembers = club.hide_members === 1;
  const hiddenPeople = hideMembers && !adminViewer;
  const seesAllNames = adminViewer;
  // Members who hid their profile in this circle (admins, and the member themself, still see the name).
  const hiddenProfiles = new Set(
    all<{ user_id: string }>("SELECT user_id FROM club_members WHERE club_id = ? AND hide_profile = 1", [club.id]).map(
      (row) => row.user_id,
    ),
  );
  const nameHidden = (memberId: string) =>
    !seesAllNames && memberId !== user.id && (hideMembers || hiddenProfiles.has(memberId));
  const myProfileHidden =
    get<{ hide_profile: number }>("SELECT hide_profile FROM club_members WHERE club_id = ? AND user_id = ?", [
      club.id,
      user.id,
    ])?.hide_profile === 1;
  const memberCount = Number(get<{ n: number }>("SELECT COUNT(*) AS n FROM club_members WHERE club_id = ?", [club.id])?.n ?? 0);
  const members = proViewer || hiddenPeople
    ? []
    : all<{
        id: string;
        name: string;
        photo_url: string | null;
        city: string | null;
        is_admin: number;
        hide_profile: number;
        referrer_id: string | null;
        referrer_name: string | null;
        referrer_role: string | null;
        referrer_short_name_only: number | null;
        role: UserRow["role"];
        short_name_only: number;
        date_of_birth: string | null;
        guardian_consent_status: string | null;
        facebook_url: string | null;
        instagram_url: string | null;
        created_at: string;
      }>(
        `SELECT u.id, u.name, u.photo_url, u.city, u.role, u.short_name_only, u.date_of_birth, u.guardian_consent_status,
                u.facebook_url, u.instagram_url, u.created_at, cm.is_admin, cm.hide_profile, cm.referrer_id,
                ref.name AS referrer_name, ref.role AS referrer_role, ref.short_name_only AS referrer_short_name_only
         FROM club_members cm
         JOIN users u ON u.id = cm.user_id
         LEFT JOIN users ref ON ref.id = cm.referrer_id
         WHERE cm.club_id = ? ORDER BY cm.is_admin DESC, u.name`,
        [club.id],
      )
        .filter((row) => seesAllNames || row.id === user.id || row.hide_profile !== 1)
        .map((row) => {
        const minor = proIsMinor(row);
        return {
          id: row.id,
          name: shownMemberName(user.id, row),
          profileHidden: row.hide_profile === 1,
          photoUrl: row.photo_url,
          city: row.city,
          isAdmin: row.is_admin === 1,
          facebookUrl: minor ? null : row.facebook_url,
          instagramUrl: minor ? null : row.instagram_url,
          referredBy: row.referrer_id
            ? {
                id: row.referrer_id,
                name: shownMemberName(user.id, {
                  id: row.referrer_id,
                  name: row.referrer_name,
                  role: row.referrer_role,
                  short_name_only: row.referrer_short_name_only,
                }),
              }
            : null,
          createdAt: row.created_at,
        };
      });
  const providerSource = agents && club.parent_club_id ? loadClub(club.parent_club_id) : club;
  const recommendedBy = privateClub(providerSource.kind) ? providerSource.business_name || providerSource.name : null;
  const vouchesByProvider = new Map<string, { name: string; body: string; mine: boolean; priceSentiment?: string | null; tags: VouchTag[] }[]>();
  const myVouches = new Set(
    all<{ provider_id: string }>("SELECT provider_id FROM vouches WHERE club_id = ? AND voucher_id = ?", [
      providerSource.id,
      user.id,
    ]).map((row) => row.provider_id),
  );
  if (!proViewer) {
    for (const vouch of all<{ provider_id: string; voucher_id: string; body: string; name: string; role: string; short_name_only: number; price_sentiment: string | null; tags_json: string | null }>(
      `SELECT v.provider_id, v.voucher_id, v.body, v.price_sentiment, v.tags_json, u.name, u.role, u.short_name_only
       FROM vouches v JOIN users u ON u.id = v.voucher_id
       WHERE v.club_id = ?
       ORDER BY v.created_at DESC`,
      [providerSource.id],
    )) {
      const list = vouchesByProvider.get(vouch.provider_id) ?? [];
      list.push({
        name: nameHidden(vouch.voucher_id)
          ? "A circle member"
          : shownMemberName(user.id, { id: vouch.voucher_id, name: vouch.name, role: vouch.role, short_name_only: vouch.short_name_only }),
        priceSentiment: vouch.price_sentiment,
        tags: parseVouchTags(vouch.tags_json),
        body: vouch.body,
        mine: vouch.voucher_id === user.id,
      });
      vouchesByProvider.set(vouch.provider_id, list);
    }
  }
  const flagsByProvider = new Map<string, { name: string; note: string; createdAt: string }[]>();
  if (adminViewer) {
    for (const flag of all<{ provider_id: string; user_id: string; note: string; created_at: string; name: string; role: string; short_name_only: number }>(
      `SELECT f.provider_id, f.user_id, f.note, f.created_at, u.name, u.role, u.short_name_only
       FROM pro_flags f JOIN users u ON u.id = f.user_id
       WHERE f.club_id = ?
       ORDER BY f.created_at DESC`,
      [providerSource.id],
    )) {
      const list = flagsByProvider.get(flag.provider_id) ?? [];
      list.push({
        name: shownMemberName(user.id, { id: flag.user_id, name: flag.name, role: flag.role, short_name_only: flag.short_name_only }),
        note: flag.note,
        createdAt: flag.created_at,
      });
      flagsByProvider.set(flag.provider_id, list);
    }
  }
  const myFlags = new Set(
    all<{ provider_id: string }>("SELECT provider_id FROM pro_flags WHERE club_id = ? AND user_id = ?", [
      providerSource.id,
      user.id,
    ]).map((row) => row.provider_id),
  );
  const hiddenIds = new Set(
    parentViewer
      ? all<{ provider_id: string }>("SELECT provider_id FROM pro_hides WHERE club_id = ? AND user_id = ?", [
          providerSource.id,
          user.id,
        ]).map((row) => row.provider_id)
      : [],
  );
  const managesPros = isAdmin(user.id, club.id) || isAdmin(user.id, providerSource.id);
  const providerRows = all<{
    id: string;
    name: string;
    photo_url: string | null;
    hourly_rate_cents: number | null;
    pricing_mode: string | null;
    price_min_cents: number | null;
    price_max_cents: number | null;
    estimate_note: string | null;
    service_area_json: string | null;
    note: string | null;
    added_by: string | null;
    shared_from_club_id: string | null;
    shared_from_name: string | null;
    account_status: string | null;
    role: UserRow["role"];
    date_of_birth: string | null;
    guardian_consent_status: string | null;
    facebook_url: string | null;
    instagram_url: string | null;
    license_number: string | null;
    insured: number;
    price_range_label: string | null;
    free_estimates: number;
    typical_reply_label: string | null;
    company_name: string | null;
    business_name: string | null;
    license_verified: number;
    license_type: string | null;
    coi_expires_on: string | null;
    coi_status: string | null;
  }>(
    `SELECT u.id, u.name, u.photo_url, u.hourly_rate_cents, u.pricing_mode, u.price_min_cents, u.price_max_cents,
            u.estimate_note, u.service_area_json, u.account_status, u.role,
            u.company_name, u.business_name,
            u.date_of_birth, u.guardian_consent_status, u.facebook_url, u.instagram_url, u.license_number,
            u.insured, u.price_range_label, u.free_estimates, u.typical_reply_label,
            u.license_verified, u.license_type, u.coi_expires_on, u.coi_status,
            cp.note, cp.added_by, cp.shared_from_club_id, src.name AS shared_from_name
     FROM club_providers cp
     JOIN users u ON u.id = cp.provider_id
     LEFT JOIN clubs src ON src.id = cp.shared_from_club_id
     WHERE cp.club_id = ? ORDER BY u.name`,
    [providerSource.id],
  );
  const servicesByProvider = new Map<string, { slug: string; name: string; rateLabel: string; subServices: string[] }[]>();
  if (providerRows.length && !proViewer) {
    const marks = providerRows.map(() => "?").join(", ");
    for (const row of all<{ user_id: string; slug: string; name: string; rate_label: string; profile_json: string }>(
      `SELECT ps.user_id, sc.slug, sc.name, sc.rate_label, ps.profile_json
       FROM provider_services ps
       JOIN service_categories sc ON sc.slug = ps.category
       WHERE ps.active = 1 AND ps.user_id IN (${marks})
       ORDER BY sc.sort_order`,
      providerRows.map((row) => row.id),
    )) {
      const list = servicesByProvider.get(row.user_id) ?? [];
      list.push({
        slug: row.slug,
        name: row.name,
        rateLabel: row.rate_label,
        subServices: cleanSubServices(JSON.parse(row.profile_json || "{}").subServices),
      });
      servicesByProvider.set(row.user_id, list);
    }
  }
  const badges = topProMap(providerRows.map((row) => row.id));
  const providers = proViewer ? [] : providerRows.filter((row) => (row.account_status || "active") === "active" || row.id === user.id || user.role === "admin").map((row) => {
    const services = servicesByProvider.get(row.id) ?? [];
    const careOnly = isCareOnly(services.map((service) => service.slug));
    const trust = publicTrust(row);
    const mode = careOnly && normalizePricingMode(row.pricing_mode) === "estimate" ? "hourly" : normalizePricingMode(row.pricing_mode);
    return {
    id: row.id,
    name: row.name,
    companyName: careOnly ? null : companyLabel(row),
    photoUrl: row.photo_url,
    hourlyRateCents: row.hourly_rate_cents,
    pricingMode: mode,
    priceMinCents: row.price_min_cents,
    priceMaxCents: row.price_max_cents,
    estimateNote: careOnly ? null : row.estimate_note,
    priceLabel: priceHeadline({
      pricingMode: mode,
      hourlyRateCents: row.hourly_rate_cents,
      priceMinCents: row.price_min_cents,
      priceMaxCents: row.price_max_cents,
    }),
    areaLine: areaLine(storedArea(row.service_area_json)),
    coverage: coverageForCircleArea(storedArea(row.service_area_json), club.area || club.city),
    note: parentViewer && !hiddenPeople ? row.note : null,
    addedByMe: row.added_by === user.id,
    recommendedBy,
    sharedFrom:
      row.shared_from_club_id && parentViewer
        ? isMember(user.id, row.shared_from_club_id) || agentBusinessIds(user.id).includes(row.shared_from_club_id)
          ? row.shared_from_name
          : "another circle"
        : null,
    vouches: vouchesByProvider.get(row.id) ?? [],
    vouchTags: rollupVouchTags([
      ...(parentViewer ? trustFor(row.id, user.id).vouches.map((vouch) => vouch.tags) : []),
      ...(privateClub(providerSource.kind) || !parentViewer
        ? (vouchesByProvider.get(row.id) ?? []).map((vouch) => vouch.tags)
        : []),
    ]),
    vouchedByMe: myVouches.has(row.id),
    stillVouch: parentViewer ? stillVouchState(user.id, row.id) : null,
    priceGap: parentViewer ? priceGapFlag(row.id, user.id) : false,
    lastActiveAt: lastActiveAt(row.id),
    flaggedByMe: myFlags.has(row.id),
    flags: adminViewer ? flagsByProvider.get(row.id) ?? [] : undefined,
    actions: proActions(parentViewer, managesPros, privateClub(providerSource.kind), myVouches.has(row.id)),
    services,
    topPro: badges.get(row.id) === true,
    ...trust,
    licensed: careOnly ? false : trust.licensed,
    insured: careOnly ? false : trust.insured,
    licenseVerified: careOnly ? false : trust.licenseVerified,
    insuredThrough: careOnly ? null : trust.insuredThrough,
    freeEstimates: careOnly ? false : trust.freeEstimates,
    priceRangeLabel: careOnly ? null : trust.priceRangeLabel,
    careOnly,
    ...scoreFor(row.id),
  };
  });
  const hidden = providers.filter((provider) => hiddenIds.has(provider.id)).map((provider) => ({ id: provider.id, name: provider.name }));
  const visibleProviders = providers
    .filter((provider) => !hiddenIds.has(provider.id))
    .sort((a, b) => coverageRank(a.coverage) - coverageRank(b.coverage) || a.name.localeCompare(b.name));
  const postRows = parentViewer && !privateClub(club.kind)
    ? all<{
        id: string;
        body: string;
        kind: string | null;
        category: string | null;
        created_at: string;
        author_id: string;
        name: string;
        photo_url: string | null;
      }>(
        `SELECT p.id, p.body, p.kind, p.category, p.created_at, p.author_id, u.name, u.photo_url
         FROM posts p JOIN users u ON u.id = p.author_id
         WHERE p.club_id = ? ORDER BY p.created_at DESC`,
        [club.id],
      )
    : [];
  const recommendations = new Map<string, { id: string; providerId: string | null; name: string; photoUrl: string | null; phone: string | null; by: string }[]>();
  if (postRows.length) {
    const marks = postRows.map(() => "?").join(", ");
    for (const row of all<{
      id: string;
      post_id: string;
      author_id: string;
      provider_id: string | null;
      display_name: string | null;
      phone: string | null;
      photo_url: string | null;
      author_name: string;
    }>(
      `SELECT r.id, r.post_id, r.author_id, r.provider_id, r.display_name, r.phone, u.photo_url, a.name AS author_name
       FROM post_recommendations r
       JOIN users a ON a.id = r.author_id
       LEFT JOIN users u ON u.id = r.provider_id
       WHERE r.post_id IN (${marks})
       ORDER BY r.created_at`,
      postRows.map((row) => row.id),
    )) {
      if (proViewer && row.provider_id !== user.id) continue;
      const list = recommendations.get(row.post_id) ?? [];
      list.push({
        id: row.id,
        providerId: row.provider_id,
        name: row.display_name || "A pro",
        photoUrl: row.photo_url,
        phone: row.phone,
        by: nameHidden(row.author_id) ? "A circle member" : shownMemberNameById(user.id, row.author_id, row.author_name),
      });
      recommendations.set(row.post_id, list);
    }
  }
  const posts = postRows.map((row) => ({
    id: row.id,
    body: row.body,
    kind: row.kind === "ask" ? "ask" : "note",
    category: row.category,
    categoryName: askCategoryName(row.category),
    createdAt: row.created_at,
    author: nameHidden(row.author_id)
      ? { id: null, name: "A circle member", photoUrl: null }
      : { id: row.author_id, name: shownMemberNameById(user.id, row.author_id, row.name), photoUrl: row.photo_url },
    recommendations: recommendations.get(row.id) ?? [],
  }));
  const invites = canInvite(user, club)
    ? all<{ token: string; code: string | null; intended_role: string; invited_name: string | null; expires_at: string; invited_phone: string | null }>(
        "SELECT token, code, intended_role, invited_name, expires_at, invited_phone FROM invites WHERE club_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY created_at DESC",
        [club.id, now()],
      ).map((row) => ({
        token: row.token,
        code: row.code,
        role: row.intended_role,
        invitedName: row.invited_name,
        phone: row.invited_phone,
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
  markCircleViewed(user.id, club.id);
  const customersServedCount = proViewer
    ? Number(
        get<{ n: number }>(
          `SELECT COUNT(DISTINCT parent_id) AS n FROM bookings
           WHERE provider_id = ? AND club_id = ?
             AND status IN ('confirmed', 'in_progress', 'completed', 'paid', 'reviewed')`,
          [user.id, club.id],
        )?.n ?? 0,
      )
    : undefined;
  const invited = proViewer
    ? get<{ id: string | null; name: string | null }>(
        `SELECT inv.id AS id, inv.name AS name
         FROM club_providers cp
         LEFT JOIN users inv ON inv.id = cp.added_by
         WHERE cp.club_id = ? AND cp.provider_id = ?`,
        [providerSource.id, user.id],
      )
    : null;
  const endorsements = proViewer
    ? all<{ id: string; name: string; body: string }>(
        `SELECT u.id, u.name, v.body
         FROM vouches v JOIN users u ON u.id = v.voucher_id
         WHERE v.club_id = ? AND v.provider_id = ?
         ORDER BY v.created_at`,
        [providerSource.id, user.id],
      ).map((row) => ({ ...row, name: shownMemberNameById(user.id, row.id, row.name) }))
    : [];
  const myJobs = proViewer
    ? loadBookings(
        `b.club_id = ? AND b.status NOT IN ('cancelled', 'declined') AND (
           b.provider_id = ?
           OR (b.status = 'requested' AND b.provider_id IS NULL AND b.kind = 'open_post')
         )`,
        [club.id, user.id],
      )
        .map((row) => bookingDto(row, user))
        .filter((row) => row !== null)
    : [];
  res.json({
    club: {
      id: club.id,
      name: club.name,
      description: club.description ?? "",
      category: club.category,
      categoryName,
      city: club.city,
      area: club.area || club.city,
      createdAt: club.created_at,
      kind: agents ? "agents" : business ? "business" : "friends",
      businessName: providerSource.business_name || club.business_name,
      parentClubId: club.parent_club_id,
      joinPolicy: club.join_policy === "approval" ? "approval" : "auto",
      invitePolicy: club.invite_policy === "owners" ? "owners" : "members",
      color: club.color || null,
      hideMembers,
    },
    viewer: parentViewer ? "parent" : "sitter",
    myProfileHidden,
    rosterHidden: hiddenPeople && !proViewer,
    isAdmin: isAdmin(user.id, club.id) && !proViewer,
    memberCount: proViewer ? memberCount : hiddenPeople ? null : members.length,
    customersServedCount,
    invitedBy: proViewer ? (invited?.name ? { name: shownMemberNameById(user.id, invited.id, invited.name) } : null) : undefined,
    myVouches: proViewer ? endorsements : undefined,
    myJobs: proViewer ? myJobs : undefined,
    completed: circleShowcase(club.id, user).map(({ memberId, ...job }) =>
      memberId && nameHidden(memberId) ? { ...job, memberFirstName: "A circle member" } : job,
    ),
    members,
    providers: visibleProviders,
    hidden,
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
    shareTargets:
      parentViewer && !proViewer
        ? clubsFor(user)
            .filter((item) => item.id !== club.id && (item.kind === "friends" || item.isAdmin))
            .map((item) => ({ id: item.id, name: item.name, kind: item.kind }))
        : [],
    importable:
      parentViewer && !proViewer && (!privateClub(providerSource.kind) || adminViewer)
        ? importablePros(user.id, providerSource.id)
        : [],
  });
}));

function privacyFlag(value: unknown, label: string) {
  if (value === true || value === 1 || value === "1" || value === "true") return 1;
  if (value === false || value === 0 || value === "0" || value === "false") return 0;
  throw new HttpError(400, label);
}

app.patch("/api/clubs/:id/privacy", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  if (!isAdmin(user.id, club.id)) throw new HttpError(403, "Only a circle admin can change member list privacy.");
  const hideMembers = privacyFlag(bodyOf(req).hideMembers, "Choose whether the member list is hidden.");
  run("UPDATE clubs SET hide_members = ? WHERE id = ?", [hideMembers, club.id]);
  res.json({ ok: true, hideMembers: hideMembers === 1 });
}));

app.patch("/api/clubs/:id/my-privacy", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  if (!isMember(user.id, club.id)) throw new HttpError(403, "Only members of this circle can change this setting.");
  const hideProfile = privacyFlag(bodyOf(req).hideProfile, "Choose whether your profile is hidden.");
  run("UPDATE club_members SET hide_profile = ? WHERE club_id = ? AND user_id = ?", [hideProfile, club.id, user.id]);
  res.json({ ok: true, myProfileHidden: hideProfile === 1 });
}));

function assertMemberNotes(user: UserRow, club: ReturnType<typeof loadClub>) {
  if (isProvider(user.id, club.id)) {
    throw new HttpError(403, "Pros never see members-only notes.");
  }
  if (!isMember(user.id, club.id)) {
    throw new HttpError(403, "Only circle members can read these notes.");
  }
  if (privateClub(club.kind) && !isAdmin(user.id, club.id)) {
    throw new HttpError(403, "Only the owner keeps notes in this circle.");
  }
}

function notePro(clubId: string, providerId: string | null) {
  if (!providerId) return null;
  if (!isProvider(providerId, clubId)) throw new HttpError(400, "Tag a pro who is in this circle.");
  return providerId;
}

app.get("/api/clubs/:id/notes", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  assertMemberNotes(user, club);
  const notesAdmin = user.role === "admin" || isAdmin(user.id, club.id);
  const notesListHidden = club.hide_members === 1;
  const notesHiddenProfiles = new Set(
    all<{ user_id: string }>("SELECT user_id FROM club_members WHERE club_id = ? AND hide_profile = 1", [club.id]).map(
      (row) => row.user_id,
    ),
  );
  const noteNameHidden = (memberId: string) =>
    !notesAdmin && memberId !== user.id && (notesListHidden || notesHiddenProfiles.has(memberId));
  const notes = all<{
    id: string;
    body: string;
    created_at: string;
    updated_at: string;
    author_id: string;
    name: string;
    photo_url: string | null;
    provider_id: string | null;
    pro_name: string | null;
  }>(
    `SELECT n.id, n.body, n.created_at, n.updated_at, n.author_id, u.name, u.photo_url,
            n.provider_id, p.name AS pro_name
     FROM circle_notes n
     JOIN users u ON u.id = n.author_id
     LEFT JOIN users p ON p.id = n.provider_id
     WHERE n.club_id = ?
     ORDER BY n.created_at DESC`,
    [club.id],
  ).map((row) => ({
    id: row.id,
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    mine: row.author_id === user.id,
    canDelete: row.author_id === user.id || isAdmin(user.id, club.id),
    author: noteNameHidden(row.author_id)
      ? { id: null, name: "A circle member", photoUrl: null }
      : { id: row.author_id, name: shownMemberNameById(user.id, row.author_id, row.name), photoUrl: row.photo_url },
    pro: row.provider_id && row.pro_name ? { id: row.provider_id, name: row.pro_name } : null,
  }));
  res.json({ notes });
}));

app.post("/api/clubs/:id/notes", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  assertMemberNotes(user, club);
  const body = bodyOf(req);
  const text = requiredText(body.body, "Note", 500);
  const providerId = notePro(club.id, optionalText(body.providerId, 40) || null);
  const id = uid("note");
  const ts = now();
  run(
    "INSERT INTO circle_notes (id, club_id, author_id, provider_id, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [id, club.id, user.id, providerId, text, ts, ts],
  );
  notifyClub(club.id, `${circleFacingName(user)} left a members-only note in ${club.name}.`, `/clubs/${club.id}`, { except: user.id });
  res.status(201).json({ id });
}));

app.patch("/api/clubs/:id/notes/:noteId", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  assertMemberNotes(user, club);
  const note = get<{ author_id: string }>("SELECT author_id FROM circle_notes WHERE id = ? AND club_id = ?", [
    req.params.noteId,
    club.id,
  ]);
  if (!note) throw new HttpError(404, "That note isn't in this circle.");
  if (note.author_id !== user.id) throw new HttpError(403, "You can edit your own note.");
  const body = bodyOf(req);
  const text = requiredText(body.body, "Note", 500);
  const providerId = notePro(club.id, optionalText(body.providerId, 40) || null);
  run("UPDATE circle_notes SET body = ?, provider_id = ?, updated_at = ? WHERE id = ?", [text, providerId, now(), req.params.noteId]);
  res.json({ ok: true });
}));

app.delete("/api/clubs/:id/notes/:noteId", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  assertMemberNotes(user, club);
  const note = get<{ author_id: string }>("SELECT author_id FROM circle_notes WHERE id = ? AND club_id = ?", [
    req.params.noteId,
    club.id,
  ]);
  if (!note) throw new HttpError(404, "That note isn't in this circle.");
  if (note.author_id !== user.id && !isAdmin(user.id, club.id)) throw new HttpError(403, "You can delete your own note.");
  run("DELETE FROM circle_notes WHERE id = ?", [req.params.noteId]);
  res.json({ ok: true });
}));

app.post("/api/clubs/:id/posts", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  if (privateClub(club.kind)) throw new HttpError(403, "This circle doesn't have a member feed.");
  if (!isMember(user.id, club.id)) {
    throw new HttpError(403, "Only members of this circle can post.");
  }
  const payload = bodyOf(req);
  const text = requiredText(payload.body, "Post", 2000);
  const kind = payload.kind === "ask" ? "ask" : "note";
  const category = kind === "ask" ? optionalText(payload.category, 40) || null : null;
  if (category && !isAskCategory(category)) throw new HttpError(400, "Pick a trade.");
  const id = uid("post");
  run("INSERT INTO posts (id, club_id, author_id, body, kind, category, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)", [
    id,
    club.id,
    user.id,
    text,
    kind,
    category,
    now(),
  ]);
  notifyClub(club.id, `${circleFacingName(user)} posted in ${club.name}.`, `/clubs/${club.id}/posts/${id}`, { except: user.id });
  res.status(201).json({ id });
}));

app.get("/api/clubs/:id/posts/:postId", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  if (privateClub(club.kind)) throw new HttpError(403, "This circle doesn't have a member feed.");
  if (!isMember(user.id, club.id) && user.role !== "admin") throw new HttpError(403, "Only members of this circle can open this post.");
  if (user.role === "sitter") throw new HttpError(403, "Pros don't browse circle posts.");
  const post = get<{
    id: string;
    body: string;
    kind: string | null;
    category: string | null;
    created_at: string;
    author_id: string;
    name: string;
    photo_url: string | null;
  }>(
    `SELECT p.id, p.body, p.kind, p.category, p.created_at, p.author_id, u.name, u.photo_url
     FROM posts p JOIN users u ON u.id = p.author_id
     WHERE p.id = ? AND p.club_id = ?`,
    [req.params.postId, club.id],
  );
  if (!post) throw new HttpError(404, "That post isn't in this circle.");
  const hideMembers = club.hide_members === 1;
  const adminViewer = user.role === "admin" || isAdmin(user.id, club.id);
  const hiddenProfiles = new Set(
    all<{ user_id: string }>("SELECT user_id FROM club_members WHERE club_id = ? AND hide_profile = 1", [club.id]).map((row) => row.user_id),
  );
  const nameHidden = (memberId: string) =>
    !adminViewer && memberId !== user.id && (hideMembers || hiddenProfiles.has(memberId));
  const recommendations = all<{
    id: string;
    provider_id: string | null;
    display_name: string | null;
    phone: string | null;
    photo_url: string | null;
    author_id: string;
    author_name: string;
  }>(
    `SELECT r.id, r.provider_id, r.display_name, r.phone, u.photo_url, r.author_id, a.name AS author_name
     FROM post_recommendations r
     JOIN users a ON a.id = r.author_id
     LEFT JOIN users u ON u.id = r.provider_id
     WHERE r.post_id = ?
     ORDER BY r.created_at`,
    [post.id],
  ).map((row) => ({
    id: row.id,
    providerId: row.provider_id,
    name: row.display_name || "A pro",
    photoUrl: row.photo_url,
    phone: row.phone,
    by: nameHidden(row.author_id) ? "A circle member" : shownMemberNameById(user.id, row.author_id, row.author_name),
  }));
  const comments = all<{ id: string; body: string; created_at: string; author_id: string; name: string; photo_url: string | null }>(
    `SELECT c.id, c.body, c.created_at, c.author_id, u.name, u.photo_url
     FROM post_comments c JOIN users u ON u.id = c.author_id
     WHERE c.post_id = ? ORDER BY c.created_at`,
    [post.id],
  ).map((row) => ({
    id: row.id,
    body: row.body,
    createdAt: row.created_at,
    author: nameHidden(row.author_id)
      ? { id: null, name: "A circle member", photoUrl: null }
      : { id: row.author_id, name: shownMemberNameById(user.id, row.author_id, row.name), photoUrl: row.photo_url },
  }));
  const providers = all<{ id: string; name: string; category: string | null }>(
    `SELECT u.id, u.name, (
        SELECT ps.category FROM provider_services ps WHERE ps.user_id = u.id AND ps.active = 1 ORDER BY ps.category LIMIT 1
      ) AS category
     FROM club_providers cp JOIN users u ON u.id = cp.provider_id WHERE cp.club_id = ? ORDER BY u.name`,
    [club.id],
  );
  res.json({
    club: { id: club.id, name: club.name },
    post: {
      id: post.id,
      body: post.body,
      kind: post.kind === "ask" ? "ask" : "note",
      category: post.category,
      categoryName: askCategoryName(post.category),
      createdAt: post.created_at,
      author: nameHidden(post.author_id)
        ? { id: null, name: "A circle member", photoUrl: null }
        : { id: post.author_id, name: shownMemberNameById(user.id, post.author_id, post.name), photoUrl: post.photo_url },
      recommendations,
      comments,
    },
    providers,
  });
}));

app.post("/api/clubs/:id/posts/:postId/comments", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  if (privateClub(club.kind)) throw new HttpError(403, "This circle doesn't have a member feed.");
  if (!isMember(user.id, club.id)) throw new HttpError(403, "Only members of this circle can reply.");
  if (user.role === "sitter") throw new HttpError(403, "Pros don't reply on circle posts.");
  const post = get<{ id: string }>("SELECT id FROM posts WHERE id = ? AND club_id = ?", [req.params.postId, club.id]);
  if (!post) throw new HttpError(404, "That post isn't in this circle.");
  const text = requiredText(bodyOf(req).body, "Reply", 1000);
  const id = uid("cmt");
  run("INSERT INTO post_comments (id, post_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)", [
    id,
    post.id,
    user.id,
    text,
    now(),
  ]);
  notifyClub(club.id, `${circleFacingName(user)} replied in ${club.name}.`, `/clubs/${club.id}/posts/${post.id}`, { except: user.id });
  res.status(201).json({ id });
}));

app.post("/api/clubs/:id/posts/:postId/recommendations", requireAuth, h(async (req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  if (privateClub(club.kind)) throw new HttpError(403, "This circle doesn't have a member feed.");
  if (!isMember(user.id, club.id)) throw new HttpError(403, "Only members of this circle can recommend a pro.");
  const post = get<{ id: string; kind: string | null; category: string | null }>(
    "SELECT id, kind, category FROM posts WHERE id = ? AND club_id = ?",
    [req.params.postId, club.id],
  );
  if (!post) throw new HttpError(404, "That post isn't in this circle.");
  if (post.kind !== "ask") throw new HttpError(400, "Recommendations belong on an ask.");
  const body = bodyOf(req);
  let providerId = optionalText(body.providerId, 40) || null;
  let displayName = optionalText(body.name, 80) || null;
  let phone = cleanSmsPhone(optionalText(body.phone, 40)) || null;
  if (providerId) {
    const provider = userById(providerId);
    if (!provider || provider.role !== "sitter" || !accountIsActive(provider)) throw new HttpError(404, "That pro doesn't exist.");
    displayName = provider.name;
    phone = provider.phone;
    if (!isProvider(provider.id, club.id)) {
      run(
        "INSERT INTO club_providers (id, club_id, provider_id, added_by, note, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        [uid("prov"), club.id, provider.id, user.id, "Recommended in the circle.", now()],
      );
      notify(provider.id, `${circleFacingName(user)} recommended you in ${club.name}.`, `/clubs/${club.id}`);
    }
  } else {
    if (!displayName || displayName.length < 2) throw new HttpError(400, "Enter the pro's name.");
    if (!phone) throw new HttpError(400, "Enter a phone number so the circle can reach them.");
    const match = all<UserRow>("SELECT * FROM users WHERE role = 'sitter' AND deleted_at IS NULL AND phone IS NOT NULL").find(
      (row) => cleanSmsPhone(row.phone) === phone,
    );
    if (match && accountIsActive(match)) {
      providerId = match.id;
      displayName = match.name;
      if (!isProvider(match.id, club.id)) {
        run(
          "INSERT INTO club_providers (id, club_id, provider_id, added_by, note, created_at) VALUES (?, ?, ?, ?, ?, ?)",
          [uid("prov"), club.id, match.id, user.id, `Recommended by ${circleFacingName(user)}.`, now()],
        );
        notify(match.id, `${circleFacingName(user)} recommended you in ${club.name}.`, `/clubs/${club.id}`);
      }
    } else {
      await createInvite({
        club,
        user,
        role: "sitter",
        name: displayName,
        email: null,
        service: post.category,
        note: "Recommended by the circle.",
        phone,
      });
    }
  }
  const existing = providerId
    ? get<{ id: string }>("SELECT id FROM post_recommendations WHERE post_id = ? AND author_id = ? AND provider_id = ?", [
        post.id,
        user.id,
        providerId,
      ])
    : get<{ id: string }>("SELECT id FROM post_recommendations WHERE post_id = ? AND author_id = ? AND provider_id IS NULL AND phone = ?", [
        post.id,
        user.id,
        phone,
      ]);
  if (!existing) {
    run(
      "INSERT INTO post_recommendations (id, post_id, author_id, provider_id, display_name, phone, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [uid("rec"), post.id, user.id, providerId, displayName, phone, now()],
    );
  }
  res.status(201).json({ ok: true, providerId, name: displayName });
}));

function clubJobs(user: UserRow, clubId: string) {
  assertClubViewer(user, clubId);
  const club = loadClub(clubId);
  const jobs = loadBookings("b.club_id = ? AND b.status NOT IN ('cancelled', 'declined')", [clubId])
    .map((row) => bookingDto(row, user))
    .filter((row) => row !== null);
  if (user.role === "sitter") {
    return jobs.filter((job) => !job.provider || job.provider.id === user.id);
  }
  if (privateClub(club.kind) && user.role !== "admin" && !isAdmin(user.id, club.id)) {
    return jobs.filter((job) => job.parent.id === user.id || job.provider?.id === user.id);
  }
  if (user.role === "admin" || isAdmin(user.id, club.id)) return jobs;
  const listHidden = club.hide_members === 1;
  const hiddenProfiles = new Set(
    all<{ user_id: string }>("SELECT user_id FROM club_members WHERE club_id = ? AND hide_profile = 1", [club.id]).map(
      (row) => row.user_id,
    ),
  );
  return jobs.map((job) =>
    job.parent.id !== user.id && (listHidden || hiddenProfiles.has(job.parent.id))
      ? { ...job, parent: { ...job.parent, id: null, name: "A circle member", photoUrl: null, phone: null } }
      : job,
  );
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
    throw new HttpError(403, "Only clients in this circle can post a job.");
  }
  const bookedCategory = serviceForCircle(club, bodyOf(req));
  const draft = parseJob(user, bodyOf(req), bookedCategory);
  const id = insertBooking({
    clubId: club.id,
    category: bookedCategory,
    parentId: user.id,
    providerId: null,
    kind: "open_post",
    draft,
  });
  const offered =
    bookedCategory === brand.firstCategory
      ? `${user.name} is offering ${dollars(draft.total)} to watch ${draft.kidsCount} ${draft.kidsCount === 1 ? "child" : "children"} on ${draft.date}.`
      : `${user.name} posted a ${categoryBySlug(bookedCategory)?.name ?? bookedCategory} job for ${dollars(draft.total)} on ${draft.date}.`;
  notifyClub(club.id, offered, `/bookings/${id}`, { except: user.id, sitters: true });
  res.status(201).json({ booking: presentBooking(user, id) });
}));

function inviteEmailHtml(sampleMessage: string, url: string, clubName: string) {
  const origin = publicOrigin();
  const paragraphs = sampleMessage
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const safe = escapeHtml(part).replace(/\n/g, "<br />");
      if (part === url) return "";
      return `<p style="margin:0 0 14px;font-size:16px;line-height:1.55;color:#15343D;">${safe}</p>`;
    })
    .join("");
  const safeUrl = escapeHtml(url);
  return `<!doctype html><html><body style="margin:0;padding:0;background:#F7F9F9;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F9F9;padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border-radius:18px;border:1px solid #E2E8EA;">
<tr><td align="center" style="padding:28px 24px 8px;">
<img src="${escapeHtml(origin)}/icon-192.png" width="72" height="72" alt="${escapeHtml(brand.name)}" style="display:block;width:72px;height:72px;border-radius:18px;border:0;" />
<div style="margin-top:10px;font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:700;color:#15343D;">${escapeHtml(brand.name)}</div>
</td></tr>
<tr><td style="padding:16px 28px 4px;font-family:Arial,Helvetica,sans-serif;">${paragraphs}</td></tr>
<tr><td align="center" style="padding:8px 28px 8px;">
<a href="${safeUrl}" style="display:inline-block;background:#15343D;color:#FFFFFF;text-decoration:none;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:700;padding:13px 26px;border-radius:999px;">Join ${escapeHtml(clubName)}</a>
</td></tr>
<tr><td align="center" style="padding:6px 28px 28px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.5;color:#5B6B70;word-break:break-all;">
Or open this link: <a href="${safeUrl}" style="color:#15343D;">${safeUrl}</a>
</td></tr>
</table>
</td></tr></table>
</body></html>`;
}

function proInviteMessage(clubName: string, inviter: string, url: string, invitedName: string | null, serviceName: string | null, note: string | null) {
  const hello = invitedName ? `${invitedName},` : "Hi,";
  const trade = serviceName ? ` for ${serviceName}` : "";
  const vouch = note ? `\n\n${inviter} wrote: “${note}”` : "";
  return `${hello}\n\nYou've been invited as a trusted pro${trade} to ${clubName} by ${inviter}, on ${brand.name}.${vouch}\n\n${url}`;
}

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
  service?: string | null;
  note?: string | null;
  phone?: string | null;
}) {
  if (input.email) assertEmail(input.email);
  const token = randomBytes(9).toString("hex");
  const code = freshCode();
  const expires = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  const id = uid("inv");
  const service = input.service ?? null;
  const note = input.note ?? null;
  const phone = cleanSmsPhone(input.phone) || null;
  run(
    `INSERT INTO invites (id, club_id, token, code, email, invited_name, intended_role, created_by, referrer_id, created_at, expires_at, service, note, invited_phone)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, input.club.id, token, code, input.email, input.name, input.role, input.user.id, input.referrerId ?? null, now(), expires, service, note, phone],
  );
  const url = `${publicOrigin()}/invite/${token}`;
  const serviceName = service ? categoryBySlug(service)?.name ?? null : null;
  const sampleMessage = input.role === "sitter"
    ? proInviteMessage(input.club.name, circleFacingName(input.user), url, input.name, serviceName, note)
    : privateClub(input.club.kind)
      ? businessInviteMessage(input.club.business_name || input.club.name, url)
      : sampleInvite(input.club.name, circleFacingName(input.user), url, input.name);
  if (input.email) {
    await sendMail({
      to: input.email,
      subject: `You're invited to ${input.club.name}`,
      text: sampleMessage,
      html: inviteEmailHtml(sampleMessage, url, input.club.name),
    });
  }
  return {
    id,
    token,
    code,
    url,
    role: input.role,
    sampleMessage,
    phone,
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
    service: string | null;
    note: string | null;
  }>(
    `SELECT id, club_id, token, code, invited_name, intended_role, expires_at, revoked_at, created_by, referrer_id, service, note
     FROM invites WHERE token = ? OR code = ?`,
    [tokenOrCode, tokenOrCode],
  );
}

app.post("/api/clubs/:id/invites", requireAuth, h(async (req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  if (!canInvite(user, club)) throw new HttpError(403, "You can't invite people to this circle.");
  const body = bodyOf(req);
  const role = body.role === "sitter" ? "sitter" : "parent";
  let target = club;
  if (role === "sitter" && club.kind === "agents" && club.parent_club_id) target = loadClub(club.parent_club_id);
  if (role === "sitter" && privateClub(target.kind) && !isAdmin(user.id, club.id) && !isAdmin(user.id, target.id)) {
    throw new HttpError(403, "Only the owner invites pros to this circle.");
  }
  const service = role === "sitter" ? optionalText(body.service, 40) || null : null;
  if (service && !categoryBySlug(service)) throw new HttpError(400, "Pick the pro's trade.");
  const note = optionalText(body.note, 280) || null;
  const created = await createInvite({
    club: target,
    user,
    role,
    name: optionalText(body.name, 80) || null,
    email: optionalText(body.email, 120) || null,
    service,
    note,
    phone: optionalText(body.phone, 40) || null,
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
  if (!isAdmin(user.id, club.id)) throw new HttpError(403, "Only the owner can change circle settings.");
  const body = bodyOf(req);
  const joinPolicy = body.joinPolicy === "approval" ? "approval" : body.joinPolicy === "auto" ? "auto" : null;
  const invitePolicy = body.invitePolicy === "owners" ? "owners" : body.invitePolicy === "members" ? "members" : null;
  if ("color" in body) {
    const color = String(body.color ?? "").trim();
    if (!isCircleColor(color)) throw new HttpError(400, "Pick a circle color.");
    run("UPDATE clubs SET color = ? WHERE id = ?", [color, club.id]);
  }
  if ("area" in body || "city" in body) {
    let area: string | null;
    try {
      area = parseCircleArea(body.area ?? body.city);
    } catch (error) {
      throw new HttpError(400, error instanceof Error ? error.message : "Name the Area / City this circle covers.");
    }
    if (!area) throw new HttpError(400, "Name the Area / City this circle covers.");
    run("UPDATE clubs SET area = ?, city = ? WHERE id = ?", [area, cityFromArea(area), club.id]);
  }
  if (joinPolicy) run("UPDATE clubs SET join_policy = ? WHERE id = ?", [joinPolicy, club.id]);
  if (invitePolicy) run("UPDATE clubs SET invite_policy = ? WHERE id = ?", [invitePolicy, club.id]);
  const fresh = loadClub(club.id);
  res.json({
    ok: true,
    color: fresh.color || null,
    area: fresh.area || fresh.city,
    city: fresh.city,
    joinPolicy: joinPolicy ?? fresh.join_policy,
    invitePolicy: invitePolicy ?? fresh.invite_policy,
  });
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
    area: string | null;
    kind: string | null;
    business_name: string | null;
    join_policy: string | null;
  }>("SELECT name, city, area, kind, business_name, join_policy FROM clubs WHERE id = ?", [invite.club_id]);
  const inviter = get<{ id: string; name: string; role: string; short_name_only: number }>(
    "SELECT id, name, role, short_name_only FROM users WHERE id = ?",
    [invite.created_by],
  );
  const memberCount = Number(get<{ n: number }>("SELECT COUNT(*) AS n FROM club_members WHERE club_id = ?", [invite.club_id])?.n ?? 0);
  const providerCount = Number(
    get<{ n: number }>("SELECT COUNT(*) AS n FROM club_providers WHERE club_id = ?", [invite.club_id])?.n ?? 0,
  );
  res.json({
    token: invite.token,
    code: invite.code,
    clubId: invite.club_id,
    clubName: club?.name ?? "a circle",
    city: club?.city ?? null,
    area: club?.area || club?.city || null,
    kind: club?.kind === "agents" ? "agents" : club?.kind === "business" ? "business" : "friends",
    businessName: club?.business_name ?? null,
    invitedName: invite.invited_name,
    role: invite.intended_role,
    service: invite.service,
    serviceName: invite.service ? categoryBySlug(invite.service)?.name ?? null : null,
    ageGate: Boolean(invite.service && categoryBySlug(invite.service)?.ageGate),
    note: invite.note,
    inviterName: inviter ? circleFacingName(inviter) : "A member",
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
  const joiningAsPro = invite.intended_role === "sitter";
  if (joiningAsPro && user.role !== "sitter") {
    throw new HttpError(400, "This invite is for a service pro.");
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
  if (!joiningAsPro && club.join_policy === "approval" && !isMember(user.id, club.id) && !isAdmin(user.id, club.id)) {
    run(
      `INSERT INTO club_join_requests (id, club_id, user_id, invite_id, status, created_at)
       VALUES (?, ?, ?, ?, 'pending', ?)
       ON CONFLICT(club_id, user_id) DO UPDATE SET status = 'pending', invite_id = excluded.invite_id, created_at = excluded.created_at, decided_at = NULL, decided_by = NULL`,
      [uid("req"), club.id, user.id, invite.id, now()],
    );
    notifyClub(club.id, `${circleFacingName(user)} asked to join ${club.name}.`, `/clubs/${club.id}`, { except: user.id });
    res.json({ clubId: club.id, pending: true });
    return;
  }
  if (!joiningAsPro) {
    if (!isMember(user.id, club.id)) {
      run(
        "INSERT INTO club_members (id, club_id, user_id, is_admin, referrer_id, created_at) VALUES (?, ?, ?, 0, ?, ?)",
        [uid("mem"), club.id, user.id, invite.referrer_id, now()],
      );
    }
  } else if (!isProvider(user.id, club.id)) {
    const ts = now();
    run(
      "INSERT INTO club_providers (id, club_id, provider_id, added_by, note, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      [uid("prov"), club.id, user.id, invite.created_by, invite.note, ts],
    );
    if (invite.service && categoryBySlug(invite.service)) {
      run(
        `INSERT OR IGNORE INTO provider_services (id, user_id, category, active, created_at) VALUES (?, ?, ?, 1, ?)`,
        [uid("svc"), user.id, invite.service, ts],
      );
    }
    if (invite.note && isMember(invite.created_by, club.id)) {
      run(
        `INSERT OR IGNORE INTO vouches (id, club_id, voucher_id, provider_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
        [uid("vouch"), club.id, invite.created_by, user.id, invite.note, ts],
      );
    }
  }
  notifyClub(club.id, `${circleFacingName(user)} joined ${club.name}.`, `/clubs/${club.id}`, { except: user.id, sitters: true });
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
  const text = `${circleFacingName(user)} shared the pros trusted by ${parent.business_name || parent.name}.\n\n${url}`;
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
  const agent = get<{ id: string; name: string; role: string; short_name_only: number }>(
    "SELECT id, name, role, short_name_only FROM users WHERE id = ?",
    [link.created_by],
  );
  const providers = all<{
    id: string;
    name: string;
    hourly_rate_cents: number | null;
    pricing_mode: string | null;
    price_min_cents: number | null;
    price_max_cents: number | null;
    estimate_note: string | null;
    rating: number | null;
    service_area_json: string | null;
  }>(
    `SELECT u.id, u.name, u.hourly_rate_cents, u.pricing_mode, u.price_min_cents, u.price_max_cents, u.estimate_note,
            u.service_area_json, ${ratingExpr("u")} AS rating
     FROM club_providers cp JOIN users u ON u.id = cp.provider_id
     WHERE cp.club_id = ? ORDER BY u.name`,
    [club.id],
  ).map((row) => ({
    id: row.id,
    name: row.name,
    hourlyRateCents: row.hourly_rate_cents,
    pricingMode: normalizePricingMode(row.pricing_mode),
    priceMinCents: row.price_min_cents,
    priceMaxCents: row.price_max_cents,
    estimateNote: row.estimate_note,
    priceLabel: priceHeadline({
      pricingMode: row.pricing_mode,
      hourlyRateCents: row.hourly_rate_cents,
      priceMinCents: row.price_min_cents,
      priceMaxCents: row.price_max_cents,
    }),
    rating: row.rating,
    areaLine: areaLine(storedArea(row.service_area_json)),
    recommendedBy: club.business_name || club.name,
  }));
  res.json({
    clubName: club.name,
    businessName: club.business_name,
    sharedBy: agent ? circleFacingName(agent) : "An agent",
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
  const destination = club.kind === "agents" && club.parent_club_id ? loadClub(club.parent_club_id) : club;
  if (!isMember(user.id, club.id)) throw new HttpError(403, "Only members of this circle can add a pro.");
  if (privateClub(destination.kind) && !isAdmin(user.id, club.id) && !isAdmin(user.id, destination.id)) {
    throw new HttpError(403, "Only the owner adds pros to this circle.");
  }
  const providerBody = bodyOf(req);
  const providerId = requiredText(providerBody.providerId, "Sitter", 80);
  const provider = userById(providerId);
  if (!provider || provider.role !== "sitter") throw new HttpError(404, "That sitter doesn't exist.");
  if (isProvider(provider.id, destination.id)) throw new HttpError(409, "That sitter is already in this circle.");
  const fromClubId = optionalText(providerBody.fromClubId, 40);
  if (fromClubId) {
    if (!isMember(user.id, fromClubId) && !agentBusinessIds(user.id).includes(fromClubId)) {
      throw new HttpError(403, "You can share pros from circles you belong to.");
    }
    if (!isProvider(provider.id, fromClubId)) throw new HttpError(400, "That pro isn't in the circle you're sharing from.");
  }
  run(
    "INSERT INTO club_providers (id, club_id, provider_id, added_by, note, shared_from_club_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [
      uid("prov"),
      destination.id,
      provider.id,
      user.id,
      optionalText(providerBody.note, 280) || null,
      fromClubId,
      now(),
    ],
  );
  notify(provider.id, `${circleFacingName(user)} added you to ${destination.name}.`, `/clubs/${destination.id}`);
  res.status(201).json({ ok: true });
}));

app.patch("/api/clubs/:id/providers/:providerId", requireAuth, h((req, res) => {
  const user = me(req);
  if (!isMember(user.id, req.params.id)) throw new HttpError(403, "Only members of this circle can edit that note.");
  const result = run("UPDATE club_providers SET note = ? WHERE club_id = ? AND provider_id = ?", [
    optionalText(bodyOf(req).note, 280) || null,
    req.params.id,
    req.params.providerId,
  ]);
  if (!changed(result)) throw new HttpError(404, "That sitter isn't in this circle.");
  res.json({ ok: true });
}));

function proActions(member: boolean, manages: boolean, business: boolean, vouched: boolean) {
  const friendVoucher = member && vouched && !business && !manages;
  return {
    remove: manages,
    unvouch: member && vouched && (!business || manages),
    hide: member && !manages && !friendVoucher,
    flag: member && !manages && !friendVoucher,
  };
}

function rosterOf(club: ReturnType<typeof loadClub>) {
  if (club.kind === "agents" && club.parent_club_id) return loadClub(club.parent_club_id);
  return club;
}

function managesRoster(user: UserRow, club: ReturnType<typeof loadClub>, roster: ReturnType<typeof loadClub>) {
  return isAdmin(user.id, club.id) || isAdmin(user.id, roster.id);
}

function assertCircleParent(user: UserRow, clubId: string) {
  if (!isMember(user.id, clubId)) {
    throw new HttpError(403, "Only people in this circle can do that.");
  }
}

function dropFromCircle(clubId: string, providerId: string) {
  run("DELETE FROM club_providers WHERE club_id = ? AND provider_id = ?", [clubId, providerId]);
  run("DELETE FROM vouches WHERE club_id = ? AND provider_id = ?", [clubId, providerId]);
}

app.delete("/api/clubs/:id/providers/:providerId", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  const roster = rosterOf(club);
  if (!managesRoster(user, club, roster)) {
    throw new HttpError(
      403,
      privateClub(roster.kind) ? "Only the owner removes pros from this circle." : "Only a circle owner can remove a pro from the circle.",
    );
  }
  const row = get("SELECT 1 AS ok FROM club_providers WHERE club_id = ? AND provider_id = ?", [roster.id, req.params.providerId]);
  if (!row) throw new HttpError(404, "That pro isn't in this circle.");
  const provider = userById(req.params.providerId);
  dropFromCircle(roster.id, req.params.providerId);
  if (provider) notify(provider.id, `${circleFacingName(user)} removed you from ${roster.name}. Your profile and your other circles are unchanged.`, `/sitters/${provider.id}`);
  res.json({ ok: true, removed: true });
}));

app.delete("/api/clubs/:id/providers/:providerId/vouch", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  const roster = rosterOf(club);
  assertCircleParent(user, club.id);
  if (privateClub(roster.kind) && !managesRoster(user, club, roster)) {
    throw new HttpError(403, "Only the owner changes the pros in this circle.");
  }
  const vouch = get("SELECT 1 AS ok FROM vouches WHERE club_id = ? AND voucher_id = ? AND provider_id = ?", [
    roster.id,
    user.id,
    req.params.providerId,
  ]);
  if (!vouch) throw new HttpError(404, "You haven't vouched for this pro here.");
  run("DELETE FROM vouches WHERE club_id = ? AND voucher_id = ? AND provider_id = ?", [roster.id, user.id, req.params.providerId]);
  const left = get<{ n: number }>("SELECT COUNT(*) AS n FROM vouches WHERE club_id = ? AND provider_id = ?", [
    roster.id,
    req.params.providerId,
  ]);
  const removed = Number(left?.n ?? 0) === 0 && isProvider(req.params.providerId, roster.id);
  if (removed) dropFromCircle(roster.id, req.params.providerId);
  res.json({ ok: true, removed });
}));

app.post("/api/clubs/:id/providers/:providerId/hide", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  const roster = rosterOf(club);
  assertCircleParent(user, club.id);
  if (!isProvider(req.params.providerId, roster.id)) throw new HttpError(404, "That pro isn't in this circle.");
  run(
    `INSERT INTO pro_hides (id, club_id, user_id, provider_id, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(club_id, user_id, provider_id) DO NOTHING`,
    [uid("hide"), roster.id, user.id, req.params.providerId, now()],
  );
  res.json({ ok: true });
}));

app.delete("/api/clubs/:id/providers/:providerId/hide", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  const roster = rosterOf(club);
  assertCircleParent(user, club.id);
  run("DELETE FROM pro_hides WHERE club_id = ? AND user_id = ? AND provider_id = ?", [roster.id, user.id, req.params.providerId]);
  res.json({ ok: true });
}));

app.post("/api/clubs/:id/providers/:providerId/flag", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  const roster = rosterOf(club);
  assertCircleParent(user, club.id);
  if (managesRoster(user, club, roster)) throw new HttpError(403, "You can remove this pro from the circle yourself.");
  if (!isProvider(req.params.providerId, roster.id)) throw new HttpError(404, "That pro isn't in this circle.");
  const note = requiredText(bodyOf(req).note, "Note", 280);
  const provider = userById(req.params.providerId);
  run(
    `INSERT INTO pro_flags (id, club_id, user_id, provider_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(club_id, user_id, provider_id) DO UPDATE SET note = excluded.note, created_at = excluded.created_at`,
    [uid("flag"), roster.id, user.id, req.params.providerId, note, now()],
  );
  const admins = all<{ id: string }>("SELECT user_id AS id FROM club_members WHERE club_id = ? AND is_admin = 1", [roster.id]);
  for (const admin of admins) {
    if (admin.id === user.id) continue;
    notify(admin.id, `${circleFacingName(user)} flagged ${provider?.name ?? "a pro"} in ${roster.name}: ${note}`, `/clubs/${roster.id}`);
  }
  res.json({ ok: true });
}));

app.post("/api/clubs/:id/providers/:providerId/check-ins", requireAuth, h((req, res) => {
  const user = me(req);
  const club = loadClub(req.params.id);
  const roster = rosterOf(club);
  const providerId = req.params.providerId;
  if (user.role !== "parent") throw new HttpError(403, "Only someone who used them can check in.");
  if (user.id === providerId) throw new HttpError(403, "You can't check in on yourself.");
  const listed = isProvider(providerId, roster.id);
  const shares =
    isMember(user.id, club.id) || isMember(user.id, roster.id) || agentBusinessIds(user.id).includes(roster.id);
  if (!listed || !shares) throw new HttpError(403, "Check in from a circle you share with this pro.");
  const body = bodyOf(req);
  const stars = Number(body.stars);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new HttpError(400, "Choose 1 to 5 stars.");
  if (typeof body.hireAgain !== "boolean") throw new HttpError(400, "Would you hire them again?");
  const text = optionalText(body.body, 280) || null;
  const id = uid("chk");
  run(
    `INSERT INTO check_ins (id, club_id, author_id, provider_id, stars, hire_again, body, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, roster.id, user.id, providerId, stars, body.hireAgain ? 1 : 0, text, now()],
  );
  const provider = userById(providerId);
  notify(providerId, `${user.name} checked in after using you.`, `/sitters/${providerId}`);
  res.status(201).json({ id, providerName: provider?.name ?? null, score: scoreFor(providerId) });
}));

app.post("/api/clubs/:id/members/:userId/admin", requireAuth, h((req, res) => {
  const user = me(req);
  if (!isAdmin(user.id, req.params.id)) throw new HttpError(403, "Only a circle admin can change admins.");
  const target = get("SELECT 1 AS ok FROM club_members WHERE club_id = ? AND user_id = ?", [req.params.id, req.params.userId]);
  if (!target) throw new HttpError(404, "That parent isn't in this circle.");
  const makeAdmin = bodyOf(req).admin !== false;
  if (!makeAdmin) {
    const admins = get<{ n: number }>("SELECT COUNT(*) AS n FROM club_members WHERE club_id = ? AND is_admin = 1", [
      req.params.id,
    ]);
    if (isAdmin(req.params.userId, req.params.id) && Number(admins?.n) <= 1) {
      throw new HttpError(400, "A circle needs at least one admin.");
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
  if (!isAdmin(user.id, req.params.id)) throw new HttpError(403, "Only a circle admin can remove a member.");
  if (isAdmin(req.params.userId, req.params.id)) {
    const admins = get<{ n: number }>("SELECT COUNT(*) AS n FROM club_members WHERE club_id = ? AND is_admin = 1", [
      req.params.id,
    ]);
    if (Number(admins?.n) <= 1) throw new HttpError(400, "A circle needs at least one admin.");
  }
  const result = run("DELETE FROM club_members WHERE club_id = ? AND user_id = ?", [req.params.id, req.params.userId]);
  if (!changed(result)) throw new HttpError(404, "That member isn't in this circle.");
  res.json({ ok: true });
}));

app.get("/api/search", requireAuth, h((req, res) => {
  const user = me(req);
  if (user.role === "sitter") throw new HttpError(403, "Pros don't browse other pros.");
  const scope = req.query.scope === "out" ? "out" : "in";
  const clubId = String(req.query.clubId ?? "").trim();
  let circleArea: string | null = null;
  let circleProviderIds: Set<string> | null = null;
  if (clubId) {
    const club = loadClub(clubId);
    assertClubViewer(user, club.id);
    circleArea = club.area || club.city;
    const sourceId = club.kind === "agents" && club.parent_club_id ? club.parent_club_id : club.id;
    circleProviderIds = new Set(
      all<{ provider_id: string }>("SELECT provider_id FROM club_providers WHERE club_id = ?", [sourceId]).map((row) => row.provider_id),
    );
  }
  const q = String(req.query.q ?? "").trim();
  const maxRate = req.query.maxRateCents ? Number(req.query.maxRateCents) : -1;
  const minRating = req.query.minRating ? Number(req.query.minRating) : -1;
  const babysitterSearch = String(req.query.category || "") === "babysitting";
  const cpr = babysitterSearch && req.query.cpr === "1" ? 1 : 0;
  const firstAid = babysitterSearch && req.query.firstAid === "1" ? 1 : 0;
  const transport = babysitterSearch && req.query.transport === "1" ? 1 : 0;
  const pets = babysitterSearch && req.query.pets === "1" ? 1 : 0;
  const minKids = babysitterSearch && req.query.minKids ? Number(req.query.minKids) : -1;
  const sort = String(req.query.sort ?? "") === "recent" ? "recent" : "name";
  const date = String(req.query.date ?? "");
  let weekday = -1;
  if (date) {
    assertDate(date);
    weekday = weekdayOf(date);
  }
  const requestedCategory = String(req.query.category || brand.firstCategory);
  const anyCategory = requestedCategory === "all";
  const category = anyCategory ? "all" : (categoryBySlug(requestedCategory)?.slug ?? brand.firstCategory);
  const specialty = String(req.query.specialty ?? "").trim().slice(0, 48);
  const like = `%${q.replace(/[%_\\]/g, "")}%`;
  const specialtyLike = `%"${specialty.replace(/[%_"\\]/g, "")}"%`;
  const rows = all<UserRow>(
    `SELECT * FROM users u
     WHERE u.role = 'sitter' AND u.id != ? AND u.deleted_at IS NULL
       AND IFNULL(u.account_status, 'active') = 'active'
       AND (
         (
           (? = 'all'
             OR EXISTS (SELECT 1 FROM provider_services ps WHERE ps.user_id = u.id AND ps.category = ? AND ps.active = 1)
             OR (? = ? AND NOT EXISTS (SELECT 1 FROM provider_services ps WHERE ps.user_id = u.id)))
           AND (
             ? = ''
             OR u.name LIKE ? COLLATE NOCASE
             OR IFNULL(u.bio, '') LIKE ? COLLATE NOCASE
             OR IFNULL(u.company_name, '') LIKE ? COLLATE NOCASE
             OR IFNULL(u.business_name, '') LIKE ? COLLATE NOCASE
             OR EXISTS (
               SELECT 1 FROM provider_services ps
               WHERE ps.user_id = u.id AND ps.active = 1
                 AND ps.profile_json LIKE ? COLLATE NOCASE
                 AND (? = 'all' OR ps.category = ?)
             )
           )
         )
         OR (
           length(?) >= 3
           AND EXISTS (
             SELECT 1 FROM provider_services ps
             WHERE ps.user_id = u.id AND ps.active = 1
               AND ps.profile_json LIKE ? COLLATE NOCASE
           )
         )
       )
       AND (
         ? = ''
         OR EXISTS (
           SELECT 1 FROM provider_services ps
           WHERE ps.user_id = u.id AND ps.active = 1
             AND ps.profile_json LIKE ? COLLATE NOCASE
             AND (? = 'all' OR ps.category = ?)
         )
       )
       AND (
         ? != ?
         OR u.age_confirmed = 1
         OR (
           length(?) >= 3
           AND NOT (
             EXISTS (SELECT 1 FROM provider_services ps WHERE ps.user_id = u.id AND ps.category = ? AND ps.active = 1)
             OR NOT EXISTS (SELECT 1 FROM provider_services ps WHERE ps.user_id = u.id)
           )
           AND EXISTS (
             SELECT 1 FROM provider_services ps
             WHERE ps.user_id = u.id AND ps.active = 1
               AND ps.profile_json LIKE ? COLLATE NOCASE
           )
         )
       )
       AND (
         ? < 0
         OR (
           IFNULL(u.pricing_mode, 'hourly') != 'estimate'
           AND CASE
             WHEN IFNULL(u.price_max_cents, 0) > 0 THEN u.price_max_cents
             WHEN IFNULL(u.price_min_cents, 0) > 0 THEN u.price_min_cents
             ELSE IFNULL(u.hourly_rate_cents, 0)
           END BETWEEN 1 AND ?
         )
       )
       AND (? = 0 OR u.cpr_certified = 1)
       AND (? = 0 OR u.first_aid = 1)
       AND (? = 0 OR u.own_transportation = 1)
       AND (? = 0 OR u.ok_with_pets = 1)
       AND (? < 0 OR IFNULL(u.max_kids, 0) >= ?)
       AND (? < 0 OR EXISTS (
         SELECT 1 FROM availability a WHERE a.provider_id = u.id AND a.day_of_week = ?
       ))
       AND (? < 0 OR IFNULL(${ratingExpr("u")}, 0) >= ?)
       AND (
         ? = 'in'
         OR (
           IFNULL(u.discoverable_outside_circles, 1) = 1
           AND (u.date_of_birth IS NULL OR u.date_of_birth <= date('now', '-18 years'))
           AND NOT (
             u.date_of_birth IS NULL
             AND IFNULL(u.guardian_consent_status, '') IN ('pending', 'approved')
           )
         )
       )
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
      category,
      brand.firstCategory,
      q,
      like,
      like,
      like,
      like,
      like,
      category,
      category,
      q,
      like,
      specialty,
      specialtyLike,
      category,
      category,
      category,
      brand.firstCategory,
      q,
      brand.firstCategory,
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
      scope,
      user.id,
      user.id,
      scope,
      user.id,
      user.id,
    ],
  );
  const scopedRows = scope === "in" && circleProviderIds ? rows.filter((row) => circleProviderIds.has(row.id)) : rows;
  const specialties = specialtiesOf(scopedRows.map((row) => row.id));
  const categoriesByProvider = new Map<string, string[]>();
  if (scopedRows.length) {
    const marks = scopedRows.map(() => "?").join(", ");
    for (const row of all<{ user_id: string; category: string }>(
      `SELECT user_id, category FROM provider_services WHERE active = 1 AND user_id IN (${marks}) ORDER BY category`,
      scopedRows.map((item) => item.id),
    )) {
      const list = categoriesByProvider.get(row.user_id) ?? [];
      if (!list.includes(row.category)) list.push(row.category);
      categoriesByProvider.set(row.user_id, list);
    }
  }
  const circleCount = new Map<string, number>();
  if (scopedRows.length) {
    const marks = scopedRows.map(() => "?").join(", ");
    for (const row of all<{ provider_id: string; n: number }>(
      `SELECT provider_id, COUNT(*) AS n FROM club_providers WHERE provider_id IN (${marks}) GROUP BY provider_id`,
      scopedRows.map((row) => row.id),
    )) {
      circleCount.set(row.provider_id, Number(row.n));
    }
  }
  const sitters = scopedRows.map((row) => {
    const seen = viewerCircles(row.id, user.id);
    const trust = trustFor(row.id, user.id);
    return {
      ...userDto(row, "card"),
      circleCount: circleCount.get(row.id) ?? 0,
      specialties: specialties.get(row.id) ?? [],
      categories: categoriesByProvider.get(row.id) ?? [],
      inMyClubs: seen.circles.length > 0,
      clubs: seen.circles,
      otherCircleCount: seen.otherCircleCount,
      vouchedBy: trust.vouches[0]?.name ?? null,
      vouchTags: trust.vouchTags,
      stillVouch: user.role === "parent" ? stillVouchState(user.id, row.id) : null,
      priceGap: user.role === "parent" ? priceGapFlag(row.id, user.id) : false,
      lastActiveAt: lastActiveAt(row.id),
      coverage: circleArea
        ? coverageForCircleArea(storedArea(row.service_area_json), circleArea)
        : coverageFor(storedArea(row.service_area_json), user),
      trust: {
        friends: trust.friendsUsed.map((friend) => friend.name),
        vouches: trust.vouches.length,
      },
    };
  });
  const rank = { in: 0, unknown: 1, out: 2 } as const;
  sitters.sort((a, b) => {
    if (sort === "recent") {
      const recent = String(b.lastActiveAt || "").localeCompare(String(a.lastActiveAt || ""));
      if (recent) return recent;
    }
    return rank[a.coverage] - rank[b.coverage] || a.name.localeCompare(b.name);
  });
  res.json({ sitters, scope, clubId: clubId || null, area: circleArea, rateLabel: categoryBySlug(category)?.rateLabel ?? "hour" });
}));

function checkInsFor(providerId: string, viewer: UserRow) {
  return all<{
    id: string;
    stars: number;
    hire_again: number;
    body: string | null;
    created_at: string;
    author_id: string;
    author_name: string;
    club_id: string;
    kind: string | null;
    parent_club_id: string | null;
  }>(
    `SELECT k.id, k.stars, k.hire_again, k.body, k.created_at, k.author_id, k.club_id,
            u.name AS author_name, c.kind, c.parent_club_id
     FROM check_ins k
     JOIN users u ON u.id = k.author_id
     JOIN clubs c ON c.id = k.club_id
     WHERE k.provider_id = ?
     ORDER BY k.created_at DESC
     LIMIT 8`,
    [providerId],
  ).map((row) => {
    const hide =
      row.author_id !== viewer.id &&
      viewer.id !== providerId &&
      viewer.role !== "admin" &&
      privateClub(row.kind) &&
      !isAdmin(viewer.id, row.club_id) &&
      !(row.parent_club_id && isAdmin(viewer.id, row.parent_club_id));
    return {
      id: row.id,
      stars: row.stars,
      hireAgain: row.hire_again === 1,
      body: row.body,
      createdAt: row.created_at,
      authorName: hide ? "A customer" : shownMemberNameById(viewer.id, row.author_id, row.author_name),
    };
  });
}

app.get("/api/sitters/:id", requireAuth, h((req, res) => {
  const user = me(req);
  const sitter = userById(req.params.id);
  if (user.role === "sitter" && user.id !== req.params.id) {
    throw new HttpError(403, "Pros can only open their own profile.");
  }
  if (!sitter || sitter.role !== "sitter") throw new HttpError(404, "That sitter doesn't exist.");
  if (!accountIsActive(sitter) && user.id !== sitter.id && user.role !== "admin") {
    throw new HttpError(404, "That sitter doesn't exist.");
  }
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
    photo_url: string | null;
    booking_category: string | null;
  }>(
    `SELECT r.id, r.stars, r.body, r.photo_url, r.created_at, r.author_id, u.name AS author_name, c.kind AS club_kind, b.category AS booking_category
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
      authorName: hide ? "A client" : shownMemberNameById(user.id, row.author_id, row.author_name),
      photoUrl: isCareCategory(row.booking_category) || providerIsCareOnly(sitter.id) ? null : row.photo_url,
    };
  });
  const seen = viewerCircles(sitter.id, user.id);
  const shared = all<{ id: string; name: string; note: string | null }>(
    `SELECT c.id, c.name, cp.note
     FROM club_providers cp
     JOIN clubs c ON c.id = cp.club_id
     JOIN club_members cm ON cm.club_id = c.id AND cm.user_id = ?
     WHERE cp.provider_id = ?
     ORDER BY c.name`,
    [user.id, sitter.id],
  ).map((row) => ({
    id: row.id,
    name: row.name,
    note: row.note,
    sharedFrom: seen.circles.find((club) => club.id === row.id)?.sharedFrom ?? null,
  }));
  const viewerClubs = all<{ id: string; name: string; category: string; kind: string | null; is_admin: number; added: number }>(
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
  }));
  const base = userDto(sitter, user.id === sitter.id ? "self" : "card");
  const trust = trustFor(sitter.id, user.id);
  const sitterView = {
    ...(user.id !== sitter.id && shared.length ? { ...base, phone: sitter.phone } : base),
    ...licenseDetails(sitter),
    coverage: coverageFor(storedArea(sitter.service_area_json), user),
    vouchTags: trust.vouchTags,
  };
  res.json({
    sitter: sitterView,
    availability,
    reviews,
    services: servicesOf(sitter.id),
    trust,
    vouchTags: trust.vouchTags,
    sharedClubs: shared,
    otherCircleCount: seen.otherCircleCount,
    viewerClubs,
    gallery: providerIsCareOnly(sitter.id) ? [] : galleryFor(sitter.id),
    checkIns: checkInsFor(sitter.id, user),
    checkInClubs:
      user.role === "parent" && user.id !== sitter.id
        ? seen.circles.map((club) => ({ id: club.id, name: club.name }))
        : [],
    stillVouch: user.role === "parent" && user.id !== sitter.id ? stillVouchState(user.id, sitter.id) : null,
    priceGap: user.role === "parent" && user.id !== sitter.id ? priceGapFlag(sitter.id, user.id) : false,
    lastActiveAt: lastActiveAt(sitter.id),
  });
}));

app.post("/api/pros/:id/still-vouch", requireAuth, h((req, res) => {
  const user = me(req);
  const decision = bodyOf(req).decision;
  if (decision !== "yes" && decision !== "later") throw new HttpError(400, "Choose yes or not right now.");
  const bookingId = bodyOf(req).bookingId ? String(bodyOf(req).bookingId) : null;
  const state = saveStillVouch(user, req.params.id, decision, bookingId);
  res.json(state);
}));

app.post("/api/sitters/:id/request", requireAuth, h((req, res) => {
  const user = me(req);
  if (user.role === "sitter") throw new HttpError(403, "Pros can't request other pros.");
  const sitter = userById(req.params.id);
  if (!sitter || sitter.role !== "sitter" || !accountIsActive(sitter)) throw new HttpError(404, "That sitter doesn't exist.");
  const body = bodyOf(req);
  const shared = sharedClubIds(user.id, sitter.id);
  const viaAgent = agentBusinessIds(user.id).filter((id) => isProvider(sitter.id, id));
  let clubId = body.clubId ? String(body.clubId) : null;
  if (!clubId && shared.length === 0 && viaAgent.length === 1) clubId = viaAgent[0];
  if (shared.length && !clubId) throw new HttpError(400, "Choose which circle this booking belongs to.");
  if (clubId && !shared.includes(clubId) && !viaAgent.includes(clubId)) {
    throw new HttpError(400, "That provider isn't in that circle.");
  }
  if (!shared.length && clubId && !viaAgent.includes(clubId)) {
    throw new HttpError(400, "This provider isn't in one of your circles yet.");
  }
  const bookedClub = clubId ? loadClub(clubId) : null;
  const category = serviceForCircle(
    bookedClub ?? { category: String(body.category || brand.firstCategory), kind: "friends" },
    { ...body, category: body.category || (bookedClub && !circleIsSocial(bookedClub.category) && !privateClub(bookedClub.kind) ? bookedClub.category : body.category) },
  );
  if (!categoryBySlug(category)) throw new HttpError(400, "Pick a service.");
  if (!offersCategory(sitter.id, category)) throw new HttpError(400, "That provider doesn't offer this service.");
  assertCanProvide(sitter, category);
  const draft = draftForProvider(user, sitter, body, category);
  const id = insertBooking({
    clubId,
    category,
    parentId: user.id,
    providerId: sitter.id,
    kind: "direct_request",
    draft,
  });
  notify(sitter.id, `${user.name} requested you on ${draft.date}, ${draft.startTime}–${draft.endTime}.`, `/bookings/${id}`);
  notifyGuardian(sitter, `${user.name} requested ${sitter.name} on ${draft.date}, ${draft.startTime}–${draft.endTime}.`, `/bookings/${id}`);
  res.status(201).json({ booking: presentBooking(user, id) });
}));

app.post("/api/book", requireAuth, h(async (req, res) => {
  const user = me(req);
  const body = bodyOf(req);
  const sitter = userById(String(body.providerId ?? ""));
  if (!sitter || sitter.role !== "sitter" || !accountIsActive(sitter)) throw new HttpError(404, "That provider doesn't exist.");
  const shared = sharedClubIds(user.id, sitter.id);
  const viaAgent = agentBusinessIds(user.id).filter((id) => isProvider(sitter.id, id));
  let clubId = body.clubId ? String(body.clubId) : null;
  if (!clubId && shared.length === 0 && viaAgent.length === 1) clubId = viaAgent[0];
  if (shared.length && !clubId) throw new HttpError(400, "Choose which circle this booking belongs to.");
  if (clubId && !shared.includes(clubId) && !viaAgent.includes(clubId)) {
    throw new HttpError(400, "That provider isn't in that circle.");
  }
  if (!shared.length && clubId && !viaAgent.includes(clubId)) {
    throw new HttpError(400, "This provider isn't in one of your circles yet.");
  }
  const bookedClub = clubId ? loadClub(clubId) : null;
  const category = serviceForCircle(
    bookedClub ?? { category: String(body.category || brand.firstCategory), kind: "friends" },
    body,
  );
  if (!categoryBySlug(category)) throw new HttpError(400, "Pick a service.");
  if (!offersCategory(sitter.id, category)) throw new HttpError(400, "That provider doesn't offer this service.");
  assertCanProvide(sitter, category);
  const estimateVisit = normalizePricingMode(sitter.pricing_mode) === "estimate";
  const draft = draftForProvider(user, sitter, body, category);
  const id = insertBooking({
    clubId,
    category,
    parentId: user.id,
    providerId: sitter.id,
    kind: "direct_request",
    status: "confirmed",
    draft,
  });
  // Booking only schedules a time to meet or start work. No card is collected and no hold is placed up front.
  if (estimateVisit) {
    notify(sitter.id, `${user.name} requested ${draft.date}, ${draft.startTime}–${draft.endTime}. The price is an estimate.`, `/bookings/${id}`);
    notifyGuardian(sitter, `${user.name} requested ${sitter.name} on ${draft.date}, ${draft.startTime}–${draft.endTime}. The price is an estimate.`, `/bookings/${id}`);
  } else {
    notify(sitter.id, `${user.name} booked you on ${draft.date}, ${draft.startTime}–${draft.endTime}.`, `/bookings/${id}`);
    notifyGuardian(sitter, `${user.name} booked ${sitter.name} on ${draft.date}, ${draft.startTime}–${draft.endTime}.`, `/bookings/${id}`);
  }
  res.status(201).json({ booking: presentBooking(user, id), held: false, provider: null, cardLast4: null, warning: null });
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
  if (!accountIsActive(user)) throw new HttpError(403, "A parent or guardian still needs to approve this account.");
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
  notifyGuardian(user, `${user.name} accepted a job on ${booking.service_date}.`, `/bookings/${booking.id}`);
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

app.post("/api/bookings/:id/en-route", requireAuth, h((req, res) => {
  const user = me(req);
  const booking = loadBooking(req.params.id);
  if (!booking) throw new HttpError(404, "That job doesn't exist.");
  if (user.role !== "sitter" || booking.provider_id !== user.id) {
    throw new HttpError(403, "Only the booked pro can share an ETA.");
  }
  const body = bodyOf(req);
  const etaTime = body.etaTime == null || body.etaTime === "" ? null : normalizeClockTime(body.etaTime);
  if (body.etaTime != null && body.etaTime !== "" && !etaTime) {
    throw new HttpError(400, "Pick a valid ETA time.");
  }
  const minutes = etaTime ? null : Number(body.etaMinutes);
  if (!etaTime && ![10, 15, 20, 30].includes(minutes as number)) {
    throw new HttpError(400, "Choose 10, 15, 20, or 30 minutes.");
  }
  const ts = now();
  transition(
    booking,
    `UPDATE bookings SET en_route_eta_minutes = ?, en_route_eta_time = ?, en_route_at = ?, updated_at = ?
     WHERE id = ? AND status = 'confirmed' AND provider_id = ?`,
    [minutes, etaTime, ts, ts, booking.id, user.id],
    "Mark on the way after the job is confirmed.",
  );
  if (etaTime) {
    const clock = formatClockTime(etaTime);
    notify(booking.parent_id, `${user.name} is on the way — ETA ${clock}`, `/bookings/${booking.id}`);
    postBookingChat(booking, user.id, exactEtaMessage(etaTime));
  } else {
    notify(booking.parent_id, `${user.name} is on the way. About ${minutes} minutes.`, `/bookings/${booking.id}`);
  }
  res.json({ booking: presentBooking(user, booking.id) });
}));

function postBookingChat(booking: BookingRow, senderId: string, body: string) {
  if (!booking.provider_id) return;
  const existing = get<{ id: string }>(
    "SELECT id FROM threads WHERE booking_id = ? AND client_id = ? AND provider_id = ?",
    [booking.id, booking.parent_id, booking.provider_id],
  );
  const threadId = existing?.id ?? uid("thr");
  if (!existing) {
    run("INSERT INTO threads (id, booking_id, client_id, provider_id, created_at) VALUES (?, ?, ?, ?, ?)", [
      threadId,
      booking.id,
      booking.parent_id,
      booking.provider_id,
      now(),
    ]);
  }
  run("INSERT INTO messages (id, thread_id, sender_id, body, created_at) VALUES (?, ?, ?, ?, ?)", [
    uid("msg"),
    threadId,
    senderId,
    body,
    now(),
  ]);
}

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
  await saveCompletion(user, booking, bodyOf(req));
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

app.post("/api/bookings/:id/completion", requireAuth, h(async (req, res) => {
  const user = me(req);
  const booking = loadBooking(req.params.id);
  if (!booking) throw new HttpError(404, "That job doesn't exist.");
  if (booking.parent_id !== user.id && booking.provider_id !== user.id) throw new HttpError(403, "You aren't on this job.");
  if (!["completed", "paid", "reviewed"].includes(booking.status)) {
    throw new HttpError(409, "Add the summary after the job is finished.");
  }
  await saveCompletion(user, booking, bodyOf(req));
  res.json({ booking: presentBooking(user, booking.id) });
}));

async function saveCompletion(user: UserRow, booking: BookingRow, body: Record<string, unknown>) {
  const care = isCareCategory(booking.category);
  if (care && body.completionPhoto) throw new HttpError(400, "Care visits don't include a job photo.");
  const sets: string[] = [];
  const params: unknown[] = [];
  if ("completionSummary" in body) {
    sets.push("completion_summary = ?");
    params.push(optionalText(body.completionSummary, 400) || null);
  }
  if ("completionPhoto" in body) {
    const raw = body.completionPhoto;
    if (raw === null || raw === "") {
      sets.push("completion_photo = ?");
      params.push(null);
    } else {
      if (care) throw new HttpError(400, "Care visits don't include a job photo.");
      sets.push("completion_photo = ?");
      params.push(await storedPhoto(raw));
    }
  }
  if (user.id === booking.parent_id && "sharedToCircle" in body) {
    const share = body.sharedToCircle === true || body.sharedToCircle === 1 || body.sharedToCircle === "1";
    if (share && !booking.club_id) throw new HttpError(400, "This job isn't in a circle.");
    sets.push("shared_to_circle = ?");
    params.push(share ? 1 : 0);
  }
  if (!sets.length) return;
  sets.push("updated_at = ?");
  params.push(now(), booking.id);
  run(`UPDATE bookings SET ${sets.join(", ")} WHERE id = ?`, params);
}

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
    throw new HttpError(409, booking.payment_status === "paid" ? "This job is already paid." : "This job is already confirmed.");
  }
  if ((booking.pricing_mode || "hourly") === "estimate" || booking.total_cents < 100) {
    throw new HttpError(400, "This visit is priced by estimate. Ask for a quote first.");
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
    if (booking.provider_id) notify(booking.provider_id, `${user.name} confirmed the job for ${booking.service_date}.`, `/bookings/${booking.id}`);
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

app.post("/api/bookings/:id/review", requireAuth, h(async (req, res) => {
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
  if (isCareCategory(booking.category) && body.photoUrl) {
    throw new HttpError(400, "Care visits don't include a job photo.");
  }
  const photo = user.id === booking.parent_id && body.photoUrl ? await storedPhoto(body.photoUrl) : null;
  if (user.id === booking.parent_id && "sharedToCircle" in body) {
    const share = body.sharedToCircle === true || body.sharedToCircle === 1 || body.sharedToCircle === "1";
    if (share && !booking.club_id) throw new HttpError(400, "This job isn't in a circle.");
    run("UPDATE bookings SET shared_to_circle = ?, updated_at = ? WHERE id = ?", [share ? 1 : 0, now(), booking.id]);
  }
  run(
    `INSERT INTO reviews (id, booking_id, author_id, subject_id, stars, body, photo_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [uid("rev"), booking.id, user.id, subjectId, stars, text, photo, now()],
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
  const clubs = all<{ id: string; name: string; category: string; city: string | null; area: string | null; members: number; sitters: number }>(
    `SELECT c.id, c.name, COALESCE(sc.name, c.category) AS category, c.city, COALESCE(c.area, c.city) AS area,
            (SELECT COUNT(*) FROM club_members m WHERE m.club_id = c.id) AS members,
            (SELECT COUNT(*) FROM club_providers p WHERE p.club_id = c.id) AS sitters
     FROM clubs c
     LEFT JOIN service_categories sc ON sc.slug = c.category
     ORDER BY c.name`,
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
    "SELECT slug, name, active, fee_percent FROM service_categories WHERE active = 1 ORDER BY sort_order",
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

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function upsertMeta(html: string, attr: "property" | "name", key: string, content: string) {
  const tag = `<meta ${attr}="${key}" content="${escapeHtml(content)}" />`;
  const pattern = new RegExp(`<meta\\s+${attr}="${key}"\\s+content="[^"]*"\\s*/?>`);
  if (pattern.test(html)) return html.replace(pattern, tag);
  return html.replace("</head>", `    ${tag}\n  </head>`);
}

function requestOrigin(req: Request) {
  const host = (req.get("x-forwarded-host") || req.get("host") || "").split(",")[0].trim();
  if (!host) return publicOrigin();
  const forwarded = (req.get("x-forwarded-proto") || "").split(",")[0].trim();
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  return `${forwarded || (local ? "http" : "https")}://${host}`;
}

function spaIndexHtml() {
  const dist = path.join(process.cwd(), "dist", "index.html");
  const source = path.join(process.cwd(), "index.html");
  const file = fs.existsSync(dist) ? dist : source;
  let html = fs.readFileSync(file, "utf8");
  if (!html.includes("og:image")) {
    html = html.replace(
      "</head>",
      `    <meta property="og:image" content="https://${brand.domain}/og-invite.png" />\n  </head>`,
    );
  }
  return html
    .replaceAll("__APP_NAME__", brand.name)
    .replaceAll("__APP_TAGLINE__", brand.tagline)
    .replaceAll("__APP_DISPLAY__", brand.display)
    .replaceAll("__APP_DOMAIN__", brand.domain);
}

app.get("/og-invite.png", (_req, res) => {
  const file = [path.join(process.cwd(), "public", "og-invite.png"), path.join(process.cwd(), "dist", "og-invite.png")].find((item) =>
    fs.existsSync(item),
  );
  if (!file) {
    res.status(404).type("text/plain").send("Missing preview image.");
    return;
  }
  res.type("png").sendFile(file);
});

app.get("/invite/:token", (req, res, next) => {
  const accept = req.get("accept") || "*/*";
  if (!accept.includes("text/html") && !accept.includes("*/*")) {
    next();
    return;
  }
  const origin = requestOrigin(req);
  const invite = loadInvite(req.params.token);
  let title: string = brand.display;
  let description = "Trusted local pros, shared by people you know.";
  if (invite) {
    const club = get<{ name: string }>("SELECT name FROM clubs WHERE id = ?", [invite.club_id]);
    const inviter = get<{ id: string; name: string; role: string; short_name_only: number }>(
      "SELECT id, name, role, short_name_only FROM users WHERE id = ?",
      [invite.created_by],
    );
    const clubName = club?.name || "a circle";
    const inviterName = inviter ? circleFacingName(inviter) : "Someone";
    const pro = invite.intended_role === "sitter";
    title = pro
      ? `${inviterName} invited you as a trusted pro to ${clubName} — ${brand.name}`
      : `${inviterName} invited you to ${clubName} — ${brand.name}`;
    description = pro
      ? `${inviterName} invited you as a trusted pro to ${clubName} on ${brand.name}. Trusted local pros, shared by people you know.`
      : `Join ${clubName} on ${brand.name}. Trusted local pros, shared by people you know.`;
  }
  const image = `${origin}/og-invite.png`;
  let html = spaIndexHtml();
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(title)}</title>`);
  html = upsertMeta(html, "property", "og:type", "website");
  html = upsertMeta(html, "property", "og:title", title);
  html = upsertMeta(html, "property", "og:description", description);
  html = upsertMeta(html, "property", "og:url", `${origin}/invite/${req.params.token}`);
  html = upsertMeta(html, "property", "og:image", image);
  html = upsertMeta(html, "property", "og:image:width", "1200");
  html = upsertMeta(html, "property", "og:image:height", "630");
  html = upsertMeta(html, "property", "og:image:alt", brand.name);
  html = upsertMeta(html, "name", "description", description);
  html = upsertMeta(html, "name", "twitter:card", "summary_large_image");
  html = upsertMeta(html, "name", "twitter:image", image);
  res.type("html").send(html);
});

app.get("/api/notifications", requireAuth, (req, res) => {
  const user = me(req);
  const items = all<{ id: string; message: string; href: string | null; createdAt: string; readAt: string | null }>(
    "SELECT id, message, href, created_at AS createdAt, read_at AS readAt FROM activity WHERE user_id = ? ORDER BY created_at DESC LIMIT 40",
    [user.id],
  );
  const unread = items.filter((item) => !item.readAt).length;
  res.json({ items, unread });
});

app.post("/api/notifications/read", requireAuth, h((req, res) => {
  const user = me(req);
  const id = optionalText(bodyOf(req).id, 40);
  if (id) run("UPDATE activity SET read_at = ? WHERE id = ? AND user_id = ?", [now(), id, user.id]);
  else run("UPDATE activity SET read_at = ? WHERE user_id = ? AND read_at IS NULL", [now(), user.id]);
  res.json({ ok: true });
}));

app.get("/api/home-history", requireAuth, h((req, res) => {
  const user = me(req);
  if (user.role !== "parent") throw new HttpError(403, "Home History Log is for members.");
  const items = all<{
    id: string;
    title: string;
    body: string | null;
    kind: string;
    permit_number: string | null;
    permit_type: string | null;
    contractor_name: string | null;
    permit_status: string | null;
    happened_on: string | null;
    created_at: string;
  }>(
    "SELECT id, title, body, kind, permit_number, permit_type, contractor_name, permit_status, happened_on, created_at FROM home_history WHERE user_id = ? ORDER BY created_at DESC",
    [user.id],
  ).map((row) => ({
    id: row.id,
    title: row.title,
    body: row.body,
    kind: row.kind,
    permitNumber: row.permit_number,
    permitType: row.permit_type,
    contractorName: row.contractor_name,
    permitStatus: row.permit_status,
    happenedOn: row.happened_on,
    createdAt: row.created_at,
  }));
  res.json({ items });
}));

app.post("/api/home-history", requireAuth, h((req, res) => {
  const user = me(req);
  if (user.role !== "parent") throw new HttpError(403, "Home History Log is for members.");
  const body = bodyOf(req);
  const title = requiredText(body.title, "Title", 80);
  const kind = optionalText(body.kind, 20) === "permit" ? "permit" : "note";
  const permitNumber = kind === "permit" ? optionalText(body.permitNumber, 40) || null : null;
  if (permitNumber) {
    const existing = get<{ id: string }>(
      "SELECT id FROM home_history WHERE user_id = ? AND kind = 'permit' AND permit_number = ?",
      [user.id, permitNumber],
    );
    if (existing) {
      res.status(200).json({ id: existing.id, saved: true, duplicate: true });
      return;
    }
  }
  const id = uid("hist");
  run(
    `INSERT INTO home_history (id, user_id, title, body, kind, permit_number, permit_type, contractor_name, permit_status, happened_on, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      user.id,
      title,
      optionalText(body.body, 500) || null,
      kind,
      permitNumber,
      kind === "permit" ? optionalText(body.permitType, 40) || null : null,
      kind === "permit" ? optionalText(body.contractorName, 80) || null : null,
      kind === "permit" ? optionalText(body.permitStatus, 20) || null : null,
      optionalText(body.happenedOn, 20) || null,
      now(),
    ],
  );
  res.status(201).json({ id, saved: true, duplicate: false });
}));

app.post("/api/bookings/:id/wrap", requireAuth, h((req, res) => {
  const user = me(req);
  const booking = loadBooking(req.params.id);
  if (!booking) throw new HttpError(404, "That job doesn't exist.");
  if (booking.parent_id !== user.id) throw new HttpError(403, "Only the member on this job can check in.");
  if (!["completed", "paid", "reviewed"].includes(booking.status)) {
    throw new HttpError(409, "Check in after the job is finished.");
  }
  const completed = bodyOf(req).completed === true || bodyOf(req).completed === 1 || bodyOf(req).completed === "1";
  run(
    `INSERT INTO job_wraps (id, booking_id, user_id, completed, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(booking_id) DO UPDATE SET completed = excluded.completed, created_at = excluded.created_at`,
    [uid("wrap"), booking.id, user.id, completed ? 1 : 0, now()],
  );
  res.json({ ok: true, completed, promptVouch: completed });
}));

mountCredentialRoutes(app, requireAuth);
mountPermitRoutes(app);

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

const host = process.env.HOST || "0.0.0.0";
const port = Number(process.env.PORT || 8787);
app.listen(port, host, () => {
  console.log(`${brand.name} API on http://${host}:${port} (payments: ${paymentsMode()}, fee ${feePercent()}%)`);
});
