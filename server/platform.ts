import { randomBytes } from "node:crypto";
import { Router, type NextFunction, type Request, type Response } from "express";
import { brand } from "../shared/brand.ts";
import { parseVouchTags } from "../shared/vouch.ts";
import { categoryBySlug, cleanSubServices, profileFields, readDetails, validateFields } from "../shared/catalog.ts";
import { all, get, run, uid, now, changed } from "./db.ts";
import { appleClientSecret, appleReady, verifyAppleIdentityToken } from "./apple.ts";
import { backgroundCheckMode, startBackgroundCheck } from "./checks.ts";
import {
  HttpError,
  type UserRow,
  accountIsActive,
  assertCanProvide,
  authBody,
  bookingDto,
  checkPassword,
  hashPassword,
  isMember,
  isProvider,
  loadBooking,
  normalizeEmail,
  notify,
  offersCategory,
  publicOrigin,
  requiredText,
  servicesOf,
  userByEmail,
  userById,
  circleFacingName,
} from "./lib.ts";
import { demoModeEnabled } from "./demo-mode.ts";
import { mailerMode, sendMail } from "./mail.ts";
import { ageInYears } from "../shared/age.ts";
import {
  chargeTip,
  feePercentFor,
  hoursUntilStart,
  splitAmount,
  startConnectOnboarding,
  voidOrRefund,
} from "./payments.ts";
import { saveDataUrl, uploadFile } from "./uploads.ts";

export const platform = Router();

type Authed = Request & { user: UserRow };

function bodyOf(req: Request): Record<string, unknown> {
  if (req.body && typeof req.body === "object" && !Array.isArray(req.body)) return req.body as Record<string, unknown>;
  return {};
}

function h(fn: (req: Request, res: Response) => Promise<unknown> | unknown) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };
}

function authed(req: Request) {
  const header = req.header("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) throw new HttpError(401, "Sign in required.");
  const session = get<{ user_id: string; expires_at: string }>(
    "SELECT user_id, expires_at FROM sessions WHERE token = ?",
    [token],
  );
  if (!session || session.expires_at < now()) throw new HttpError(401, "Your session expired. Sign in again.");
  const user = userById(session.user_id);
  if (!user || user.deleted_at) throw new HttpError(401, "Sign in required.");
  (req as Authed).user = user;
  return user;
}

function admin(req: Request) {
  const user = authed(req);
  if (user.role !== "admin") throw new HttpError(403, "Admin only.");
  return user;
}

function present(user: UserRow, id: string) {
  const booking = loadBooking(id);
  if (!booking) throw new HttpError(404, "That job doesn't exist.");
  const dto = bookingDto(booking, user);
  if (!dto) throw new HttpError(403, "You can't open that job.");
  return { booking, dto };
}

platform.post("/auth/forgot", h(async (req, res) => {
  if (!demoModeEnabled() && mailerMode() === "console") {
    throw new HttpError(503, "Password reset email isn't available right now.");
  }
  const email = normalizeEmail(bodyOf(req).email);
  const user = email ? userByEmail(email) : undefined;
  if (user && !user.deleted_at) {
    const token = randomBytes(24).toString("hex");
    const expires = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    run("DELETE FROM password_resets WHERE email = ?", [user.email]);
    run("INSERT INTO password_resets (token, email, expires_at) VALUES (?, ?, ?)", [token, user.email, expires]);
    const url = `${publicOrigin()}/reset?token=${token}`;
    await sendMail({
      to: user.email,
      subject: `Reset your ${brand.name} password`,
      text: `Open this link within an hour to choose a new password:\n\n${url}\n\nIf you didn't ask, ignore this email.`,
    });
  }
  res.json({
    ok: true,
    message: "If that email has an account, a reset link is on its way.",
  });
}));

platform.post("/auth/reset", h((req, res) => {
  const body = bodyOf(req);
  const token = requiredText(body.token, "Reset link", 200);
  const password = String(body.password ?? "");
  if (password.length < 8) throw new HttpError(400, "Use at least 8 characters for the password.");
  const row = get<{ email: string; expires_at: string }>("SELECT email, expires_at FROM password_resets WHERE token = ?", [token]);
  if (!row || row.expires_at < now()) throw new HttpError(400, "That reset link expired. Request a new one.");
  const user = userByEmail(row.email);
  if (!user || user.deleted_at) throw new HttpError(400, "That account is no longer active.");
  run("UPDATE users SET password_hash = ? WHERE id = ?", [hashPassword(password), user.id]);
  run("DELETE FROM password_resets WHERE email = ?", [row.email]);
  run("DELETE FROM sessions WHERE user_id = ?", [user.id]);
  res.json(authBody(userById(user.id)!));
}));

platform.get("/auth/apple", (req, res) => {
  if (!appleReady()) {
    res.status(400).json({
      configured: false,
      error: "Sign in with Apple is off until the Apple developer keys are set.",
    });
    return;
  }
  const state = randomBytes(16).toString("hex");
  const role = req.query.role === "sitter" ? "sitter" : "parent";
  run("INSERT INTO oauth_states (state, role, created_at) VALUES (?, ?, ?)", [state, role, now()]);
  const params = new URLSearchParams({
    client_id: process.env.APPLE_CLIENT_ID || "",
    redirect_uri: `${publicOrigin()}/api/auth/apple/callback`,
    response_type: "code id_token",
    response_mode: "form_post",
    scope: "name email",
    state,
  });
  res.redirect(`https://appleid.apple.com/auth/authorize?${params.toString()}`);
});

platform.post("/auth/apple/callback", h(async (req, res) => {
  if (!appleReady()) {
    res.status(400).json({ configured: false, error: "Sign in with Apple is off until the Apple developer keys are set." });
    return;
  }
  const body = bodyOf(req);
  const code = String(body.code ?? "");
  const state = String(body.state ?? "");
  const saved = get<{ role: string }>("SELECT role FROM oauth_states WHERE state = ?", [state]);
  run("DELETE FROM oauth_states WHERE state = ?", [state]);
  if (!saved || !code) {
    res.redirect(`${publicOrigin()}/?apple=failed`);
    return;
  }
  const tokenRes = await fetch("https://appleid.apple.com/auth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.APPLE_CLIENT_ID || "",
      client_secret: appleClientSecret(),
      code,
      grant_type: "authorization_code",
      redirect_uri: `${publicOrigin()}/api/auth/apple/callback`,
    }),
  });
  if (!tokenRes.ok) {
    res.redirect(`${publicOrigin()}/?apple=failed`);
    return;
  }
  const tokenBody = (await tokenRes.json()) as { id_token?: string };
  if (!tokenBody.id_token) {
    res.redirect(`${publicOrigin()}/?apple=failed`);
    return;
  }
  const claims = await verifyAppleIdentityToken(tokenBody.id_token);
  const email = normalizeEmail(claims.email || "");
  if (!email) {
    res.redirect(`${publicOrigin()}/?apple=failed`);
    return;
  }
  let user = userByEmail(email);
  if (!user) {
    const appleUser = body.user ? (JSON.parse(String(body.user)) as { name?: { firstName?: string; lastName?: string } }) : null;
    const firstName = String(appleUser?.name?.firstName ?? "").trim();
    const lastName = String(appleUser?.name?.lastName ?? "").trim();
    const name = [firstName, lastName].filter(Boolean).join(" ") || email.split("@")[0];
    const id = uid("usr");
    run("INSERT INTO users (id, email, role, name, first_name, last_name, auth_provider, created_at) VALUES (?, ?, ?, ?, ?, ?, 'apple', ?)", [
      id,
      email,
      saved.role === "sitter" ? "sitter" : "parent",
      name,
      firstName || null,
      lastName || null,
      now(),
    ]);
    user = userById(id)!;
  }
  const session = authBody(user);
  res.redirect(`${publicOrigin()}/auth/google#token=${session.token}`);
}));

