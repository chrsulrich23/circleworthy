import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { brand } from "../shared/brand.ts";
import { categoryBySlug, jobFields, readDetails, validateFields } from "../shared/catalog.ts";
import { hoursBetween, totalCents } from "../shared/time.ts";
import { all, get, run, uid, now } from "./db.ts";
import { sendMail } from "./mail.ts";
import { HttpError, feePercentFor, splitAmount } from "./payments.ts";

export { HttpError };

export type Role = "parent" | "sitter" | "admin";
export type Access = "parent" | "sitter" | "admin" | "member" | "candidate";

export type UserRow = {
  id: string;
  email: string;
  password_hash: string | null;
  role: Role;
  name: string;
  phone: string | null;
  photo_url: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  household: string | null;
  bio: string | null;
  age: number | null;
  hourly_rate_cents: number | null;
  cpr_certified: number;
  first_aid: number;
  own_transportation: number;
  ok_with_pets: number;
  max_kids: number | null;
  verification_status: string;
  stripe_customer_id: string | null;
  stripe_account_id: string | null;
  auth_provider: string;
  age_confirmed: number;
  onboarding_seen: number;
  card_last4: string | null;
  business_name: string | null;
  license_text: string | null;
  brokerage: string | null;
  deleted_at: string | null;
  created_at: string;
};

export type ChildRow = {
  id: string;
  parent_id: string;
  name: string;
  age: number | null;
  allergies: string | null;
  medications: string | null;
  notes: string | null;
  bedtime: string | null;
};

export type BookingRow = {
  id: string;
  club_id: string | null;
  category: string;
  parent_id: string;
  provider_id: string | null;
  kind: string;
  status: string;
  service_date: string;
  start_time: string;
  end_time: string;
  home_by: string | null;
  kids_count: number;
  kids_json: string;
  requirements: string | null;
  instructions: string | null;
  hourly_rate_cents: number;
  total_cents: number;
  address: string | null;
  parent_phone: string | null;
  parent_name: string;
  platform_fee_cents: number | null;
  provider_payout_cents: number | null;
  payment_provider: string | null;
  payment_intent_id: string | null;
  payment_status: string;
  details_json: string;
  tip_cents: number;
  refund_cents: number;
  payout_status: string;
  payout_id: string | null;
  created_at: string;
  updated_at: string;
  club_name: string | null;
  category_name: string | null;
  provider_name: string | null;
  provider_phone: string | null;
  provider_photo: string | null;
  provider_stripe: string | null;
  parent_photo: string | null;
};

const BOOKING_SELECT = `
  SELECT b.*,
    c.name AS club_name,
    sc.name AS category_name,
    sp.name AS provider_name,
    sp.phone AS provider_phone,
    sp.photo_url AS provider_photo,
    sp.stripe_account_id AS provider_stripe,
    pa.photo_url AS parent_photo
  FROM bookings b
  LEFT JOIN clubs c ON c.id = b.club_id
  LEFT JOIN service_categories sc ON sc.slug = b.category
  LEFT JOIN users sp ON sp.id = b.provider_id
  LEFT JOIN users pa ON pa.id = b.parent_id
`;

export function userById(id: string) {
  return get<UserRow>("SELECT * FROM users WHERE id = ?", [id]);
}

export function userByEmail(email: string) {
  return get<UserRow>("SELECT * FROM users WHERE email = ?", [email]);
}

export function normalizeEmail(value: unknown) {
  return String(value ?? "").trim().toLowerCase();
}

export function hashPassword(password: string) {
  return bcrypt.hashSync(password, 8);
}

export function checkPassword(password: string, hash: string | null) {
  if (!hash) return false;
  return bcrypt.compareSync(password, hash);
}

export function publicOrigin() {
  return (process.env.PUBLIC_URL || "http://localhost:5173").replace(/\/$/, "");
}

export function requiredText(value: unknown, label: string, max: number) {
  const text = String(value ?? "").trim();
  if (!text) throw new HttpError(400, `${label} is required.`);
  if (text.length > max) throw new HttpError(400, `${label} is too long.`);
  return text;
}

export function optionalText(value: unknown, max: number) {
  const text = String(value ?? "").trim();
  if (text.length > max) throw new HttpError(400, "That text is too long.");
  return text;
}

export function assertDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new HttpError(400, "Pick a date.");
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw new HttpError(400, "That date isn't valid.");
  }
}