platform.post("/uploads", h(async (req, res) => {
  authed(req);
  const dataUrl = String(bodyOf(req).dataUrl ?? "");
  try {
    const url = await saveDataUrl(dataUrl);
    res.status(201).json({ url });
  } catch (error) {
    throw new HttpError(400, error instanceof Error ? error.message : "That photo could not be saved.");
  }
}));

platform.get("/uploads/:name", (req, res) => {
  const file = uploadFile(req.params.name);
  if (!file) {
    res.status(404).json({ error: "That file isn't here." });
    return;
  }
  res.sendFile(file);
});

platform.post("/account/delete", h((req, res) => {
  const user = authed(req);
  const password = String(bodyOf(req).password ?? "");
  if (user.password_hash && !checkPassword(password, user.password_hash)) {
    throw new HttpError(401, "Enter your password to delete the account.");
  }
  const retired = `deleted+${user.id}@invalid`;
  run(
    `UPDATE users SET deleted_at = ?, email = ?, name = 'Deleted member', first_name = 'Deleted', last_name = 'member', phone = NULL, photo_url = NULL,
      address = NULL, bio = NULL, password_hash = NULL WHERE id = ?`,
    [now(), retired, user.id],
  );
  run("DELETE FROM sessions WHERE user_id = ?", [user.id]);
  res.json({ ok: true });
}));

platform.get("/me/services", h((req, res) => {
  const user = authed(req);
  res.json({ services: servicesOf(user.id), ageConfirmed: user.age_confirmed === 1 });
}));

platform.put("/me/services", h((req, res) => {
  const user = authed(req);
  if (user.role !== "sitter") throw new HttpError(403, "Providers edit their services.");
  const body = bodyOf(req);
  const category = requiredText(body.category, "Category", 40);
  const def = categoryBySlug(category);
  if (!def) throw new HttpError(400, "That service isn't in the catalog.");
  const active = body.active === false ? 0 : 1;
  const oauthWithoutDob =
    (user.auth_provider === "google" || user.auth_provider === "apple") && !user.date_of_birth;
  if (active && oauthWithoutDob) {
    throw new HttpError(400, "Confirm your date of birth before activating services.");
  }
  if (def.ageGate && body.ageConfirmed === true && user.age_confirmed !== 1) {
    if (user.date_of_birth) {
      const age = ageInYears(user.date_of_birth);
      if (age === null || age < 18) throw new HttpError(400, "Babysitting providers need to be 18 or older.");
    }
    run("UPDATE users SET age_confirmed = 1 WHERE id = ?", [user.id]);
    user.age_confirmed = 1;
  }
  if (active && def.ageGate) assertCanProvide({ ...user, age_confirmed: user.age_confirmed }, category);
  const fields = profileFields(category);
  const { errors, clean } = validateFields(fields, readDetails(body.profile));
  if (errors.length) throw new HttpError(400, errors[0]);
  const subServices = cleanSubServices(body.subServices);
  const rate = body.rateCents == null || body.rateCents === "" ? null : Number(body.rateCents);
  if (rate != null && (!Number.isInteger(rate) || rate < 100)) throw new HttpError(400, "Enter a rate of at least $1.");
  run(
    `INSERT INTO provider_services (id, user_id, category, rate_cents, profile_json, active, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, category) DO UPDATE SET
       rate_cents = excluded.rate_cents,
       profile_json = excluded.profile_json,
       active = excluded.active`,
    [uid("svc"), user.id, category, rate, JSON.stringify({ ...clean, subServices }), active, now()],
  );
  if (category === brand.firstCategory) {
    if (typeof clean.cpr === "boolean") run("UPDATE users SET cpr_certified = ? WHERE id = ?", [clean.cpr ? 1 : 0, user.id]);
    if (typeof clean.firstAid === "boolean") run("UPDATE users SET first_aid = ? WHERE id = ?", [clean.firstAid ? 1 : 0, user.id]);
    if (typeof clean.transportation === "boolean") {
      run("UPDATE users SET own_transportation = ? WHERE id = ?", [clean.transportation ? 1 : 0, user.id]);
    }
    if (typeof clean.pets === "boolean") run("UPDATE users SET ok_with_pets = ? WHERE id = ?", [clean.pets ? 1 : 0, user.id]);
    if (typeof clean.maxKids === "number") run("UPDATE users SET max_kids = ? WHERE id = ?", [clean.maxKids, user.id]);
  }
  res.json({ services: servicesOf(user.id) });
}));

platform.post("/me/age", h((req, res) => {
  const user = authed(req);
  const body = bodyOf(req);
  if (body.confirmed !== true) throw new HttpError(400, "Confirm you are 18 or older.");
  let dob = user.date_of_birth;
  if (!dob) {
    dob = String(body.dateOfBirth ?? "").trim();
    const age = ageInYears(dob);
    if (age === null) throw new HttpError(400, "Enter a real date of birth.");
    if (age < 18) throw new HttpError(400, "Babysitting providers need to be 18 or older.");
    run("UPDATE users SET date_of_birth = ?, age = ?, age_verified_at = ? WHERE id = ?", [dob, age, now(), user.id]);
  } else {
    const age = ageInYears(dob);
    if (age === null || age < 18) throw new HttpError(400, "Babysitting providers need to be 18 or older.");
  }
  run("UPDATE users SET age_confirmed = 1 WHERE id = ?", [user.id]);
  res.json({ ok: true });
}));

platform.post("/me/connect", h(async (req, res) => {
  const user = authed(req);
  if (user.role !== "sitter") throw new HttpError(403, "Providers connect a payout account.");
  const link = await startConnectOnboarding(user);
  run("UPDATE users SET stripe_account_id = ? WHERE id = ?", [link.accountId, user.id]);
  res.json(link);
}));

platform.post("/me/background-check", h(async (req, res) => {
  const user = authed(req);
  if (user.role !== "sitter") throw new HttpError(403, "Providers request a check.");
  const result = await startBackgroundCheck({ userId: user.id, email: user.email, name: user.name });
  if (user.verification_status === "none") {
    run("UPDATE users SET verification_status = 'pending' WHERE id = ?", [user.id]);
  }
  res.json({ ...result, verificationStatus: user.verification_status === "none" ? "pending" : user.verification_status });
}));