export function assertTime(value: string) {
  if (!/^\d{2}:\d{2}$/.test(value)) throw new HttpError(400, "Pick a time.");
  const [hour, minute] = value.split(":").map(Number);
  if (hour > 23 || minute > 59) throw new HttpError(400, "That time isn't valid.");
}

export function weekdayOf(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day).getDay();
}

export function ratingOf(userId: string) {
  const row = get<{ avg: number | null; n: number }>(
    "SELECT AVG(stars) AS avg, COUNT(*) AS n FROM reviews WHERE subject_id = ?",
    [userId],
  );
  const count = Number(row?.n ?? 0);
  return {
    rating: count ? Math.round(Number(row?.avg ?? 0) * 10) / 10 : null,
    ratingCount: count,
  };
}

export function userDto(user: UserRow, level: "card" | "self" | "contact") {
  const { rating, ratingCount } = ratingOf(user.id);
  const card = {
    id: user.id,
    name: user.name,
    role: user.role,
    photoUrl: user.photo_url,
    city: user.city,
    state: user.state,
    bio: user.bio,
    age: user.age,
    hourlyRateCents: user.hourly_rate_cents,
    cpr: user.cpr_certified === 1,
    firstAid: user.first_aid === 1,
    transportation: user.own_transportation === 1,
    pets: user.ok_with_pets === 1,
    maxKids: user.max_kids,
    verificationStatus: user.verification_status,
    rating,
    ratingCount,
  };
  if (level === "card") return card;
  const contact = {
    ...card,
    phone: user.phone,
    address: user.address,
    zip: user.zip,
    household: user.household,
  };
  if (level === "contact") return contact;
  return {
    ...contact,
    email: user.email,
    stripeAccountId: user.stripe_account_id,
    authProvider: user.auth_provider,
    ageConfirmed: user.age_confirmed === 1,
    onboardingSeen: user.onboarding_seen === 1,
    cardLast4: user.card_last4,
    businessName: user.business_name,
    license: user.license_text,
    brokerage: user.brokerage,
  };
}

export function childDto(child: ChildRow) {
  return {
    id: child.id,
    name: child.name,
    age: child.age,
    allergies: child.allergies ?? "",
    medications: child.medications ?? "",
    notes: child.notes ?? "",
    bedtime: child.bedtime ?? "",
  };
}

export function childrenOf(parentId: string) {
  return all<ChildRow>("SELECT * FROM children WHERE parent_id = ? ORDER BY name", [parentId]).map(childDto);
}

export function isMember(userId: string, clubId: string) {
  return Boolean(get("SELECT 1 AS ok FROM club_members WHERE user_id = ? AND club_id = ?", [userId, clubId]));
}

export function isAdmin(userId: string, clubId: string) {
  return Boolean(
    get("SELECT 1 AS ok FROM club_members WHERE user_id = ? AND club_id = ? AND is_admin = 1", [userId, clubId]),
  );
}

export function isProvider(userId: string, clubId: string) {
  return Boolean(get("SELECT 1 AS ok FROM club_providers WHERE provider_id = ? AND club_id = ?", [userId, clubId]));
}

export function privateClub(kind: string | null | undefined) {
  return kind === "business" || kind === "agents";
}

export function agentBusinessIds(userId: string) {
  return all<{ id: string }>(
    `SELECT parent.id AS id FROM clubs parent
     JOIN clubs agents ON agents.parent_club_id = parent.id AND agents.kind = 'agents'
     JOIN club_members cm ON cm.club_id = agents.id AND cm.user_id = ?`,
    [userId],
  ).map((row) => row.id);
}

export function sharedClubIds(parentId: string, providerId: string) {
  return all<{ id: string }>(
    `SELECT c.id FROM clubs c
     JOIN club_members cm ON cm.club_id = c.id AND cm.user_id = ?
     JOIN club_providers cp ON cp.club_id = c.id AND cp.provider_id = ?`,
    [parentId, providerId],
  ).map((row) => row.id);
}

export function notify(userId: string, message: string, href?: string | null) {
  run("INSERT INTO activity (id, user_id, message, href, created_at) VALUES (?, ?, ?, ?, ?)", [
    uid("act"),
    userId,
    message,
    href ?? null,
    now(),
  ]);
  const person = userById(userId);
  if (!person?.email || person.deleted_at) return;
  const link = href ? `\n\n${publicOrigin()}${href}` : "";
  void sendMail({
    to: person.email,
    subject: message.slice(0, 90),
    text: `${message}${link}\n\n${brand.name} — ${brand.tagline}`,
  }).catch((error) => {
    console.error(`[${brand.name} mail]`, error instanceof Error ? error.message : error);
  });
}

export function offersCategory(userId: string, category: string) {
  if (get("SELECT 1 AS ok FROM provider_services WHERE user_id = ? AND category = ? AND active = 1", [userId, category])) {
    return true;
  }
  if (category !== brand.firstCategory) return false;
  return !get("SELECT 1 AS ok FROM provider_services WHERE user_id = ?", [userId]);
}

export function assertCanProvide(user: UserRow, category: string) {
  const def = categoryBySlug(category);
  if (!def?.ageGate) return;
  if (user.age != null && user.age < 18) {
    throw new HttpError(403, "Babysitting providers need to be 18 or older.");
  }
  if (user.age_confirmed !== 1) {
    throw new HttpError(403, "Confirm you are 18 or older before taking a babysitting job.");
  }
}

export function trustFor(providerId: string, viewerId: string) {
  const friendsUsed = all<{ id: string; name: string }>(
    `SELECT DISTINCT u.id, u.name
     FROM bookings b
     JOIN users u ON u.id = b.parent_id
     WHERE b.provider_id = ?
       AND b.status IN ('paid', 'reviewed')
       AND b.parent_id IN (
         SELECT cm2.user_id FROM club_members cm
         JOIN club_members cm2 ON cm2.club_id = cm.club_id AND cm2.user_id != cm.user_id
         JOIN clubs c ON c.id = cm.club_id AND IFNULL(c.kind, 'friends') = 'friends'
         WHERE cm.user_id = ?
       )
       AND (b.club_id IS NULL OR b.club_id NOT IN (SELECT id FROM clubs WHERE kind = 'business'))
     ORDER BY u.name`,
    [providerId, viewerId],
  );
  const vouches = all<{ id: string; body: string; name: string; club: string }>(
    `SELECT v.id, v.body, u.name, c.name AS club
     FROM vouches v
     JOIN users u ON u.id = v.voucher_id
     JOIN clubs c ON c.id = v.club_id
     WHERE v.provider_id = ?
       AND v.club_id IN (SELECT club_id FROM club_members WHERE user_id = ?)
       AND IFNULL(c.kind, 'friends') = 'friends'
     ORDER BY v.created_at DESC`,
    [providerId, viewerId],
  );
  return { friendsUsed, vouches };
}

export function servicesOf(userId: string) {
  return all<{
    category: string;
    rate_cents: number | null;
    profile_json: string;
    active: number;
    name: string;
  }>(
    `SELECT ps.category, ps.rate_cents, ps.profile_json, ps.active, sc.name
     FROM provider_services ps
     JOIN service_categories sc ON sc.slug = ps.category
     WHERE ps.user_id = ?
     ORDER BY sc.sort_order`,
    [userId],
  ).map((row) => ({
    category: row.category,
    name: row.name,
    rateCents: row.rate_cents,
    active: row.active === 1,
    profile: JSON.parse(row.profile_json || "{}") as Record<string, string | number | boolean>,
  }));
}

export function sharesFriendsClub(a: string, b: string) {
  if (a === b) return true;
  return Boolean(
    get(
      `SELECT 1 AS ok
       FROM club_members m1
       JOIN club_members m2 ON m2.club_id = m1.club_id AND m2.user_id = ?
       JOIN clubs c ON c.id = m1.club_id AND IFNULL(c.kind, 'friends') = 'friends'
       WHERE m1.user_id = ?`,
      [b, a],
    ),
  );
}

export function notifyClub(
  clubId: string,
  message: string,
  href: string,
  opts?: { except?: string; sitters?: boolean },
) {
  const club = get<{ kind: string | null }>("SELECT kind FROM clubs WHERE id = ?", [clubId]);
  const business = privateClub(club?.kind);
  const ids = new Set(
    all<{ id: string }>(
      business
        ? "SELECT user_id AS id FROM club_members WHERE club_id = ? AND is_admin = 1"
        : "SELECT user_id AS id FROM club_members WHERE club_id = ?",
      [clubId],
    ).map((row) => row.id),
  );
  if (opts?.sitters) {
    for (const row of all<{ id: string }>("SELECT provider_id AS id FROM club_providers WHERE club_id = ?", [clubId])) {
      ids.add(row.id);
    }
  }
  if (opts?.except) ids.delete(opts.except);
  for (const id of ids) notify(id, message, href);
}