platform.get("/me/earnings", h((req, res) => {
  const user = authed(req);
  if (user.role !== "sitter" && user.role !== "admin") throw new HttpError(403, "Providers have an earnings page.");
  const rows = all<{ kind: string; amount: number; n: number }>(
    `SELECT e.kind, SUM(e.amount_cents) AS amount, COUNT(*) AS n
     FROM payment_events e JOIN bookings b ON b.id = e.booking_id
     WHERE b.provider_id = ? GROUP BY e.kind`,
    [user.id],
  );
  const sum = (kind: string) => Number(rows.find((row) => row.kind === kind)?.amount ?? 0);
  const recent = all<{
    id: string;
    kind: string;
    amount_cents: number;
    fee_cents: number;
    note: string | null;
    created_at: string;
    booking_id: string;
  }>(
    `SELECT e.id, e.kind, e.amount_cents, e.fee_cents, e.note, e.created_at, e.booking_id
     FROM payment_events e JOIN bookings b ON b.id = e.booking_id
     WHERE b.provider_id = ? ORDER BY e.created_at DESC LIMIT 30`,
    [user.id],
  );
  const held = all<{ total: number }>(
    "SELECT SUM(total_cents) AS total FROM bookings WHERE provider_id = ? AND payment_status = 'authorized'",
    [user.id],
  );
  res.json({
    payoutsCents: sum("payout"),
    tipsCents: sum("tip"),
    heldCents: Number(held[0]?.total ?? 0),
    feesCents: Number(
      get<{ n: number }>(
        `SELECT SUM(e.fee_cents) AS n FROM payment_events e JOIN bookings b ON b.id = e.booking_id
         WHERE b.provider_id = ? AND e.kind = 'payout'`,
        [user.id],
      )?.n ?? 0,
    ),
    connectAccount: user.stripe_account_id,
    events: recent.map((row) => ({
      id: row.id,
      kind: row.kind,
      amountCents: row.amount_cents,
      feeCents: row.fee_cents,
      note: row.note,
      createdAt: row.created_at,
      bookingId: row.booking_id,
    })),
  });
}));

platform.get("/inbox", h((req, res) => {
  const user = authed(req);
  const threads = all<{
    id: string;
    booking_id: string | null;
    client_id: string;
    provider_id: string;
    client_name: string;
    provider_name: string;
    last_body: string | null;
    last_at: string | null;
  }>(
    `SELECT t.id, t.booking_id, t.client_id, t.provider_id, c.name AS client_name, p.name AS provider_name,
            (SELECT body FROM messages m WHERE m.thread_id = t.id ORDER BY m.created_at DESC LIMIT 1) AS last_body,
            (SELECT created_at FROM messages m WHERE m.thread_id = t.id ORDER BY m.created_at DESC LIMIT 1) AS last_at
     FROM threads t
     JOIN users c ON c.id = t.client_id
     JOIN users p ON p.id = t.provider_id
     WHERE t.client_id = ? OR t.provider_id = ?
     ORDER BY IFNULL(last_at, t.created_at) DESC`,
    [user.id, user.id],
  );
  res.json({
    threads: threads.map((row) => ({
      id: row.id,
      bookingId: row.booking_id,
      withName: user.id === row.client_id ? row.provider_name : row.client_name,
      lastBody: row.last_body,
      lastAt: row.last_at,
    })),
  });
}));

function openThread(clientId: string, providerId: string, bookingId: string | null) {
  const existing = bookingId
    ? get<{ id: string }>("SELECT id FROM threads WHERE booking_id = ? AND client_id = ? AND provider_id = ?", [
        bookingId,
        clientId,
        providerId,
      ])
    : get<{ id: string }>("SELECT id FROM threads WHERE booking_id IS NULL AND client_id = ? AND provider_id = ?", [
        clientId,
        providerId,
      ]);
  if (existing) return existing.id;
  const id = uid("thr");
  run("INSERT INTO threads (id, booking_id, client_id, provider_id, created_at) VALUES (?, ?, ?, ?, ?)", [
    id,
    bookingId,
    clientId,
    providerId,
    now(),
  ]);
  return id;
}