export function createSession(userId: string) {
  const token = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  run("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)", [token, userId, expires]);
  return token;
}

export function authBody(user: UserRow) {
  return { token: createSession(user.id), user: userDto(user, "self") };
}

export function loadBooking(id: string) {
  return get<BookingRow>(`${BOOKING_SELECT} WHERE b.id = ?`, [id]);
}

export function loadBookings(whereSql: string, params: unknown[]) {
  return all<BookingRow>(`${BOOKING_SELECT} WHERE ${whereSql} ORDER BY b.service_date, b.start_time`, params);
}

export function bookingAccess(user: UserRow, booking: BookingRow): Access | null {
  if (user.role === "admin") return "admin";
  if (booking.parent_id === user.id) return "parent";
  if (booking.provider_id && booking.provider_id === user.id) return "sitter";
  if (
    booking.kind === "open_post" &&
    booking.status === "requested" &&
    !booking.provider_id &&
    booking.club_id &&
    isProvider(user.id, booking.club_id)
  ) {
    return "candidate";
  }
  if (booking.club_id && (isMember(user.id, booking.club_id) || isProvider(user.id, booking.club_id))) {
    return "member";
  }
  return null;
}

function reviewsFor(bookingId: string) {
  return all<{
    id: string;
    author_id: string;
    author_name: string;
    author_role: string;
    subject_id: string;
    stars: number;
    body: string;
    created_at: string;
  }>(
    `SELECT r.id, r.author_id, r.subject_id, r.stars, r.body, r.created_at,
            u.name AS author_name, u.role AS author_role
     FROM reviews r JOIN users u ON u.id = r.author_id
     WHERE r.booking_id = ?
     ORDER BY r.created_at`,
    [bookingId],
  ).map((row) => ({
    id: row.id,
    authorId: row.author_id,
    authorName: row.author_name,
    authorRole: row.author_role,
    subjectId: row.subject_id,
    stars: row.stars,
    body: row.body,
    createdAt: row.created_at,
  }));
}

export function bookingDto(booking: BookingRow, user: UserRow, opts?: { reviews?: boolean }) {
  const access = bookingAccess(user, booking);
  if (!access) return null;
  const privateView = access === "parent" || access === "sitter" || access === "admin";
  const reviews = opts?.reviews === false ? [] : reviewsFor(booking.id);
  const mine = reviews.find((review) => review.authorId === user.id) ?? null;
  const seesFee = access === "sitter" || access === "admin";
  const split = seesFee ? splitAmount(booking.total_cents, feePercentFor(booking.category)) : null;
  const kids = privateView ? JSON.parse(booking.kids_json || "[]") : null;
  return {
    id: booking.id,
    clubId: booking.club_id,
    clubName: booking.club_name,
    category: booking.category,
    categoryName: booking.category_name,
    kind: booking.kind,
    status: booking.status,
    date: booking.service_date,
    startTime: booking.start_time,
    endTime: booking.end_time,
    homeBy: booking.home_by,
    kidsCount: booking.kids_count,
    kids,
    requirements: booking.requirements ?? "",
    instructions: privateView ? booking.instructions ?? "" : null,
    hourlyRateCents: booking.hourly_rate_cents,
    totalCents: booking.total_cents,
    parent: {
      id: booking.parent_id,
      name: booking.parent_name,
      phone: privateView ? booking.parent_phone : null,
      photoUrl: booking.parent_photo,
    },
    provider: booking.provider_id
      ? {
          id: booking.provider_id,
          name: booking.provider_name,
          phone: privateView ? booking.provider_phone : null,
          photoUrl: booking.provider_photo,
        }
      : null,
    address: privateView ? booking.address : null,
    paymentStatus: booking.payment_status,
    paymentProvider: privateView ? booking.payment_provider : null,
    paymentIntentId: privateView && (access === "parent" || access === "admin") ? booking.payment_intent_id : null,
    ...(seesFee && split
      ? {
          platformFeeCents: booking.platform_fee_cents,
          providerPayoutCents: booking.provider_payout_cents,
          feePreview: {
            percent: split.percent,
            feeCents: booking.platform_fee_cents ?? split.feeCents,
            payoutCents: booking.provider_payout_cents ?? split.payoutCents,
            settled: booking.payment_status === "paid",
          },
        }
      : {}),
    myReview: mine ? { stars: mine.stars, body: mine.body } : null,
    reviews: privateView ? reviews : [],
    details: JSON.parse(booking.details_json || "{}") as Record<string, string | number | boolean>,
    tipCents: booking.tip_cents ?? 0,
    refundCents: booking.refund_cents ?? 0,
    payoutStatus: booking.payout_status ?? "none",
    quotes: all<{ id: string; provider_id: string; name: string; amount_cents: number; message: string; status: string }>(
      `SELECT q.id, q.provider_id, u.name, q.amount_cents, q.message, q.status
       FROM quotes q JOIN users u ON u.id = q.provider_id
       WHERE q.booking_id = ? ORDER BY q.created_at`,
      [booking.id],
    ).map((row) => ({
      id: row.id,
      providerId: row.provider_id,
      providerName: row.name,
      amountCents: row.amount_cents,
      message: row.message,
      status: row.status,
    })),
    canAccept: access === "candidate",
    access,
    createdAt: booking.created_at,
  };
}

export function snapshotKids(parentId: string, childIds: string[]) {
  if (!childIds.length) return [];
  const unique = [...new Set(childIds)];
  const rows = all<ChildRow>(
    `SELECT * FROM children WHERE parent_id = ? AND id IN (${unique.map(() => "?").join(",")})`,
    [parentId, ...unique],
  );
  if (rows.length !== unique.length) throw new HttpError(400, "One of those kids isn't on your profile.");
  return rows.map(childDto);
}

export type JobDraft = {
  date: string;
  startTime: string;
  endTime: string;
  homeBy: string;
  requirements: string;
  instructions: string;
  hourlyRateCents: number;
  hours: number;
  total: number;
  kidsCount: number;
  kidsJson: string;
  detailsJson: string;
  address: string;
  parentPhone: string;
  parentName: string;
};

export function parseJob(user: UserRow, body: Record<string, unknown>, category: string = brand.firstCategory): JobDraft {
  if (user.role !== "parent") throw new HttpError(403, "Only clients can book.");
  if (!user.phone?.trim()) throw new HttpError(400, "Add a phone number on your profile before booking.");
  if (!user.address?.trim()) throw new HttpError(400, "Add your address before booking.");
  const date = requiredText(body.date, "Date", 10);
  const startTime = requiredText(body.startTime, "Start time", 5);
  const endTime = requiredText(body.endTime, "End time", 5);
  assertDate(date);
  assertTime(startTime);
  assertTime(endTime);
  const homeBy = optionalText(body.homeBy, 5) || endTime;
  assertTime(homeBy);
  const hourlyRateCents = Number(body.hourlyRateCents);
  if (!Number.isInteger(hourlyRateCents) || hourlyRateCents < 100) {
    throw new HttpError(400, "Enter a rate of at least $1.");
  }
  const fields = jobFields(category);
  const { errors, clean } = validateFields(fields, readDetails(body.details));
  if (errors.length) throw new HttpError(400, errors[0]);
  const babysitting = category === brand.firstCategory;
  const childIds = Array.isArray(body.childIds) ? body.childIds.map(String) : [];
  const kids = babysitting ? snapshotKids(user.id, childIds) : [];
  let kidsCount = kids.length;
  if (babysitting && !kidsCount) {
    const count = Number(body.kidsCount);
    if (!Number.isInteger(count) || count < 1 || count > 10) {
      throw new HttpError(400, "Choose the kids who will be home, or enter how many.");
    }
    kidsCount = count;
  }
  const hours = hoursBetween(startTime, endTime);
  return {
    date,
    startTime,
    endTime,
    homeBy,
    requirements: optionalText(body.requirements, 1000),
    instructions: optionalText(body.instructions, 2000),
    hourlyRateCents,
    hours,
    total: totalCents(hourlyRateCents, hours),
    kidsCount,
    kidsJson: JSON.stringify(kids),
    detailsJson: JSON.stringify(clean),
    address: [user.address, user.city, user.state, user.zip].filter(Boolean).join(", "),
    parentPhone: user.phone,
    parentName: user.name,
  };
}