platform.post("/threads", h((req, res) => {
  const user = authed(req);
  const body = bodyOf(req);
  if (body.clubId && body.memberId) {
    const clubId = String(body.clubId);
    const memberId = String(body.memberId);
    const club = get<{ kind: string | null }>("SELECT kind FROM clubs WHERE id = ?", [clubId]);
    if (!club) throw new HttpError(404, "That circle doesn't exist.");
    if (memberId === user.id) throw new HttpError(400, "Pick someone else.");
    if (!isMember(user.id, clubId) || !isMember(memberId, clubId)) {
      throw new HttpError(403, "You can only message people in a circle you share.");
    }
    if (club.kind === "business" || club.kind === "agents") {
      throw new HttpError(403, "Members of this circle can't message each other.");
    }
    const text = requiredText(body.body, "Message", 2000);
    const threadId = openThread(user.id, memberId, null);
    const id = uid("msg");
    run("INSERT INTO messages (id, thread_id, sender_id, body, created_at) VALUES (?, ?, ?, ?, ?)", [
      id,
      threadId,
      user.id,
      text,
      now(),
    ]);
    notify(memberId, `${user.name}: ${text.slice(0, 80)}`, `/inbox/${threadId}`);
    res.status(201).json({ threadId });
    return;
  }
  if (body.threadId) {
    const thread = get<{ id: string; client_id: string; provider_id: string }>(
      "SELECT id, client_id, provider_id FROM threads WHERE id = ?",
      [String(body.threadId)],
    );
    if (!thread || (thread.client_id !== user.id && thread.provider_id !== user.id)) {
      throw new HttpError(404, "That conversation doesn't exist.");
    }
    const text = requiredText(body.body, "Message", 2000);
    run("INSERT INTO messages (id, thread_id, sender_id, body, created_at) VALUES (?, ?, ?, ?, ?)", [
      uid("msg"),
      thread.id,
      user.id,
      text,
      now(),
    ]);
    notify(user.id === thread.client_id ? thread.provider_id : thread.client_id, `${user.name}: ${text.slice(0, 80)}`, `/inbox/${thread.id}`);
    res.status(201).json({ threadId: thread.id });
    return;
  }
  const bookingId = body.bookingId ? String(body.bookingId) : null;
  let clientId = "";
  let providerId = "";
  if (bookingId) {
    const { booking } = present(user, bookingId);
    if (!booking.provider_id) throw new HttpError(409, "A provider has to be on the job before you can message.");
    if (user.id !== booking.parent_id && user.id !== booking.provider_id) {
      throw new HttpError(403, "Only the client and provider on this job can message.");
    }
    clientId = booking.parent_id;
    providerId = booking.provider_id;
  } else {
    providerId = requiredText(body.providerId, "Provider", 40);
    const provider = userById(providerId);
    if (!provider || provider.role !== "sitter") throw new HttpError(404, "That provider doesn't exist.");
    if (user.role !== "parent") throw new HttpError(403, "Clients start a conversation.");
    clientId = user.id;
  }
  const text = requiredText(body.body, "Message", 2000);
  const threadId = openThread(clientId, providerId, bookingId);
  const id = uid("msg");
  run("INSERT INTO messages (id, thread_id, sender_id, body, created_at) VALUES (?, ?, ?, ?, ?)", [
    id,
    threadId,
    user.id,
    text,
    now(),
  ]);
  const other = user.id === clientId ? providerId : clientId;
  notify(other, `${user.name}: ${text.slice(0, 80)}`, `/inbox/${threadId}`);
  res.status(201).json({ threadId });
}));

platform.get("/threads/:id", h((req, res) => {
  const user = authed(req);
  const thread = get<{ id: string; booking_id: string | null; client_id: string; provider_id: string }>(
    "SELECT id, booking_id, client_id, provider_id FROM threads WHERE id = ?",
    [req.params.id],
  );
  if (!thread || (thread.client_id !== user.id && thread.provider_id !== user.id && user.role !== "admin")) {
    throw new HttpError(404, "That conversation doesn't exist.");
  }
  const messages = all<{ id: string; sender_id: string; name: string; body: string; created_at: string }>(
    `SELECT m.id, m.sender_id, u.name, m.body, m.created_at
     FROM messages m JOIN users u ON u.id = m.sender_id
     WHERE m.thread_id = ? ORDER BY m.created_at`,
    [thread.id],
  ).map((row) => ({
    id: row.id,
    senderId: row.sender_id,
    senderName: row.name,
    body: row.body,
    mine: row.sender_id === user.id,
    createdAt: row.created_at,
  }));
  res.json({ thread: { id: thread.id, bookingId: thread.booking_id }, messages });
}));

platform.post("/bookings/:id/quotes", h((req, res) => {
  const user = authed(req);
  const booking = loadBooking(req.params.id);
  if (!booking) throw new HttpError(404, "That job doesn't exist.");
  if (user.role !== "sitter" || !booking.club_id || !isProvider(user.id, booking.club_id)) {
    throw new HttpError(403, "Providers in this circle can quote.");
  }
  if (!offersCategory(user.id, booking.category)) throw new HttpError(403, "Add this service on your profile first.");
  assertCanProvide(user, booking.category);
  if (booking.status !== "requested" || booking.provider_id) throw new HttpError(409, "This job isn't open for quotes.");
  const body = bodyOf(req);
  const amount = Number(body.amountCents);
  if (!Number.isInteger(amount) || amount < 100) throw new HttpError(400, "Enter a quote of at least $1.");
  const message = String(body.message ?? "").trim().slice(0, 500);
  run(
    `INSERT INTO quotes (id, booking_id, provider_id, amount_cents, message, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'offered', ?)
     ON CONFLICT(booking_id, provider_id) DO UPDATE SET amount_cents = excluded.amount_cents, message = excluded.message, status = 'offered'`,
    [uid("quo"), booking.id, user.id, amount, message, now()],
  );
  notify(booking.parent_id, `${user.name} quoted $${(amount / 100).toFixed(2)} on your ${booking.service_date} job.`, `/bookings/${booking.id}`);
  res.status(201).json({ booking: present(user, booking.id).dto });
}));

platform.post("/quotes/:id/accept", h((req, res) => {
  const user = authed(req);
  const quote = get<{ id: string; booking_id: string; provider_id: string; amount_cents: number; status: string }>(
    "SELECT id, booking_id, provider_id, amount_cents, status FROM quotes WHERE id = ?",
    [req.params.id],
  );
  if (!quote) throw new HttpError(404, "That quote doesn't exist.");
  const booking = loadBooking(quote.booking_id);
  if (!booking || booking.parent_id !== user.id) throw new HttpError(403, "Only the client can accept a quote.");
  if (booking.status !== "requested" || booking.provider_id) throw new HttpError(409, "This job already has a provider.");
  const provider = userById(quote.provider_id);
  if (!provider) throw new HttpError(404, "That provider doesn't exist.");
  assertCanProvide(provider, booking.category);
  const result = run(
    `UPDATE bookings SET provider_id = ?, status = 'confirmed', hourly_rate_cents = ?, total_cents = ?, updated_at = ?
     WHERE id = ? AND status = 'requested' AND provider_id IS NULL`,
    [quote.provider_id, quote.amount_cents, quote.amount_cents, now(), booking.id],
  );
  if (!changed(result)) throw new HttpError(409, "This job already has a provider.");
  run("UPDATE quotes SET status = 'accepted' WHERE id = ?", [quote.id]);
  run("UPDATE quotes SET status = 'declined' WHERE booking_id = ? AND id != ?", [booking.id, quote.id]);
  notify(quote.provider_id, `${user.name} accepted your quote.`, `/bookings/${booking.id}`);
  res.json({ booking: present(user, booking.id).dto });
}));

platform.post("/bookings/:id/tip", h(async (req, res) => {
  const user = authed(req);
  const booking = loadBooking(req.params.id);
  if (!booking || booking.parent_id !== user.id) throw new HttpError(403, "Only the client can tip.");
  if (booking.status !== "paid" && booking.status !== "reviewed") throw new HttpError(409, "Tips open after the job is paid.");
  const body = bodyOf(req);
  const amount = Number(body.amountCents);
  if (!Number.isInteger(amount) || amount < 100 || amount > 50000) throw new HttpError(400, "Enter a tip between $1 and $500.");
  const tip = await chargeTip({
    bookingId: booking.id,
    amountCents: amount,
    cardNumber: String(body.cardNumber ?? ""),
    destinationAccount: booking.provider_stripe,
  });
  run("UPDATE bookings SET tip_cents = tip_cents + ?, updated_at = ? WHERE id = ?", [amount, now(), booking.id]);
  if (booking.provider_id) notify(booking.provider_id, `${user.name} tipped $${(amount / 100).toFixed(2)}.`, `/bookings/${booking.id}`);
  res.json({ booking: present(user, booking.id).dto, provider: tip.provider });
}));

platform.post("/bookings/:id/provider-cancel", h(async (req, res) => {
  const user = authed(req);
  const booking = loadBooking(req.params.id);
  if (!booking || booking.provider_id !== user.id) throw new HttpError(403, "Only the booked provider can cancel.");
  if (booking.status !== "confirmed" && booking.status !== "requested") {
    throw new HttpError(409, "After the job starts, use a dispute instead of cancelling.");
  }
  if (hoursUntilStart(booking.service_date, booking.start_time) < 0 && booking.status === "confirmed") {
    throw new HttpError(409, "This job has already started.");
  }
  if (booking.payment_status === "authorized" || booking.payment_status === "paid") {
    await voidOrRefund({
      bookingId: booking.id,
      paymentIntentId: booking.payment_intent_id,
      paymentStatus: booking.payment_status,
      amountCents: booking.total_cents,
      provider: booking.payment_provider,
    });
  }
  run(
    `UPDATE bookings SET status = 'cancelled', payment_status = CASE WHEN payment_status = 'unpaid' THEN 'unpaid' ELSE 'refunded' END,
      refund_cents = CASE WHEN payment_status = 'unpaid' THEN 0 ELSE total_cents END, updated_at = ?
     WHERE id = ?`,
    [now(), booking.id],
  );
  notify(booking.parent_id, `${user.name} cancelled the job.`, `/bookings/${booking.id}`);
  res.json({ booking: present(user, booking.id).dto });
}));