export function insertBooking(input: {
  id?: string;
  clubId: string | null;
  category?: string;
  parentId: string;
  providerId: string | null;
  kind: "open_post" | "direct_request";
  status?: string;
  draft: JobDraft;
}) {
  const id = input.id ?? uid("book");
  const ts = now();
  run(
    `INSERT INTO bookings (
      id, club_id, category, parent_id, provider_id, kind, status,
      service_date, start_time, end_time, home_by, kids_count, kids_json,
      requirements, instructions, hourly_rate_cents, total_cents, details_json,
      address, parent_phone, parent_name, payment_status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unpaid', ?, ?)`,
    [
      id,
      input.clubId,
      input.category || brand.firstCategory,
      input.parentId,
      input.providerId,
      input.kind,
      input.status ?? "requested",
      input.draft.date,
      input.draft.startTime,
      input.draft.endTime,
      input.draft.homeBy,
      input.draft.kidsCount,
      input.draft.kidsJson,
      input.draft.requirements,
      input.draft.instructions,
      input.draft.hourlyRateCents,
      input.draft.total,
      input.draft.detailsJson,
      input.draft.address,
      input.draft.parentPhone,
      input.draft.parentName,
      ts,
      ts,
    ],
  );
  return id;
}

type ClubListRow = {
  id: string;
  name: string;
  description: string | null;
  category: string;
  category_name: string;
  city: string | null;
  kind: string | null;
  business_name: string | null;
  join_policy: string | null;
  invite_policy: string | null;
  is_admin: number;
  member_count: number;
  sitter_count: number;
};

function clubListDto(row: ClubListRow) {
  const kind = row.kind === "business" || row.kind === "agents" ? row.kind : "friends";
  const hiddenMembers = kind !== "friends" && row.is_admin !== 1;
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? "",
    category: row.category,
    categoryName: row.category_name,
    city: row.city,
    kind,
    businessName: row.business_name,
    joinPolicy: row.join_policy === "approval" ? "approval" : "auto",
    invitePolicy: row.invite_policy === "owners" ? "owners" : "members",
    isAdmin: row.is_admin === 1,
    memberCount: hiddenMembers ? null : row.member_count,
    sitterCount: row.sitter_count,
  };
}

export function clubsFor(user: UserRow) {
  if (user.role === "parent") {
    return all<ClubListRow>(
      `SELECT c.id, c.name, c.description, c.category, c.city, c.kind, c.business_name, c.join_policy, c.invite_policy,
              sc.name AS category_name, cm.is_admin AS is_admin,
              (SELECT COUNT(*) FROM club_members m WHERE m.club_id = c.id) AS member_count,
              (SELECT COUNT(*) FROM club_providers p
                WHERE p.club_id = CASE WHEN c.kind = 'agents' THEN c.parent_club_id ELSE c.id END) AS sitter_count
       FROM clubs c
       JOIN service_categories sc ON sc.slug = c.category
       JOIN club_members cm ON cm.club_id = c.id AND cm.user_id = ?
       ORDER BY c.name`,
      [user.id],
    ).map(clubListDto);
  }
  if (user.role === "sitter") {
    return all<ClubListRow>(
      `SELECT c.id, c.name, c.description, c.category, c.city, c.kind, c.business_name, c.join_policy, c.invite_policy,
              sc.name AS category_name, 0 AS is_admin,
              (SELECT COUNT(*) FROM club_members m WHERE m.club_id = c.id) AS member_count,
              (SELECT COUNT(*) FROM club_providers p
                WHERE p.club_id = CASE WHEN c.kind = 'agents' THEN c.parent_club_id ELSE c.id END) AS sitter_count
       FROM clubs c
       JOIN service_categories sc ON sc.slug = c.category
       JOIN club_providers cp ON cp.club_id = c.id AND cp.provider_id = ?
       ORDER BY c.name`,
      [user.id],
    ).map(clubListDto);
  }
  return [];
}

export function sampleInvite(clubName: string, inviter: string, url: string, invitedName?: string | null) {
  const hello = invitedName ? `${invitedName},` : "Hi,";
  return `${hello}\n\n${inviter} invited you to join ${clubName} on ${brand.name}. ${brand.tagline}\n\n${url}`;
}

export function businessInviteMessage(clubName: string, url: string) {
  return `Need help with the repairs from your inspection report? Here are the pros we trust.\n\nJoin ${clubName} on ${brand.name}:\n${url}`;
}