platform.get("/bookings/:id/receipt", h((req, res) => {
  const user = authed(req);
  const { booking, dto } = present(user, req.params.id);
  if (user.id !== booking.parent_id && user.id !== booking.provider_id && user.role !== "admin") {
    throw new HttpError(403, "Receipts are for the people on the job.");
  }
  const serviceCents = booking.total_cents;
  const tipCents = booking.tip_cents ?? 0;
  const receipt = {
    brand: brand.name,
    bookingId: booking.id,
    category: dto.categoryName,
    date: booking.service_date,
    client: booking.parent_name,
    provider: booking.provider_name,
    serviceCents,
    tipCents,
    totalCents: serviceCents + tipCents,
    paymentStatus: booking.payment_status,
  };
  const seesFee = user.id === booking.provider_id || user.role === "admin";
  if (!seesFee) {
    res.json({ receipt });
    return;
  }
  const events = all<{ kind: string; amount_cents: number; fee_cents: number; provider: string; external_id: string | null; created_at: string }>(
    "SELECT kind, amount_cents, fee_cents, provider, external_id, created_at FROM payment_events WHERE booking_id = ? ORDER BY created_at",
    [booking.id],
  );
  const split = splitAmount(booking.total_cents, feePercentFor(booking.category));
  res.json({
    receipt: {
      ...receipt,
      refundCents: booking.refund_cents,
      feePercent: split.percent,
      feeCents: booking.platform_fee_cents ?? split.feeCents,
      payoutCents: booking.provider_payout_cents ?? split.payoutCents,
      card: "Test card",
      events,
    },
  });
}));

platform.post("/bookings/:id/dispute", h((req, res) => {
  const user = authed(req);
  const booking = loadBooking(req.params.id);
  if (!booking) throw new HttpError(404, "That job doesn't exist.");
  if (user.id !== booking.parent_id && user.id !== booking.provider_id) throw new HttpError(403, "Only the people on the job can open a dispute.");
  const text = requiredText(bodyOf(req).body, "What happened", 2000);
  const id = uid("dsp");
  run("INSERT INTO disputes (id, booking_id, opened_by, body, status, created_at) VALUES (?, ?, ?, ?, 'open', ?)", [
    id,
    booking.id,
    user.id,
    text,
    now(),
  ]);
  const admins = all<{ id: string }>("SELECT id FROM users WHERE role = 'admin' AND deleted_at IS NULL");
  for (const row of admins) notify(row.id, `${user.name} opened a dispute.`, `/admin`);
  res.status(201).json({ id });
}));

platform.post("/vouches", h((req, res) => {
  const user = authed(req);
  if (!accountIsActive(user) && user.role === "sitter") throw new HttpError(403, "A parent or guardian still needs to approve this account.");
  const body = bodyOf(req);
  const clubId = requiredText(body.clubId, "Circle", 40);
  const providerId = requiredText(body.providerId, "Provider", 40);
  const text = requiredText(body.body, "Vouch", 500);
  const sentiment = String(body.priceSentiment ?? "").trim().toLowerCase();
  if (sentiment && !["fair", "great", "high"].includes(sentiment)) {
    throw new HttpError(400, "Pick Fair, Great, or High.");
  }
  const tags = parseVouchTags(body.tags);
  if (!isMember(user.id, clubId) || !isProvider(providerId, clubId)) {
    throw new HttpError(403, "You can vouch for providers in your circles.");
  }
  run(
    `INSERT INTO vouches (id, club_id, voucher_id, provider_id, body, created_at, price_sentiment, tags_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(voucher_id, provider_id, club_id) DO UPDATE SET body = excluded.body, price_sentiment = excluded.price_sentiment, tags_json = excluded.tags_json`,
    [uid("vouch"), clubId, user.id, providerId, text, now(), sentiment || null, JSON.stringify(tags)],
  );
  notify(providerId, `${circleFacingName(user)} vouched for you.`, `/sitters/${providerId}`);
  res.status(201).json({ ok: true });
}));

platform.post("/reports", h((req, res) => {
  const user = authed(req);
  const body = bodyOf(req);
  const targetType = requiredText(body.targetType, "Type", 20);
  if (!["user", "booking", "message", "post"].includes(targetType)) throw new HttpError(400, "That report type isn't supported.");
  const targetId = requiredText(body.targetId, "Target", 40);
  const reason = requiredText(body.reason, "Reason", 500);
  run("INSERT INTO reports (id, reporter_id, target_type, target_id, reason, status, created_at) VALUES (?, ?, ?, ?, ?, 'open', ?)", [
    uid("rpt"),
    user.id,
    targetType,
    targetId,
    reason,
    now(),
  ]);
  res.status(201).json({ ok: true });
}));

platform.get("/admin/disputes", h((_req, res) => {
  admin(_req);
  const disputes = all<{
    id: string;
    booking_id: string;
    body: string;
    status: string;
    resolution: string | null;
    created_at: string;
    name: string;
  }>(
    `SELECT d.id, d.booking_id, d.body, d.status, d.resolution, d.created_at, u.name
     FROM disputes d JOIN users u ON u.id = d.opened_by ORDER BY d.created_at DESC`,
  );
  res.json({
    disputes: disputes.map((row) => ({
      id: row.id,
      bookingId: row.booking_id,
      body: row.body,
      status: row.status,
      resolution: row.resolution,
      createdAt: row.created_at,
      openedBy: row.name,
    })),
  });
}));

platform.post("/admin/disputes/:id", h(async (req, res) => {
  admin(req);
  const dispute = get<{ id: string; booking_id: string; status: string }>(
    "SELECT id, booking_id, status FROM disputes WHERE id = ?",
    [req.params.id],
  );
  if (!dispute) throw new HttpError(404, "That dispute doesn't exist.");
  const body = bodyOf(req);
  const resolution = requiredText(body.resolution, "Resolution", 1000);
  const booking = loadBooking(dispute.booking_id);
  if (body.refund === true && booking && (booking.payment_status === "paid" || booking.payment_status === "authorized")) {
    await voidOrRefund({
      bookingId: booking.id,
      paymentIntentId: booking.payment_intent_id,
      paymentStatus: booking.payment_status,
      amountCents: booking.total_cents - booking.refund_cents,
      provider: booking.payment_provider,
    });
    run("UPDATE bookings SET payment_status = 'refunded', refund_cents = total_cents, payout_status = 'reversed', updated_at = ? WHERE id = ?", [
      now(),
      booking.id,
    ]);
  }
  run("UPDATE disputes SET status = 'resolved', resolution = ? WHERE id = ?", [resolution, dispute.id]);
  if (booking) {
    notify(booking.parent_id, "An admin resolved your dispute.", `/bookings/${booking.id}`);
    if (booking.provider_id) notify(booking.provider_id, "An admin resolved a dispute on your job.", `/bookings/${booking.id}`);
  }
  res.json({ ok: true });
}));

platform.get("/admin/reports", h((req, res) => {
  admin(req);
  const reports = all<{
    id: string;
    target_type: string;
    target_id: string;
    reason: string;
    status: string;
    created_at: string;
    name: string;
  }>(
    `SELECT r.id, r.target_type, r.target_id, r.reason, r.status, r.created_at, u.name
     FROM reports r JOIN users u ON u.id = r.reporter_id ORDER BY r.created_at DESC`,
  );
  res.json({
    reports: reports.map((row) => ({
      id: row.id,
      targetType: row.target_type,
      targetId: row.target_id,
      reason: row.reason,
      status: row.status,
      createdAt: row.created_at,
      reporter: row.name,
    })),
  });
}));

platform.post("/admin/reports/:id", h((req, res) => {
  admin(req);
  const status = String(bodyOf(req).status ?? "");
  if (!["open", "reviewed", "dismissed"].includes(status)) throw new HttpError(400, "Status must be open, reviewed, or dismissed.");
  const result = run("UPDATE reports SET status = ? WHERE id = ?", [status, req.params.id]);
  if (!changed(result)) throw new HttpError(404, "That report doesn't exist.");
  res.json({ ok: true });
}));

platform.patch("/admin/categories/:slug", h((req, res) => {
  admin(req);
  const fee = Number(bodyOf(req).feePercent);
  if (!Number.isInteger(fee) || fee < 0 || fee > 50) throw new HttpError(400, "Fee percent must be a whole number from 0 to 50.");
  const result = run("UPDATE service_categories SET fee_percent = ?, fee_custom = 1 WHERE slug = ?", [fee, req.params.slug]);
  if (!changed(result)) throw new HttpError(404, "That category doesn't exist.");
  res.json({ ok: true, feePercent: fee });
}));

platform.get("/admin/analytics", h((req, res) => {
  admin(req);
  const count = (sql: string) => Number(get<{ n: number }>(sql)?.n ?? 0);
  const byCategory = all<{ category: string; name: string; jobs: number; paid_cents: number; fees: number }>(
    `SELECT b.category, sc.name, COUNT(*) AS jobs,
            SUM(CASE WHEN b.payment_status IN ('paid', 'partial') THEN b.total_cents ELSE 0 END) AS paid_cents,
            SUM(IFNULL(b.platform_fee_cents, 0)) AS fees
     FROM bookings b JOIN service_categories sc ON sc.slug = b.category
     GROUP BY b.category ORDER BY sc.sort_order`,
  );
  res.json({
    users: count("SELECT COUNT(*) AS n FROM users WHERE deleted_at IS NULL"),
    providers: count("SELECT COUNT(*) AS n FROM users WHERE role = 'sitter' AND deleted_at IS NULL"),
    clubs: count("SELECT COUNT(*) AS n FROM clubs"),
    openDisputes: count("SELECT COUNT(*) AS n FROM disputes WHERE status = 'open'"),
    openReports: count("SELECT COUNT(*) AS n FROM reports WHERE status = 'open'"),
    gmvCents: Number(get<{ n: number }>("SELECT SUM(total_cents) AS n FROM bookings WHERE payment_status IN ('paid', 'partial')")?.n ?? 0),
    feeCents: Number(get<{ n: number }>("SELECT SUM(platform_fee_cents) AS n FROM bookings")?.n ?? 0),
    byCategory,
    backgroundCheck: backgroundCheckMode(),
    mailer: mailerMode(),
  });
}));
