import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { areaLine, storedArea } from "../shared/area.ts";
import { rateScore, type ProScore } from "../shared/score.ts";
import { topProEligible } from "../shared/top-pro.ts";
import { AGE_RULE, ageInYears } from "../shared/age.ts";
import { brand } from "../shared/brand.ts";
import { categoryBySlug, cleanSubServices, jobFields, readDetails, readSubServices, validateFields } from "../shared/catalog.ts";
import { anchorCents, normalizePricingMode, priceHeadline, type PricingMode } from "../shared/price.ts";
import { hoursBetween, timeGreeting, totalCents } from "../shared/time.ts";
import { isCareCategory, isCareOnly } from "../shared/care.ts";
import { coiIsCurrent, insuredThroughLabel } from "../shared/credentials.ts";
import { safeWebsite } from "../shared/website.ts";
import { parseVouchTags, rollupVouchTags } from "../shared/vouch.ts";
import { formatPublicMemberName, joinPersonName, splitPersonName } from "../shared/member-name.ts";
import { cleanSmsPhone } from "../shared/qr.ts";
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
  first_name: string | null;
  last_name: string | null;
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
  pricing_mode: string | null;
  price_min_cents: number | null;
  price_max_cents: number | null;
  estimate_note: string | null;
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
  company_name: string | null;
  website: string | null;
  license_text: string | null;
  brokerage: string | null;
  service_area_json: string | null;
  date_of_birth: string | null;
  age_verified_at: string | null;
  account_status: string | null;
  guardian_name: string | null;
  guardian_email: string | null;
  guardian_consent_status: string | null;
  guardian_consented_at: string | null;
  consent_token: string | null;
  discoverable_outside_circles: number;
  short_name_only: number;
  facebook_url: string | null;
  instagram_url: string | null;
  license_number: string | null;
  license_state: string | null;
  insured: number;
  insurance_carrier: string | null;
  price_range_label: string | null;
  free_estimates: number;
  typical_reply_label: string | null;
  show_top_pro_badge?: number | null;
  license_type: string | null;
  license_verified: number;
  license_verified_at: string | null;
  license_status: string | null;
  license_doc_name: string | null;
  license_doc_mime: string | null;
  coi_coverage_type: string | null;
  coi_expires_on: string | null;
  coi_doc_name: string | null;
  coi_doc_mime: string | null;
  coi_reminder_sent_at: string | null;
  inspectbid_opt_in: number;
  coi_status: string | null;
  deleted_at: string | null;
  created_at: string;
};

export type ChildRow = {
  id: string;
  parent_id: string;
  name: string;
  age: number | null;
  gender: string | null;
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
  pricing_mode: string | null;
  address: string | null;
  neighborhood: string | null;
  city: string | null;
  zip: string | null;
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
  parent_short_name_only?: number | null;
  completion_summary: string | null;
  completion_photo: string | null;
  shared_to_circle: number | null;
  en_route_eta_minutes: number | null;
  en_route_eta_time: string | null;
  en_route_at: string | null;
};

const BOOKING_SELECT = `
  SELECT b.*,
    c.name AS club_name,
    sc.name AS category_name,
    sp.name AS provider_name,
    sp.phone AS provider_phone,
    sp.photo_url AS provider_photo,
    sp.stripe_account_id AS provider_stripe,
    pa.photo_url AS parent_photo,
    pa.short_name_only AS parent_short_name_only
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

type NamedPerson = {
  id?: string | null;
  name?: string | null;
  role?: string | null;
  short_name_only?: number | boolean | null;
};

const HIDDEN_MEMBER_LABELS = new Set(["A circle member", "A customer", "A client", "Someone", "A member"]);

/** Name other people see for a member. Pros and the member themself keep the stored full name. */
export function shownMemberName(viewerId: string | null | undefined, person: NamedPerson | null | undefined): string {
  const name = String(person?.name ?? "");
  if (!person || !name || HIDDEN_MEMBER_LABELS.has(name)) return name;
  if (person.id && viewerId && person.id === viewerId) return name;
  if (person.role && person.role !== "parent") return name;
  if (!person.role && person.id) {
    const row = userById(person.id);
    if (!row || row.role !== "parent") return name;
    return formatPublicMemberName(name, row.short_name_only, storedPersonName(row));
  }
  if (person.role !== "parent") return name;
  const stored = person.id ? userById(person.id) : undefined;
  return formatPublicMemberName(name, person.short_name_only, stored ? storedPersonName(stored) : undefined);
}

/** Circle-facing name for the acting member, used in notifications other members read. */
export function circleFacingName(person: NamedPerson | null | undefined): string {
  return shownMemberName(null, person);
}

export function shownMemberNameById(viewerId: string | null | undefined, userId: string | null | undefined, fallback = ""): string {
  if (!userId) return fallback;
  const row = userById(userId);
  if (!row) return fallback;
  return shownMemberName(viewerId, row);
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

/** Minimal shape of an Express request, so lib.ts does not depend on Express types. */
export type OriginRequest = {
  protocol?: string;
  get(name: string): string | undefined;
  headers?: Record<string, unknown>;
};

const originRequests = new AsyncLocalStorage<OriginRequest>();

/**
 * Express middleware: remembers the current request so publicOrigin() can derive the
 * public host from it when no PUBLIC_URL / RENDER_EXTERNAL_URL is configured.
 */
export function trackRequestOrigin(req: OriginRequest, _res: unknown, next: () => void) {
  originRequests.run(req, next);
}

function cleanOrigin(value: string | undefined) {
  const text = (value ?? "").trim().replace(/\/+$/, "");
  if (!text) return "";
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : "https://" + text);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return url.origin;
  } catch {
    return "";
  }
}

function isLocalHost(host: string) {
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host);
}

function originFromRequest(req: OriginRequest) {
  const header = (name: string) => String(req.get(name) ?? "").split(",")[0].trim();
  const host = header("x-forwarded-host") || header("host");
  if (!host || /[\s/]/.test(host)) return "";
  const forwarded = header("x-forwarded-proto").toLowerCase();
  const proto = forwarded === "http" || forwarded === "https"
    ? forwarded
    : req.protocol === "http" || req.protocol === "https"
      ? req.protocol
      : isLocalHost(host) ? "http" : "https";
  return proto + "://" + host;
}

/**
 * Public origin used in invite, share, QR, magic, reset, and consent links.
 * Order: PUBLIC_URL, RENDER_EXTERNAL_URL (set automatically by Render), the incoming
 * request's forwarded host/proto, then https://circleworthy.onrender.com in production
 * or http://localhost:5173 in local dev.
 */
export function publicOrigin(req?: OriginRequest) {
  const configured = cleanOrigin(process.env.PUBLIC_URL);
  if (configured) return configured;
  const render = cleanOrigin(process.env.RENDER_EXTERNAL_URL);
  if (render) return render;
  const current = req ?? originRequests.getStore();
  if (current) {
    const derived = originFromRequest(current);
    if (derived) return derived;
  }
  return process.env.NODE_ENV === "production" ? "https://circleworthy.onrender.com" : "http://localhost:5173";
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

export function requiredPhone(value: unknown) {
  const text = String(value ?? "").trim();
  if (!text || !cleanSmsPhone(text)) throw new HttpError(400, "Enter your phone number.");
  if (text.length > 40) throw new HttpError(400, "That phone number is too long.");
  return text;
}

export function readPersonName(body: { firstName?: unknown; lastName?: unknown; name?: unknown }) {
  let firstName = String(body.firstName ?? "").trim();
  let lastName = String(body.lastName ?? "").trim();
  if ((!firstName || !lastName) && String(body.name ?? "").trim()) {
    const split = splitPersonName(String(body.name));
    if (!firstName) firstName = split.firstName;
    if (!lastName) lastName = split.lastName;
  }
  if (!firstName || !lastName) throw new HttpError(400, "Enter both your first and last name.");
  if (firstName.length > 40 || lastName.length > 40) throw new HttpError(400, "Name is too long.");
  return { firstName, lastName, name: joinPersonName(firstName, lastName) };
}

export function storedPersonName(user: { name: string; first_name?: string | null; last_name?: string | null }) {
  const firstName = String(user.first_name ?? "").trim() || splitPersonName(user.name).firstName;
  const lastName = String(user.last_name ?? "").trim() || splitPersonName(user.name).lastName;
  return { firstName, lastName, name: joinPersonName(firstName, lastName) || user.name };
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

export function ratingExpr(userAlias = "u") {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(userAlias)) throw new Error("Bad SQL alias");
  return `(SELECT AVG(stars) FROM (
    SELECT stars FROM reviews r WHERE r.subject_id = ${userAlias}.id
    UNION ALL
    SELECT stars FROM check_ins c WHERE c.provider_id = ${userAlias}.id
  ))`;
}

export function scoreFor(userId: string): ProScore {
  const reviews = all<{ stars: number; at: string }>(
    "SELECT stars, created_at AS at FROM reviews WHERE subject_id = ?",
    [userId],
  );
  const checks = all<{ stars: number; at: string; hire_again: number }>(
    "SELECT stars, created_at AS at, hire_again FROM check_ins WHERE provider_id = ?",
    [userId],
  );
  return rateScore([
    ...reviews.map((row) => ({ stars: Number(row.stars), at: row.at, hireAgain: null })),
    ...checks.map((row) => ({ stars: Number(row.stars), at: row.at, hireAgain: row.hire_again === 1 })),
  ]);
}

export function topProState(userId: string, score: ProScore, showFlag: number | null | undefined) {
  const circleCount = providerNetwork(userId).circles;
  const eligible = topProEligible({
    circleCount,
    overallRating: score.overallRating,
    overallCount: score.overallCount,
  });
  const showTopProBadge = showFlag == null || Number(showFlag) !== 0;
  return { circleCount, topProEligible: eligible, showTopProBadge, topPro: eligible && showTopProBadge };
}

export function userDto(user: UserRow, level: "card" | "self" | "contact") {
  const score = scoreFor(user.id);
  const badge = topProState(user.id, score, user.show_top_pro_badge);
  const rating = score.overallRating;
  const ratingCount = score.overallCount;
  const area = storedArea(user.service_area_json);
  const names = storedPersonName(user);
  const card = {
    id: user.id,
    name: names.name,
    role: user.role,
    photoUrl: user.photo_url,
    city: user.city,
    state: user.state,
    bio: user.bio,
    age: user.age,
    hourlyRateCents: user.hourly_rate_cents,
    pricingMode: normalizePricingMode(user.pricing_mode),
    priceMinCents: user.price_min_cents,
    priceMaxCents: user.price_max_cents,
    estimateNote: user.estimate_note,
    priceLabel: priceHeadline({
      pricingMode: user.pricing_mode,
      hourlyRateCents: user.hourly_rate_cents,
      priceMinCents: user.price_min_cents,
      priceMaxCents: user.price_max_cents,
    }),
    cpr: user.cpr_certified === 1,
    firstAid: user.first_aid === 1,
    transportation: user.own_transportation === 1,
    pets: user.ok_with_pets === 1,
    maxKids: user.max_kids,
    verificationStatus: user.verification_status,
    rating,
    ratingCount,
    recentRating: score.recentRating,
    recentCount: score.recentCount,
    overallRating: score.overallRating,
    overallCount: score.overallCount,
    wouldHireAgainPct: score.wouldHireAgainPct,
    lastRatedAt: score.lastRatedAt,
    lastRatedStars: score.lastRatedStars,
    trend: score.trend,
    areaLine: areaLine(area),
    areaNote: area?.note ?? null,
    companyName: companyLabel(user),
    website: user.website,
    topPro: badge.topPro,
    teenPro: user.guardian_consent_status === "approved",
    careOnly: user.role === "sitter" ? providerIsCareOnly(user.id) : false,
    createdAt: user.created_at,
    ...publicTrust(user),
  };
  if (level === "card") return applyCarePrivacy(user, card);
  const contact = {
    ...card,
    phone: user.phone,
    address: user.address,
    zip: user.zip,
    household: user.household,
  };
  if (level === "contact") return applyCarePrivacy(user, contact);
  return applyCarePrivacy(user, {
    ...contact,
    email: user.email,
    firstName: names.firstName,
    lastName: names.lastName,
    discoverableOutsideCircles: proIsMinor(user) ? false : user.discoverable_outside_circles !== 0,
    minorPro: proIsMinor(user),
    stripeAccountId: user.stripe_account_id,
    authProvider: user.auth_provider,
    ageConfirmed: user.age_confirmed === 1,
    accountStatus: user.account_status || "active",
    dateOfBirth: user.date_of_birth,
    onboardingSeen: user.onboarding_seen === 1,
    shortNameOnly: user.role === "parent" && user.short_name_only === 1,
    topProEligible: badge.topProEligible,
    showTopProBadge: badge.showTopProBadge,
    cardLast4: user.card_last4,
    businessName: user.business_name,
    license: user.license_text,
    brokerage: user.brokerage,
    serviceArea: area,
    typicalReplyLabel: user.typical_reply_label,
    ...selfCredentialDetails(user),
    coiExpired: user.role === "sitter" && !providerIsCareOnly(user.id) && Boolean(user.coi_expires_on) && !coiIsCurrent(user.coi_expires_on),
    coiExpiring:
      user.role === "sitter" &&
      !providerIsCareOnly(user.id) &&
      Boolean(user.coi_expires_on) &&
      coiIsCurrent(user.coi_expires_on) &&
      insuredThroughLabel(user.coi_expires_on) !== null &&
      (() => {
        const days = user.coi_expires_on
          ? Math.round(
              (Date.UTC(
                Number(user.coi_expires_on.slice(0, 4)),
                Number(user.coi_expires_on.slice(5, 7)) - 1,
                Number(user.coi_expires_on.slice(8, 10)),
              ) -
                Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate())) /
                86400000,
            )
          : null;
        return days != null && days >= 0 && days <= 30;
      })(),
  });
}

function applyCarePrivacy<T extends Record<string, unknown>>(user: UserRow, card: T): T {
  if (user.role === "sitter" && !providerIsCareOnly(user.id)) {
    return {
      ...card,
      cpr: false,
      firstAid: false,
      transportation: false,
      pets: false,
      maxKids: null,
    };
  }
  if (user.role !== "sitter" || !providerIsCareOnly(user.id)) return card;
  const mode = normalizePricingMode(user.pricing_mode) === "estimate" ? "hourly" : normalizePricingMode(user.pricing_mode);
  return {
    ...card,
    careOnly: true,
    companyName: null,
    website: null,
    businessName: null,
    pricingMode: mode,
    estimateNote: null,
    priceLabel: priceHeadline({
      pricingMode: mode,
      hourlyRateCents: user.hourly_rate_cents,
      priceMinCents: user.price_min_cents,
      priceMaxCents: user.price_max_cents,
    }),
    freeEstimates: false,
    licensed: false,
    insured: false,
    priceRangeLabel: null,
    licenseNumber: null,
    licenseState: null,
    insuranceCarrier: null,
    licenseVerified: false,
    licenseType: null,
    insuredThrough: null,
    coiExpired: false,
    coiExpiring: false,
    inspectbidOptIn: false,
    hasLicenseDocument: false,
    hasCoiDocument: false,
    coiExpiresOn: null,
    coiCoverageType: null,
  };
}

const FACEBOOK_HOSTS = new Set(["facebook.com", "www.facebook.com", "m.facebook.com", "fb.com", "www.fb.com"]);
const INSTAGRAM_HOSTS = new Set(["instagram.com", "www.instagram.com"]);

export function normalizeSocialUrl(kind: "facebook" | "instagram", value: unknown) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  if (raw.length > 300 || /[\s<>"']/.test(raw) || raw.startsWith("//") || /^(javascript|data|vbscript):/i.test(raw)) {
    throw new HttpError(400, "That profile link isn't valid.");
  }
  if (kind === "instagram" && /^@?[A-Za-z0-9._]{1,30}$/.test(raw)) {
    const handle = raw.replace(/^@/, "");
    if (handle === "." || handle === "..") throw new HttpError(400, "That Instagram handle isn't valid.");
    return `https://www.instagram.com/${handle}`;
  }
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new HttpError(400, kind === "facebook" ? "Use a facebook.com profile link." : "Use an Instagram profile or @handle.");
  }
  if (url.protocol !== "https:") throw new HttpError(400, "Profile links have to start with https.");
  const host = url.hostname.toLowerCase();
  const allowed = kind === "facebook" ? FACEBOOK_HOSTS : INSTAGRAM_HOSTS;
  if (!allowed.has(host)) {
    throw new HttpError(400, kind === "facebook" ? "Use a facebook.com or fb.com link." : "Use an instagram.com link or @handle.");
  }
  let path = url.pathname;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    throw new HttpError(400, "That profile link isn't valid.");
  }
  path = path.replace(/\/+$/, "");
  if (!path || path === "/" || path.includes("..") || /javascript|data:/i.test(path)) {
    throw new HttpError(400, "That profile link needs a name or page.");
  }
  const canonical = kind === "facebook" ? "www.facebook.com" : "www.instagram.com";
  return `https://${canonical}${path}`;
}

function insuranceCurrent(user: Pick<UserRow, "insured" | "coi_expires_on" | "coi_status">) {
  if (user.insured !== 1) return false;
  if (user.coi_status && user.coi_status !== "approved") return false;
  if (!user.coi_expires_on) return true;
  return coiIsCurrent(user.coi_expires_on);
}

export function publicTrust(user: Pick<UserRow, "id" | "role" | "date_of_birth" | "guardian_consent_status" | "facebook_url" | "instagram_url" | "license_number" | "insured" | "price_range_label" | "free_estimates" | "typical_reply_label" | "license_verified" | "license_type" | "coi_expires_on" | "coi_status">) {
  const minor = proIsMinor(user);
  const careOnly = user.role === "sitter" ? providerIsCareOnly(user.id) : false;
  const insured = !minor && !careOnly && insuranceCurrent(user);
  const through = insured && user.coi_expires_on ? insuredThroughLabel(user.coi_expires_on) : null;
  return {
    facebookUrl: minor ? null : user.facebook_url,
    instagramUrl: minor ? null : user.instagram_url,
    licensed: !minor && !careOnly && Boolean(user.license_number?.trim()),
    insured,
    licenseVerified: !minor && !careOnly && user.license_verified === 1,
    licenseType: !minor && !careOnly ? user.license_type : null,
    insuredThrough: through,
    priceRangeLabel: user.role === "sitter" ? user.price_range_label : null,
    freeEstimates: user.role === "sitter" && user.free_estimates === 1,
    typicalReply: user.role === "sitter" ? replyLabelFor(user) : null,
  };
}

export function licenseDetails(user: Pick<UserRow, "id" | "role" | "date_of_birth" | "guardian_consent_status" | "license_number" | "license_state" | "insurance_carrier" | "license_type" | "license_verified" | "coi_expires_on" | "coi_coverage_type" | "license_doc_name" | "coi_doc_name" | "inspectbid_opt_in" | "insured" | "coi_status">) {
  if (proIsMinor(user) || (user.role === "sitter" && providerIsCareOnly(user.id))) {
    return {
      licenseNumber: null,
      licenseState: null,
      insuranceCarrier: null,
      licenseType: null,
      licenseVerified: false,
      coiExpiresOn: null,
      coiCoverageType: null,
      coiStatus: null as string | null,
      insuredThrough: null,
      hasLicenseDocument: false,
      hasCoiDocument: false,
      inspectbidOptIn: false,
    };
  }
  const insured = insuranceCurrent(user);
  return {
    licenseNumber: user.license_number,
    licenseState: user.license_state,
    insuranceCarrier: user.insurance_carrier,
    licenseType: user.license_type,
    licenseVerified: user.license_verified === 1,
    coiExpiresOn: user.coi_expires_on,
    coiCoverageType: user.coi_coverage_type,
    coiStatus: user.coi_status,
    insuredThrough: insured && user.coi_expires_on ? insuredThroughLabel(user.coi_expires_on) : null,
    hasLicenseDocument: false,
    hasCoiDocument: false,
    inspectbidOptIn: false,
  };
}

export function selfCredentialDetails(user: UserRow) {
  const details = licenseDetails(user);
  if (user.role !== "sitter" || providerIsCareOnly(user.id) || proIsMinor(user)) return details;
  return {
    ...details,
    hasLicenseDocument: Boolean(user.license_doc_name),
    hasCoiDocument: Boolean(user.coi_doc_name),
    inspectbidOptIn: user.inspectbid_opt_in === 1,
  };
}

export function replyLabelFor(user: Pick<UserRow, "id" | "typical_reply_label">) {
  const saved = user.typical_reply_label?.trim();
  if (saved) return saved;
  const rows = all<{ asked: string | null; replied: string | null }>(
    `SELECT
       (SELECT created_at FROM messages m WHERE m.thread_id = t.id AND m.sender_id = t.client_id ORDER BY m.created_at LIMIT 1) AS asked,
       (SELECT created_at FROM messages m WHERE m.thread_id = t.id AND m.sender_id = t.provider_id AND m.created_at >= (
         SELECT created_at FROM messages c WHERE c.thread_id = t.id AND c.sender_id = t.client_id ORDER BY c.created_at LIMIT 1
       ) ORDER BY m.created_at LIMIT 1) AS replied
     FROM threads t
     WHERE t.provider_id = ?
     ORDER BY t.created_at DESC
     LIMIT 12`,
    [user.id],
  );
  const minutes = rows
    .map((row) => (row.asked && row.replied ? (Date.parse(row.replied) - Date.parse(row.asked)) / 60000 : NaN))
    .filter((value) => Number.isFinite(value) && value >= 0)
    .sort((a, b) => a - b);
  if (!minutes.length) return null;
  const mid = minutes[Math.floor(minutes.length / 2)];
  if (mid < 60) return "Usually replies in under an hour";
  if (mid < 120) return "Usually replies in under 2 hrs";
  if (mid < 60 * 24) return "Usually replies the same day";
  return "Usually replies within a few days";
}

export function galleryFor(providerId: string) {
  return all<{ id: string; photo_url: string; caption: string | null; kind: string; created_at: string }>(
    "SELECT id, photo_url, caption, kind, created_at FROM pro_gallery_photos WHERE provider_id = ? ORDER BY created_at DESC",
    [providerId],
  ).map((row) => ({
    id: row.id,
    photoUrl: row.photo_url,
    caption: row.caption,
    kind: row.kind === "before" || row.kind === "after" ? row.kind : "work",
    createdAt: row.created_at,
  }));
}

export function childGender(value: unknown): "boy" | "girl" | null {
  if (value === null || value === undefined || value === "") return null;
  const text = String(value).trim().toLowerCase();
  if (text === "boy" || text === "girl") return text;
  throw new HttpError(400, "Choose boy, girl, or leave it blank.");
}

export function childDto(child: ChildRow) {
  return {
    id: child.id,
    name: child.name,
    age: child.age,
    gender: child.gender === "boy" || child.gender === "girl" ? child.gender : null,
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
  run("INSERT INTO activity (id, user_id, message, href, created_at, read_at) VALUES (?, ?, ?, ?, ?, NULL)", [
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

export function providerCategories(userId: string) {
  return all<{ category: string }>(
    "SELECT category FROM provider_services WHERE user_id = ? AND active = 1",
    [userId],
  ).map((row) => row.category);
}

export function providerIsCareOnly(userId: string) {
  return isCareOnly(providerCategories(userId));
}

export function offersCategory(userId: string, category: string) {
  if (get("SELECT 1 AS ok FROM provider_services WHERE user_id = ? AND category = ? AND active = 1", [userId, category])) {
    return true;
  }
  if (category !== brand.firstCategory) return false;
  return !get("SELECT 1 AS ok FROM provider_services WHERE user_id = ?", [userId]);
}

export function accountIsActive(user: UserRow) {
  return (user.account_status || "active") === "active";
}

export function proIsMinor(user: Pick<UserRow, "role" | "date_of_birth" | "guardian_consent_status">) {
  if (user.role !== "sitter") return false;
  if (user.date_of_birth) {
    const age = ageInYears(user.date_of_birth);
    return age !== null && age < 18;
  }
  return user.guardian_consent_status === "pending" || user.guardian_consent_status === "approved";
}

export function validateSignupAge(role: "parent" | "sitter", email: string, body: Record<string, unknown>, categories: string[]) {
  const dob = String(body.dateOfBirth ?? "").trim();
  const age = ageInYears(dob);
  if (age === null) throw new HttpError(400, "Enter a real date of birth.");
  if (age < 14 || (role === "parent" && age < 18)) throw new HttpError(400, AGE_RULE);
  if (age >= 18) {
    if (body.ageConfirmed !== true) throw new HttpError(400, "Confirm you are at least 18 years old.");
    return { pending: false as const, dob, age, guardianName: null as string | null, guardianEmail: null as string | null };
  }
  if (categories.some((slug) => categoryBySlug(slug)?.ageGate)) {
    throw new HttpError(400, "Babysitting is only offered by pros who are 18 or older.");
  }
  const guardianName = String(body.guardianName ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  if (guardianName.length < 2) throw new HttpError(400, "Enter a parent or guardian's full name.");
  const guardianEmail = normalizeEmail(body.guardianEmail);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guardianEmail)) throw new HttpError(400, "Enter a parent or guardian's email.");
  if (guardianEmail === normalizeEmail(email)) {
    throw new HttpError(400, "Use a parent or guardian email that isn't your own.");
  }
  if (body.guardianConsent !== true) throw new HttpError(400, "A parent or guardian has to know you are signing up.");
  return { pending: true as const, dob, age, guardianName, guardianEmail };
}

export function applySignupAge(userId: string, role: "parent" | "sitter", body: Record<string, unknown>, categories: string[]) {
  const user = userById(userId);
  const checked = validateSignupAge(role, user?.email ?? "", body, categories);
  const ts = now();
  if (!checked.pending) {
    run(
      `UPDATE users SET date_of_birth = ?, age = ?, age_verified_at = ?, age_confirmed = 1, account_status = 'active' WHERE id = ?`,
      [checked.dob, checked.age, ts, userId],
    );
    return { pending: false, consentUrl: null as string | null, age: checked.age, guardianEmail: null as string | null };
  }
  const token = randomBytes(24).toString("hex");
  run(
    `UPDATE users SET date_of_birth = ?, age = ?, account_status = 'pending_parent_consent',
      guardian_name = ?, guardian_email = ?, guardian_consent_status = 'pending', consent_token = ?, age_confirmed = 0,
      discoverable_outside_circles = 0
     WHERE id = ?`,
    [checked.dob, checked.age, checked.guardianName, checked.guardianEmail, token, userId],
  );
  return { pending: true, consentUrl: `${publicOrigin()}/consent/${token}`, age: checked.age, guardianEmail: checked.guardianEmail };
}

export function notifyGuardian(provider: UserRow, message: string, href: string) {
  if (provider.guardian_consent_status !== "approved" || !provider.guardian_email) return;
  void sendMail({
    to: provider.guardian_email,
    subject: `A booking for ${provider.name}`,
    text: `${message}\n\n${publicOrigin()}${href}\n\nYou're receiving this because you approved ${provider.name}'s ${brand.name} account. A payout account, if one is added later, has to belong to an adult.\n`,
  });
}

export function assertCanProvide(user: UserRow, category: string) {
  if (!accountIsActive(user)) {
    throw new HttpError(403, "A parent or guardian still needs to approve this account.");
  }
  const oauthWithoutDob =
    (user.auth_provider === "google" || user.auth_provider === "apple") && !user.date_of_birth;
  if (oauthWithoutDob) {
    throw new HttpError(403, "Confirm your date of birth before taking a job.");
  }
  const def = categoryBySlug(category);
  if (!def?.ageGate) return;
  if (user.date_of_birth) {
    const age = ageInYears(user.date_of_birth);
    if (age === null || age < 18) {
      throw new HttpError(403, "Babysitting providers need to be 18 or older.");
    }
  } else if (user.age != null && user.age < 18) {
    throw new HttpError(403, "Babysitting providers need to be 18 or older.");
  }
  if (user.age_confirmed !== 1) {
    throw new HttpError(403, "Confirm you are 18 or older before taking a babysitting job.");
  }
}

export function trustFor(providerId: string, viewerId: string) {
  const friendsUsed = all<{ id: string; name: string; role: string; short_name_only: number }>(
    `SELECT DISTINCT u.id, u.role, u.short_name_only, CASE WHEN (u.id = ? OR EXISTS (SELECT 1 FROM club_members fm JOIN club_members ft ON ft.club_id = fm.club_id AND ft.user_id = u.id JOIN clubs fc ON fc.id = fm.club_id AND IFNULL(fc.kind, 'friends') = 'friends' WHERE fm.user_id = ? AND (fm.is_admin = 1 OR (IFNULL(fc.hide_members, 0) = 0 AND IFNULL(ft.hide_profile, 0) = 0)))) THEN u.name ELSE 'A circle member' END AS name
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
    [viewerId, viewerId, providerId, viewerId],
  ).map((row) => ({
    id: row.id,
    name: shownMemberName(viewerId, row),
  }));
  const vouches = all<{ id: string; body: string; name: string; club: string; price_sentiment: string | null; tags_json: string | null; voucher_id: string; role: string; short_name_only: number }>(
    `SELECT v.id, v.body, v.price_sentiment, v.tags_json, v.voucher_id, u.role, u.short_name_only, CASE WHEN (v.voucher_id = ? OR EXISTS (SELECT 1 FROM club_members va WHERE va.club_id = v.club_id AND va.user_id = ? AND va.is_admin = 1) OR (IFNULL((SELECT hc.hide_members FROM clubs hc WHERE hc.id = v.club_id), 0) = 0 AND IFNULL((SELECT hm.hide_profile FROM club_members hm WHERE hm.club_id = v.club_id AND hm.user_id = v.voucher_id), 0) = 0)) THEN u.name ELSE 'A circle member' END AS name, c.name AS club
     FROM vouches v
     JOIN users u ON u.id = v.voucher_id
     JOIN clubs c ON c.id = v.club_id
     WHERE v.provider_id = ?
       AND v.club_id IN (SELECT club_id FROM club_members WHERE user_id = ?)
       AND IFNULL(c.kind, 'friends') = 'friends'
     ORDER BY v.created_at DESC`,
    [viewerId, viewerId, providerId, viewerId],
  ).map((row) => ({
    id: row.id,
    body: row.body,
    name: shownMemberName(viewerId, { id: row.voucher_id, name: row.name, role: row.role, short_name_only: row.short_name_only }),
    club: row.club,
    priceSentiment: row.price_sentiment,
    tags: parseVouchTags(row.tags_json),
  }));
  return { friendsUsed, vouches, vouchTags: rollupVouchTags(vouches.map((vouch) => vouch.tags)) };
}

/** Flag a significant charge gap for the same service without returning any amounts. */
export function priceGapFlag(providerId: string, viewerId: string) {
  const rows = all<{ category: string | null; parent_id: string; total_cents: number }>(
    `SELECT b.category, b.parent_id, b.total_cents
     FROM bookings b
     WHERE b.provider_id = ?
       AND b.status IN ('paid', 'reviewed', 'completed')
       AND b.total_cents > 0
       AND b.parent_id IN (
         SELECT cm2.user_id FROM club_members cm
         JOIN club_members cm2 ON cm2.club_id = cm.club_id
         WHERE cm.user_id = ?
       )`,
    [providerId, viewerId],
  );
  const byCategory = new Map<string, Map<string, number[]>>();
  for (const row of rows) {
    const category = row.category || "service";
    const members = byCategory.get(category) ?? new Map<string, number[]>();
    const amounts = members.get(row.parent_id) ?? [];
    amounts.push(row.total_cents);
    members.set(row.parent_id, amounts);
    byCategory.set(category, members);
  }
  for (const members of byCategory.values()) {
    if (members.size < 2) continue;
    const typical = [...members.values()].map((amounts) => amounts.reduce((sum, value) => sum + value, 0) / amounts.length);
    const low = Math.min(...typical);
    const high = Math.max(...typical);
    if (low > 0 && high / low >= 1.6) return true;
  }
  return false;
}

export function touchActive(userId: string) {
  run("UPDATE users SET last_active_at = ? WHERE id = ?", [now(), userId]);
}

export function lastActiveAt(userId: string) {
  return get<{ last_active_at: string | null }>("SELECT last_active_at FROM users WHERE id = ?", [userId])?.last_active_at ?? null;
}

export function servicesOf(userId: string) {
  return all<{
    category: string;
    rate_cents: number | null;
    profile_json: string;
    active: number;
    name: string;
    rate_label: string;
  }>(
    `SELECT ps.category, ps.rate_cents, ps.profile_json, ps.active, sc.name, sc.rate_label
     FROM provider_services ps
     JOIN service_categories sc ON sc.slug = ps.category
     WHERE ps.user_id = ?
     ORDER BY sc.sort_order`,
    [userId],
  ).map((row) => {
    const parsed = JSON.parse(row.profile_json || "{}") as Record<string, unknown>;
    const profile: Record<string, string | number | boolean> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (key === "subServices") continue;
      if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") profile[key] = value;
    }
    return {
      category: row.category,
      name: row.name,
      rateCents: row.rate_cents,
      rateLabel: row.rate_label,
      active: row.active === 1,
      profile,
      subServices: readSubServices(parsed),
    };
  });
}

export function specialtiesOf(userIds: string[]) {
  const map = new Map<string, string[]>();
  if (!userIds.length) return map;
  const marks = userIds.map(() => "?").join(", ");
  for (const row of all<{ user_id: string; profile_json: string }>(
    `SELECT user_id, profile_json FROM provider_services WHERE active = 1 AND user_id IN (${marks})`,
    userIds,
  )) {
    const list = map.get(row.user_id) ?? [];
    for (const item of readSubServices(JSON.parse(row.profile_json || "{}"))) {
      if (!list.some((existing) => existing.toLowerCase() === item.toLowerCase())) list.push(item);
    }
    map.set(row.user_id, list);
  }
  return map;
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
  if (user.role === "sitter") return null;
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
    photo_url: string | null;
    created_at: string;
  }>(
    `SELECT r.id, r.author_id, r.subject_id, r.stars, r.body, r.photo_url, r.created_at,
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
    photoUrl: row.photo_url,
    createdAt: row.created_at,
  }));
}

export function bookingDto(booking: BookingRow, user: UserRow, opts?: { reviews?: boolean }) {
  const access = bookingAccess(user, booking);
  if (!access) return null;
  const privateView = access === "parent" || access === "sitter" || access === "admin";
  const careVisit = isCareCategory(booking.category);
  const babysitting = booking.category === brand.firstCategory;
  const reviews = (opts?.reviews === false ? [] : reviewsFor(booking.id)).map((review) =>
    careVisit ? { ...review, photoUrl: null } : review,
  );
  const mine = reviews.find((review) => review.authorId === user.id) ?? null;
  const seesFee = access === "sitter" || access === "admin";
  const split = seesFee ? splitAmount(booking.total_cents, feePercentFor(booking.category)) : null;
  const kids = babysitting && privateView ? JSON.parse(booking.kids_json || "[]") : null;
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
    kidsCount: babysitting ? booking.kids_count : 0,
    kids,
    requirements: booking.requirements ?? "",
    instructions: privateView ? booking.instructions ?? "" : null,
    hourlyRateCents: booking.hourly_rate_cents,
    totalCents: booking.total_cents,
    pricingMode: booking.pricing_mode || "hourly",
    parent: {
      id: booking.parent_id,
      name:
        access === "member" && booking.parent_id !== user.id
          ? shownMemberName(user.id, {
              id: booking.parent_id,
              name: booking.parent_name,
              role: "parent",
              short_name_only: booking.parent_short_name_only,
            })
          : booking.parent_name,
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
    neighborhood: booking.neighborhood || null,
    city: booking.city || null,
    zip: booking.zip || null,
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
    completionSummary: booking.completion_summary || null,
    completionPhoto: careVisit ? null : booking.completion_photo || null,
    sharedToCircle: booking.shared_to_circle === 1,
    quotes: all<{ id: string; provider_id: string; name: string; amount_cents: number; message: string; status: string }>(
      `SELECT q.id, q.provider_id, u.name, q.amount_cents, q.message, q.status
       FROM quotes q JOIN users u ON u.id = q.provider_id
       WHERE q.booking_id = ? ORDER BY q.created_at`,
      [booking.id],
    )
      .filter((row) => user.role !== "sitter" || row.provider_id === user.id)
      .map((row) => ({
      id: row.id,
      providerId: row.provider_id,
      providerName: row.name,
      amountCents: row.amount_cents,
      message: row.message,
      status: row.status,
    })),
    canAccept: access === "candidate",
    canRespond:
      user.role === "sitter" &&
      booking.kind === "direct_request" &&
      booking.status === "requested" &&
      booking.provider_id === user.id,
    enRouteEtaMinutes: booking.en_route_eta_minutes ?? null,
    enRouteEtaTime: booking.en_route_eta_time ?? null,
    enRouteAt: booking.en_route_at ?? null,
    stillVouch:
      access === "parent" && booking.provider_id && ["completed", "paid", "reviewed"].includes(booking.status)
        ? stillVouchState(user.id, booking.provider_id)
        : null,
    wrap:
      access === "parent"
        ? get<{ completed: number }>("SELECT completed FROM job_wraps WHERE booking_id = ?", [booking.id]) ?? null
        : null,
    access,
    createdAt: booking.created_at,
  };
}

const FINISHED_JOB = "('completed', 'paid', 'reviewed')";

export type StillVouch = {
  eligible: boolean;
  decision: "yes" | "later" | null;
  verifiedAt: string | null;
  recentVouches: number;
};

export function recentVouchCount(providerId: string) {
  const since = new Date(Date.now() - 14 * 86400000).toISOString();
  return Number(
    get<{ n: number }>(
      `SELECT COUNT(*) AS n FROM vouches
       WHERE provider_id = ? AND COALESCE(verified_at, created_at) >= ?`,
      [providerId, since],
    )?.n ?? 0,
  );
}

export function stillVouchState(homeownerId: string, providerId: string): StillVouch {
  const row = get<{ decision: string; verified_at: string | null }>(
    "SELECT decision, verified_at FROM still_vouches WHERE homeowner_id = ? AND provider_id = ?",
    [homeownerId, providerId],
  );
  const booked = get<{ ok: number }>(
    `SELECT 1 AS ok FROM bookings WHERE parent_id = ? AND provider_id = ? AND status IN ${FINISHED_JOB} LIMIT 1`,
    [homeownerId, providerId],
  );
  const vouched = get<{ ok: number }>(
    "SELECT 1 AS ok FROM vouches WHERE voucher_id = ? AND provider_id = ? LIMIT 1",
    [homeownerId, providerId],
  );
  const decision = row?.decision === "yes" || row?.decision === "later" ? row.decision : null;
  return {
    eligible: Boolean(booked || vouched),
    decision,
    verifiedAt: row?.verified_at ?? null,
    recentVouches: recentVouchCount(providerId),
  };
}

export function saveStillVouch(homeowner: UserRow, providerId: string, decision: "yes" | "later", bookingId?: string | null) {
  if (homeowner.role !== "parent") throw new HttpError(403, "Only a homeowner can answer this.");
  const provider = userById(providerId);
  if (!provider || provider.role !== "sitter") throw new HttpError(404, "That pro doesn't exist.");
  if (bookingId) {
    const booking = get<{ parent_id: string; provider_id: string | null }>(
      "SELECT parent_id, provider_id FROM bookings WHERE id = ?",
      [bookingId],
    );
    if (!booking || booking.parent_id !== homeowner.id || booking.provider_id !== providerId) {
      throw new HttpError(400, "That job isn't between you and this pro.");
    }
  }
  const state = stillVouchState(homeowner.id, providerId);
  if (!state.eligible) throw new HttpError(403, "Still vouch is for pros you have booked or vouched for.");
  const ts = now();
  const existing = get<{ id: string }>(
    "SELECT id FROM still_vouches WHERE homeowner_id = ? AND provider_id = ?",
    [homeowner.id, providerId],
  );
  if (existing) {
    run(
      `UPDATE still_vouches
       SET decision = ?, booking_id = COALESCE(?, booking_id), verified_at = ?, updated_at = ?
       WHERE id = ?`,
      [decision, bookingId ?? null, decision === "yes" ? ts : null, ts, existing.id],
    );
  } else {
    run(
      `INSERT INTO still_vouches (id, homeowner_id, provider_id, booking_id, decision, verified_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [uid("still"), homeowner.id, providerId, bookingId ?? null, decision, decision === "yes" ? ts : null, ts, ts],
    );
  }
  if (decision === "yes") refreshVerifiedVouch(homeowner.id, providerId, ts);
  return stillVouchState(homeowner.id, providerId);
}

function refreshVerifiedVouch(homeownerId: string, providerId: string, ts: string) {
  const touched = run("UPDATE vouches SET verified_at = ? WHERE voucher_id = ? AND provider_id = ?", [ts, homeownerId, providerId]);
  if (Number(touched.changes) > 0) return;
  const club =
    get<{ id: string }>(
      `SELECT c.id AS id FROM clubs c
       WHERE c.id IN (SELECT club_id FROM club_members WHERE user_id = ?)
         AND c.id IN (SELECT club_id FROM club_providers WHERE provider_id = ?)
       ORDER BY c.name LIMIT 1`,
      [homeownerId, providerId],
    ) ??
    get<{ id: string }>(
      `SELECT club_id AS id FROM bookings
       WHERE parent_id = ? AND provider_id = ? AND club_id IS NOT NULL
       ORDER BY updated_at DESC LIMIT 1`,
      [homeownerId, providerId],
    );
  if (!club?.id) return;
  run(
    `INSERT INTO vouches (id, club_id, voucher_id, provider_id, body, created_at, verified_at)
     VALUES (?, ?, ?, ?, 'Still vouch for them.', ?, ?)
     ON CONFLICT(voucher_id, provider_id, club_id) DO UPDATE SET verified_at = excluded.verified_at`,
    [uid("vouch"), club.id, homeownerId, providerId, ts, ts],
  );
}

export type MorningSummary = {
  greeting: string;
  overnightVouches: number;
  overnight: { id: string; name: string; body: string; at: string }[];
  pendingRequests: number;
  todayJobs: number;
};

export function morningSummary(providerId: string): MorningSummary {
  const since = new Date(Date.now() - 18 * 60 * 60 * 1000).toISOString();
  const overnight = all<{ id: string; name: string; body: string; at: string; voucher_id: string; role: string; short_name_only: number }>(
    `SELECT v.id, v.voucher_id, u.name, u.role, u.short_name_only, v.body, COALESCE(v.verified_at, v.created_at) AS at
     FROM vouches v JOIN users u ON u.id = v.voucher_id
     WHERE v.provider_id = ? AND COALESCE(v.verified_at, v.created_at) >= ?
     ORDER BY at DESC`,
    [providerId, since],
  ).map((row) => ({
    id: row.id,
    name: shownMemberName(providerId, { id: row.voucher_id, name: row.name, role: row.role, short_name_only: row.short_name_only }),
    body: row.body,
    at: row.at,
  }));
  const pendingRequests = Number(
    get<{ n: number }>(
      `SELECT COUNT(*) AS n FROM bookings b
       WHERE b.status = 'requested' AND (
         b.provider_id = ?
         OR (b.provider_id IS NULL AND b.kind = 'open_post' AND b.club_id IN (
           SELECT club_id FROM club_providers WHERE provider_id = ?
         ))
       )`,
      [providerId, providerId],
    )?.n ?? 0,
  );
  const todayJobs = Number(
    get<{ n: number }>(
      `SELECT COUNT(*) AS n FROM bookings
       WHERE provider_id = ? AND service_date = ? AND status IN ('confirmed', 'in_progress')`,
      [providerId, localIsoDate()],
    )?.n ?? 0,
  );
  return {
    greeting: timeGreeting(),
    overnightVouches: overnight.length,
    overnight,
    pendingRequests,
    todayJobs,
  };
}

function localIsoDate() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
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
  pricingMode: PricingMode;
  kidsCount: number;
  kidsJson: string;
  detailsJson: string;
  address: string;
  neighborhood: string;
  city: string;
  zip: string;
  parentPhone: string;
  parentName: string;
};

export function companyLabel(user: { company_name?: string | null; business_name?: string | null }) {
  const name = String(user.company_name || user.business_name || "").trim();
  return name || null;
}

export function websiteValue(value: unknown) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const url = safeWebsite(raw);
  if (!url) throw new HttpError(400, "Enter a website like example.com.");
  return url;
}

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
  const specialties = cleanSubServices(body.specialties);
  if (specialties.length) clean.specialties = specialties.join(", ");
  const babysitting = category === brand.firstCategory && isCareCategory(category);
  const childIds = babysitting && Array.isArray(body.childIds) ? body.childIds.map(String) : [];
  const kids = babysitting ? snapshotKids(user.id, childIds) : [];
  let kidsCount = kids.length;
  if (babysitting && !kidsCount) {
    const count = Number(body.kidsCount);
    if (!Number.isInteger(count) || count < 1 || count > 10) {
      throw new HttpError(400, "Choose the kids who will be home, or enter how many.");
    }
    kidsCount = count;
  }
  if (!isCareCategory(category) || !babysitting) {
    kidsCount = 0;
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
    pricingMode: "hourly",
    kidsCount,
    kidsJson: kidsCount && babysitting ? JSON.stringify(kids) : "[]",
    detailsJson: JSON.stringify(clean),
    address: [user.address, user.city, user.state, user.zip].filter(Boolean).join(", "),
    neighborhood: optionalText(body.neighborhood, 80),
    city: optionalText(body.city, 60) || user.city || "",
    zip: optionalText(body.zip, 12) || user.zip || "",
    parentPhone: user.phone,
    parentName: user.name,
  };
}

export function priceBooking(sitter: UserRow, draft: JobDraft): JobDraft {
  const mode = normalizePricingMode(sitter.pricing_mode);
  if (mode === "estimate") {
    return { ...draft, hourlyRateCents: 0, total: 0, pricingMode: "estimate" };
  }
  if (mode === "per_job") {
    const amount = anchorCents({
      pricingMode: mode,
      hourlyRateCents: sitter.hourly_rate_cents,
      priceMinCents: sitter.price_min_cents,
      priceMaxCents: sitter.price_max_cents,
    });
    if (!amount || amount < 100) throw new HttpError(400, "This pro hasn't set a job price yet.");
    return { ...draft, hourlyRateCents: amount, total: amount, pricingMode: "per_job" };
  }
  const agreed = draft.hourlyRateCents >= 100 ? draft.hourlyRateCents : sitter.hourly_rate_cents ?? 0;
  if (!Number.isInteger(agreed) || agreed < 100) throw new HttpError(400, "Enter a rate of at least $1.");
  return { ...draft, hourlyRateCents: agreed, total: totalCents(agreed, draft.hours), pricingMode: "hourly" };
}

/** Direct bookings follow the pro's pricing. Estimate visits do not invent an hourly total. */
export function draftForProvider(parent: UserRow, sitter: UserRow, body: Record<string, unknown>, category: string): JobDraft {
  if (normalizePricingMode(sitter.pricing_mode) === "estimate") body.hourlyRateCents = 100;
  return priceBooking(sitter, parseJob(parent, body, category));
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
  const category = input.category || brand.firstCategory;
  const keepKids = category === brand.firstCategory && isCareCategory(category);
  run(
    `INSERT INTO bookings (
      id, club_id, category, parent_id, provider_id, kind, status,
      service_date, start_time, end_time, home_by, kids_count, kids_json,
      requirements, instructions, hourly_rate_cents, total_cents, details_json,
      address, neighborhood, city, zip, parent_phone, parent_name, payment_status, pricing_mode, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unpaid', ?, ?, ?)`,
    [
      id,
      input.clubId,
      category,
      input.parentId,
      input.providerId,
      input.kind,
      input.status ?? "requested",
      input.draft.date,
      input.draft.startTime,
      input.draft.endTime,
      input.draft.homeBy,
      keepKids ? input.draft.kidsCount : 0,
      keepKids ? input.draft.kidsJson : "[]",
      input.draft.requirements,
      input.draft.instructions,
      input.draft.hourlyRateCents,
      input.draft.total,
      input.draft.detailsJson,
      input.draft.address,
      input.draft.neighborhood || null,
      input.draft.city || null,
      input.draft.zip || null,
      input.draft.parentPhone,
      input.draft.parentName,
      input.draft.pricingMode,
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
  area: string | null;
  kind: string | null;
  business_name: string | null;
  color: string | null;
  join_policy: string | null;
  invite_policy: string | null;
  hide_members?: number | null;
  is_admin: number;
  member_count: number;
  sitter_count: number;
};

function clubListDto(row: ClubListRow) {
  const kind = row.kind === "business" || row.kind === "agents" ? row.kind : "friends";
  const hiddenMembers = (kind !== "friends" || row.hide_members === 1) && row.is_admin !== 1;
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? "",
    category: row.category,
    categoryName: row.category_name,
    city: row.city,
    area: row.area || row.city,
    kind,
    businessName: row.business_name,
    color: row.color || null,
    joinPolicy: row.join_policy === "approval" ? "approval" : "auto",
    invitePolicy: row.invite_policy === "owners" ? "owners" : "members",
    isAdmin: row.is_admin === 1,
    memberCount: hiddenMembers ? null : row.member_count,
    sitterCount: row.sitter_count,
  };
}

export type CircleProPreview = {
  id: string;
  name: string;
  companyName: string | null;
  service: string;
  topPro?: boolean;
  vouchCount?: number;
};

/** Which of these pros currently show the CircleWorthy Top Pro badge. */
export function topProMap(ids: string[]) {
  const unique = [...new Set(ids)];
  const result = new Map<string, boolean>();
  if (!unique.length) return result;
  const marks = unique.map(() => "?").join(", ");
  const circles = new Map<string, number>();
  for (const row of all<{ id: string; n: number }>(
    `SELECT provider_id AS id, COUNT(*) AS n FROM club_providers WHERE provider_id IN (${marks}) GROUP BY provider_id`,
    unique,
  )) {
    circles.set(row.id, Number(row.n));
  }
  const events = new Map<string, { stars: number; at: string }[]>();
  for (const row of all<{ id: string; stars: number; at: string }>(
    `SELECT subject_id AS id, stars, created_at AS at FROM reviews WHERE subject_id IN (${marks})
     UNION ALL
     SELECT provider_id AS id, stars, created_at AS at FROM check_ins WHERE provider_id IN (${marks})`,
    [...unique, ...unique],
  )) {
    const list = events.get(row.id) ?? [];
    list.push({ stars: Number(row.stars), at: row.at });
    events.set(row.id, list);
  }
  const shown = new Map<string, number>();
  for (const row of all<{ id: string; show_top_pro_badge: number | null }>(
    `SELECT id, show_top_pro_badge FROM users WHERE id IN (${marks})`,
    unique,
  )) {
    shown.set(row.id, row.show_top_pro_badge == null ? 1 : Number(row.show_top_pro_badge));
  }
  for (const id of unique) {
    const score = rateScore((events.get(id) ?? []).map((row) => ({ stars: row.stars, at: row.at, hireAgain: null })));
    const eligible = topProEligible({
      circleCount: circles.get(id) ?? 0,
      overallRating: score.overallRating,
      overallCount: score.overallCount,
    });
    result.set(id, eligible && (shown.get(id) ?? 1) !== 0);
  }
  return result;
}

export function markCircleViewed(userId: string, clubId: string) {
  run(
    `INSERT INTO circle_reads (user_id, club_id, last_viewed_at) VALUES (?, ?, ?)
     ON CONFLICT(user_id, club_id) DO UPDATE SET last_viewed_at = excluded.last_viewed_at`,
    [userId, clubId, now()],
  );
}

/** Posts, questions, and replies from other members since this person last opened the circle. */
export function unreadCounts(userId: string, clubIds: string[]) {
  const counts = new Map<string, number>();
  if (!clubIds.length) return counts;
  const marks = clubIds.map(() => "?").join(", ");
  const rows = all<{ club_id: string; n: number }>(
    `SELECT club_id, SUM(n) AS n FROM (
       SELECT p.club_id AS club_id, COUNT(*) AS n
       FROM posts p
       WHERE p.club_id IN (${marks})
         AND p.author_id != ?
         AND EXISTS (
           SELECT 1 FROM club_members cm
           WHERE cm.club_id = p.club_id AND cm.user_id = p.author_id
         )
         AND p.created_at > COALESCE(
           (SELECT r.last_viewed_at FROM circle_reads r WHERE r.user_id = ? AND r.club_id = p.club_id),
           '1970-01-01T00:00:00.000Z'
         )
       GROUP BY p.club_id
       UNION ALL
       SELECT p.club_id AS club_id, COUNT(*) AS n
       FROM post_recommendations rec
       JOIN posts p ON p.id = rec.post_id
       WHERE p.club_id IN (${marks})
         AND rec.author_id != ?
         AND EXISTS (
           SELECT 1 FROM club_members cm
           WHERE cm.club_id = p.club_id AND cm.user_id = rec.author_id
         )
         AND rec.created_at > COALESCE(
           (SELECT r.last_viewed_at FROM circle_reads r WHERE r.user_id = ? AND r.club_id = p.club_id),
           '1970-01-01T00:00:00.000Z'
         )
       GROUP BY p.club_id
     ) activity
     GROUP BY club_id`,
    [...clubIds, userId, userId, ...clubIds, userId, userId],
  );
  for (const row of rows) counts.set(row.club_id, Number(row.n));
  return counts;
}

const SERVICE_NAME = `(SELECT sc.name FROM provider_services ps
  JOIN service_categories sc ON sc.slug = ps.category
  WHERE ps.user_id = u.id AND ps.active = 1
  ORDER BY sc.sort_order, sc.name LIMIT 1)`;

export type CircleOverlapMember = { id: string; name: string };

export type CircleOverlap = {
  clubs: [string, string];
  pros: CircleProPreview[];
  members?: CircleOverlapMember[];
};

/** Pros and members who sit in more than one of these circles. */
export function overlapsFor(clubs: { id: string }[], viewer: UserRow): CircleOverlap[] {
  if (clubs.length < 2) return [];
  const ids = clubs.map((club) => club.id);
  const marks = ids.map(() => "?").join(", ");
  const rows = all<{
    club_id: string;
    provider_id: string;
    name: string;
    company_name: string | null;
    business_name: string | null;
    service: string | null;
  }>(
    `SELECT cp.club_id, u.id AS provider_id, u.name, u.company_name, u.business_name,
            ${SERVICE_NAME} AS service
     FROM club_providers cp
     JOIN users u ON u.id = cp.provider_id
     WHERE cp.club_id IN (${marks})
     ORDER BY u.name`,
    ids,
  );
  const byPro = new Map<string, { name: string; companyName: string | null; service: string; clubs: string[] }>();
  for (const row of rows) {
    const entry = byPro.get(row.provider_id) ?? {
      name: row.name,
      companyName: companyLabel(row),
      service: row.service ?? "",
      clubs: [],
    };
    if (!entry.clubs.includes(row.club_id)) entry.clubs.push(row.club_id);
    byPro.set(row.provider_id, entry);
  }
  const badges = topProMap([...byPro.keys()]);
  const pairs = new Map<string, CircleOverlap>();
  for (const [id, entry] of byPro) {
    if (entry.clubs.length < 2) continue;
    for (let i = 0; i < entry.clubs.length; i += 1) {
      for (let j = i + 1; j < entry.clubs.length; j += 1) {
        const [a, b] = [entry.clubs[i], entry.clubs[j]].sort();
        const key = `${a}|${b}`;
        const pair = pairs.get(key) ?? { clubs: [a, b], pros: [] };
        pair.pros.push({
          id,
          name: entry.name,
          companyName: entry.companyName,
          service: entry.service,
          topPro: badges.get(id) === true,
        });
        pairs.set(key, pair);
      }
    }
  }
  const memberRows = all<{ club_id: string; user_id: string; name: string; short_name_only: number; hide_members: number; hide_profile: number }>(
    `SELECT cm.club_id, u.id AS user_id, u.name, u.short_name_only, IFNULL(c.hide_members, 0) AS hide_members, IFNULL(cm.hide_profile, 0) AS hide_profile
     FROM club_members cm
     JOIN users u ON u.id = cm.user_id
     JOIN clubs c ON c.id = cm.club_id
     WHERE cm.club_id IN (${marks}) AND u.role = 'parent' AND u.deleted_at IS NULL
     ORDER BY u.name`,
    ids,
  );
  const byMember = new Map<string, { name: string; clubs: string[]; hidden: boolean }>();
  for (const row of memberRows) {
    const entry = byMember.get(row.user_id) ?? {
      name: shownMemberName(viewer.id, { id: row.user_id, name: row.name, role: "parent", short_name_only: row.short_name_only }),
      clubs: [],
      hidden: false,
    };
    if (!entry.clubs.includes(row.club_id)) entry.clubs.push(row.club_id);
    if (row.hide_members === 1 || row.hide_profile === 1) entry.hidden = true;
    byMember.set(row.user_id, entry);
  }
  for (const [id, entry] of byMember) {
    if (entry.clubs.length < 2 || entry.hidden) continue;
    for (let i = 0; i < entry.clubs.length; i += 1) {
      for (let j = i + 1; j < entry.clubs.length; j += 1) {
        const [a, b] = [entry.clubs[i], entry.clubs[j]].sort();
        const key = `${a}|${b}`;
        const pair = pairs.get(key) ?? { clubs: [a, b], pros: [], members: [] };
        pair.members = pair.members ?? [];
        if (!pair.members.some((member) => member.id === id)) pair.members.push({ id, name: entry.name });
        pairs.set(key, pair);
      }
    }
  }
  return [...pairs.values()]
    .filter((pair) => pair.pros.length > 0 || (pair.members ?? []).length > 0)
    .sort((a, b) => b.pros.length + (b.members?.length ?? 0) - (a.pros.length + (a.members?.length ?? 0)) || a.clubs[0].localeCompare(b.clubs[0]));
}

export function prosForCircles(clubIds: string[]) {
  const result = new Map<string, CircleProPreview[]>();
  if (!clubIds.length) return result;
  const marks = clubIds.map(() => "?").join(", ");
  const rows = all<{
    circle_id: string;
    provider_id: string;
    name: string;
    company_name: string | null;
    business_name: string | null;
    service: string | null;
  }>(
    `SELECT c.id AS circle_id, u.id AS provider_id, u.name, u.company_name, u.business_name,
            ${SERVICE_NAME} AS service
     FROM clubs c
     JOIN club_providers cp ON cp.club_id = CASE WHEN c.kind = 'agents' AND c.parent_club_id IS NOT NULL THEN c.parent_club_id ELSE c.id END
     JOIN users u ON u.id = cp.provider_id
     WHERE c.id IN (${marks})
       AND u.deleted_at IS NULL
       AND IFNULL(u.account_status, 'active') = 'active'
     ORDER BY u.name`,
    clubIds,
  );
  for (const row of rows) {
    const list = result.get(row.circle_id) ?? [];
    if (list.some((item) => item.id === row.provider_id)) continue;
    list.push({
      id: row.provider_id,
      name: row.name,
      companyName: companyLabel(row),
      service: row.service ?? "",
    });
    result.set(row.circle_id, list);
  }
  const ids = [...result.values()].flatMap((list) => list.map((pro) => pro.id));
  const badges = topProMap(ids);
  const vouchCounts = vouchCountMap(ids, clubIds);
  for (const list of result.values()) {
    for (const pro of list) {
      pro.topPro = badges.get(pro.id) === true;
      pro.vouchCount = vouchCounts.get(pro.id) ?? 0;
    }
  }
  return result;
}

function vouchCountMap(providerIds: string[], clubIds: string[]) {
  const result = new Map<string, number>();
  const unique = [...new Set(providerIds)];
  if (!unique.length || !clubIds.length) return result;
  const providerMarks = unique.map(() => "?").join(", ");
  const clubMarks = clubIds.map(() => "?").join(", ");
  const rows = all<{ provider_id: string; n: number }>(
    `SELECT provider_id, COUNT(*) AS n
     FROM vouches
     WHERE provider_id IN (${providerMarks}) AND club_id IN (${clubMarks})
     GROUP BY provider_id`,
    [...unique, ...clubIds],
  );
  for (const row of rows) result.set(row.provider_id, Number(row.n));
  return result;
}

export function membersForCircles(clubIds: string[], viewer: UserRow) {
  const result = new Map<string, { id: string; name: string; createdAt: string | null }[]>();
  if (!clubIds.length || viewer.role === "sitter") return result;
  const marks = clubIds.map(() => "?").join(", ");
  const rows = all<{
    club_id: string;
    user_id: string;
    name: string;
    created_at: string;
    short_name_only: number;
    hide_members: number;
    hide_profile: number;
    is_admin: number;
    kind: string | null;
  }>(
    `SELECT cm.club_id, u.id AS user_id, u.name, u.created_at, u.short_name_only,
            IFNULL(c.hide_members, 0) AS hide_members,
            IFNULL(cm.hide_profile, 0) AS hide_profile,
            IFNULL((SELECT is_admin FROM club_members mine WHERE mine.club_id = c.id AND mine.user_id = ?), 0) AS is_admin,
            c.kind
     FROM club_members cm
     JOIN users u ON u.id = cm.user_id
     JOIN clubs c ON c.id = cm.club_id
     WHERE cm.club_id IN (${marks}) AND u.role = 'parent' AND u.deleted_at IS NULL
     ORDER BY u.name`,
    [viewer.id, ...clubIds],
  );
  for (const row of rows) {
    const privateClub = row.kind === "business" || row.kind === "agents" || row.hide_members === 1;
    if (privateClub && row.is_admin !== 1 && row.user_id !== viewer.id) continue;
    if (row.hide_profile === 1 && row.is_admin !== 1 && row.user_id !== viewer.id) continue;
    const list = result.get(row.club_id) ?? [];
    if (list.some((item) => item.id === row.user_id)) continue;
    list.push({
      id: row.user_id,
      name: shownMemberName(viewer.id, { id: row.user_id, name: row.name, role: "parent", short_name_only: row.short_name_only }),
      createdAt: row.created_at,
    });
    result.set(row.club_id, list);
  }
  return result;
}

export function clubsFor(user: UserRow) {
  const clubs = all<ClubListRow>(
    `SELECT c.id, c.name, c.description, c.category, c.city, c.area, c.kind, c.business_name, c.color, c.join_policy, c.invite_policy, c.hide_members,
            sc.name AS category_name,
            COALESCE((SELECT cm.is_admin FROM club_members cm WHERE cm.club_id = c.id AND cm.user_id = ?), 0) AS is_admin,
            (SELECT COUNT(*) FROM club_members m WHERE m.club_id = c.id) AS member_count,
            (SELECT COUNT(*) FROM club_providers p
              WHERE p.club_id = CASE WHEN c.kind = 'agents' AND c.parent_club_id IS NOT NULL THEN c.parent_club_id ELSE c.id END) AS sitter_count
     FROM clubs c
     JOIN service_categories sc ON sc.slug = c.category
     WHERE EXISTS (SELECT 1 FROM club_members cm WHERE cm.club_id = c.id AND cm.user_id = ?)
        OR EXISTS (SELECT 1 FROM club_providers cp WHERE cp.club_id = c.id AND cp.provider_id = ?)
     ORDER BY c.name`,
    [user.id, user.id, user.id],
  ).map(clubListDto);
  const ids = clubs.map((club) => club.id);
  const pros = prosForCircles(ids);
  const members = membersForCircles(ids, user);
  const unread = unreadCounts(user.id, ids);
  const served = user.role === "sitter" ? customersServedFor(user.id, ids) : null;
  return clubs.map((club) => ({
    ...club,
    pros: user.role === "sitter" ? [] : (pros.get(club.id) ?? []),
    members: user.role === "sitter" ? [] : (members.get(club.id) ?? []),
    unreadCount: unread.get(club.id) ?? 0,
    ...(served ? { customersServedCount: served.get(club.id) ?? 0 } : {}),
  }));
}

function customersServedFor(providerId: string, clubIds: string[]) {
  const map = new Map<string, number>();
  if (!clubIds.length) return map;
  const marks = clubIds.map(() => "?").join(", ");
  const rows = all<{ club_id: string; n: number }>(
    `SELECT club_id, COUNT(DISTINCT parent_id) AS n
     FROM bookings
     WHERE provider_id = ?
       AND status IN ('confirmed', 'in_progress', 'completed', 'paid', 'reviewed')
       AND club_id IN (${marks})
     GROUP BY club_id`,
    [providerId, ...clubIds],
  );
  for (const row of rows) map.set(row.club_id, Number(row.n));
  return map;
}

export type CircleShowcase = {
  id: string;
  date: string;
  category: string;
  categoryName: string | null;
  providerName: string;
  companyName: string | null;
  memberFirstName: string;
  memberId?: string | null;
  summary: string | null;
  photos: { id: string; photoUrl: string; caption: string }[];
};

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || "A member";
}

/** Finished work a member chose to show. No price, address, phone, or kids. */
export function circleShowcase(clubId: string, viewer: UserRow): CircleShowcase[] {
  const ownOnly = viewer.role === "sitter";
  const rows = all<{
    id: string;
    service_date: string;
    category: string;
    category_name: string | null;
    completion_summary: string | null;
    completion_photo: string | null;
    provider_name: string;
    company_name: string | null;
    business_name: string | null;
    parent_name: string;
    parent_id: string | null;
    review_id: string | null;
    review_photo: string | null;
  }>(
    `SELECT b.id, b.service_date, b.category, sc.name AS category_name,
            b.completion_summary, b.completion_photo,
            sp.name AS provider_name, sp.company_name, sp.business_name,
            pa.name AS parent_name,
            b.parent_id,
            (SELECT r.id FROM reviews r
              WHERE r.booking_id = b.id AND r.author_id = b.parent_id
                AND r.photo_url IS NOT NULL AND r.photo_url != ''
              ORDER BY r.created_at DESC LIMIT 1) AS review_id,
            (SELECT r.photo_url FROM reviews r
              WHERE r.booking_id = b.id AND r.author_id = b.parent_id
                AND r.photo_url IS NOT NULL AND r.photo_url != ''
              ORDER BY r.created_at DESC LIMIT 1) AS review_photo
     FROM bookings b
     LEFT JOIN service_categories sc ON sc.slug = b.category
     LEFT JOIN users sp ON sp.id = b.provider_id
     LEFT JOIN users pa ON pa.id = b.parent_id
     WHERE b.club_id = ?
       AND b.shared_to_circle = 1
       AND b.status IN ('completed', 'paid', 'reviewed')
       AND (? = 0 OR b.provider_id = ?)
     ORDER BY b.service_date DESC`,
    [clubId, ownOnly ? 1 : 0, viewer.id],
  );
  return rows.map((row) => {
    const care = isCareCategory(row.category);
    const photos: { id: string; photoUrl: string; caption: string }[] = [];
    if (!care && row.completion_photo) {
      photos.push({ id: `${row.id}-done`, photoUrl: row.completion_photo, caption: "What was done" });
    }
    if (!care && row.review_photo && row.review_id) {
      photos.push({ id: row.review_id, photoUrl: row.review_photo, caption: "Finished job" });
    }
    return {
      id: row.id,
      date: row.service_date,
      category: row.category,
      categoryName: row.category_name,
      providerName: row.provider_name,
      companyName: care ? null : companyLabel(row),
      memberId: row.parent_id,
      memberFirstName: firstName(row.parent_name || ""),
      summary: row.completion_summary,
      photos,
    };
  });
}

export function sampleInvite(clubName: string, inviter: string, url: string, invitedName?: string | null) {
  const hello = invitedName ? `${invitedName},` : "Hi,";
  return `${hello}\n\n${inviter} invited you into ${clubName} on ${brand.name}. A circle is a private group of people you already know — neighbors, school parents, friends, family — passing along the pros they trust. You can be in as many circles, as you have in real life.\n\n${brand.tagline}\n\n${url}`;
}

export function providerNetwork(providerId: string) {
  const row = get<{ circles: number; shared: number }>(
    `SELECT COUNT(*) AS circles,
            SUM(CASE WHEN shared_from_club_id IS NOT NULL THEN 1 ELSE 0 END) AS shared
     FROM club_providers WHERE provider_id = ?`,
    [providerId],
  );
  return { circles: Number(row?.circles ?? 0), sharedIn: Number(row?.shared ?? 0) };
}

export function viewerCircles(providerId: string, viewerId: string) {
  const rows = all<{
    id: string;
    name: string;
    category: string;
    kind: string | null;
    mine: number;
    shared_from: string | null;
    source_mine: number;
  }>(
    `SELECT c.id, c.name, c.category, c.kind,
            CASE WHEN cm.user_id IS NOT NULL OR agent.user_id IS NOT NULL THEN 1 ELSE 0 END AS mine,
            src.name AS shared_from,
            CASE WHEN srcm.user_id IS NOT NULL OR srcagent.user_id IS NOT NULL THEN 1 ELSE 0 END AS source_mine
     FROM club_providers cp
     JOIN clubs c ON c.id = cp.club_id
     LEFT JOIN club_members cm ON cm.club_id = c.id AND cm.user_id = ?
     LEFT JOIN clubs src ON src.id = cp.shared_from_club_id
     LEFT JOIN club_members srcm ON srcm.club_id = src.id AND srcm.user_id = ?
     LEFT JOIN (
       SELECT agents.parent_club_id AS club_id, cm2.user_id AS user_id
       FROM clubs agents
       JOIN club_members cm2 ON cm2.club_id = agents.id AND cm2.user_id = ?
       WHERE agents.kind = 'agents'
     ) agent ON agent.club_id = c.id
     LEFT JOIN (
       SELECT agents.parent_club_id AS club_id, cm2.user_id AS user_id
       FROM clubs agents
       JOIN club_members cm2 ON cm2.club_id = agents.id AND cm2.user_id = ?
       WHERE agents.kind = 'agents'
     ) srcagent ON srcagent.club_id = src.id
     WHERE cp.provider_id = ?
     ORDER BY c.name`,
    [viewerId, viewerId, viewerId, viewerId, providerId],
  );
  const mine = rows.filter((row) => row.mine === 1);
  return {
    circles: mine.map((row) => ({
      id: row.id,
      name: row.name,
      category: row.category,
      kind: row.kind === "business" || row.kind === "agents" ? row.kind : "friends",
      sharedFrom: row.shared_from ? (row.source_mine === 1 ? row.shared_from : "another circle") : null,
    })),
    otherCircleCount: rows.filter((row) => row.mine !== 1).length,
  };
}

export function circleFeed(userId: string) {
  const posts = all<{ id: string; club_id: string; body: string; created_at: string; author: string; author_id: string; author_role: string; short_name_only: number; photo_url: string | null; circle: string; author_visible: number }>(
    `SELECT p.id, p.club_id, p.body, p.created_at, p.author_id, u.name AS author, u.role AS author_role, u.short_name_only, u.photo_url, c.name AS circle,
            CASE WHEN (p.author_id = ? OR EXISTS (SELECT 1 FROM club_members va WHERE va.club_id = p.club_id AND va.user_id = ? AND va.is_admin = 1) OR (IFNULL(c.hide_members, 0) = 0 AND IFNULL((SELECT hm.hide_profile FROM club_members hm WHERE hm.club_id = p.club_id AND hm.user_id = p.author_id), 0) = 0)) THEN 1 ELSE 0 END AS author_visible
     FROM posts p
     JOIN clubs c ON c.id = p.club_id AND IFNULL(c.kind, 'friends') = 'friends'
     JOIN club_members cm ON cm.club_id = c.id AND cm.user_id = ?
     JOIN users u ON u.id = p.author_id
     ORDER BY p.created_at DESC LIMIT 12`,
    [userId, userId, userId],
  ).map((row) => ({
    id: row.id,
    clubId: row.club_id,
    kind: "post" as const,
    body: row.body,
    author:
      row.author_visible === 1
        ? shownMemberName(userId, { id: row.author_id, name: row.author, role: row.author_role, short_name_only: row.short_name_only })
        : "A circle member",
    photoUrl: row.author_visible === 1 ? row.photo_url : null,
    circle: row.circle,
    createdAt: row.created_at,
  }));
  const shares = all<{
    id: string;
    created_at: string;
    pro: string;
    dest: string;
    source: string | null;
    sharer: string | null;
    sharer_id: string | null;
    sharer_role: string | null;
    short_name_only: number | null;
    photo_url: string | null;
    note: string | null;
    source_mine: number;
    sharer_visible: number;
  }>(
    `SELECT cp.id, cp.created_at, cp.note, pro.name AS pro, dest.name AS dest, src.name AS source, sharer.name AS sharer,
            cp.added_by AS sharer_id, sharer.role AS sharer_role, sharer.short_name_only,
            CASE WHEN (cp.added_by = ? OR EXISTS (SELECT 1 FROM club_members va WHERE va.club_id = dest.id AND va.user_id = ? AND va.is_admin = 1) OR (IFNULL(dest.hide_members, 0) = 0 AND IFNULL((SELECT hm.hide_profile FROM club_members hm WHERE hm.club_id = dest.id AND hm.user_id = cp.added_by), 0) = 0)) THEN 1 ELSE 0 END AS sharer_visible,
            sharer.photo_url,
            CASE WHEN srcm.user_id IS NOT NULL THEN 1 ELSE 0 END AS source_mine
     FROM club_providers cp
     JOIN users pro ON pro.id = cp.provider_id
     JOIN clubs dest ON dest.id = cp.club_id AND IFNULL(dest.kind, 'friends') = 'friends'
     JOIN club_members cm ON cm.club_id = dest.id AND cm.user_id = ?
     LEFT JOIN clubs src ON src.id = cp.shared_from_club_id
     LEFT JOIN club_members srcm ON srcm.club_id = src.id AND srcm.user_id = ?
     LEFT JOIN users sharer ON sharer.id = cp.added_by
     WHERE cp.shared_from_club_id IS NOT NULL
     ORDER BY cp.created_at DESC LIMIT 12`,
    [userId, userId, userId, userId],
  ).map((row) => {
    if (row.sharer_visible !== 1) row = { ...row, sharer: "A circle member", photo_url: null };
    else if (row.sharer) {
      row = {
        ...row,
        sharer: shownMemberName(userId, {
          id: row.sharer_id,
          name: row.sharer,
          role: row.sharer_role,
          short_name_only: row.short_name_only,
        }),
      };
    }
    const from = row.source && row.source_mine === 1 ? ` from ${row.source}` : "";
    const note = row.note ? ` “${row.note}”` : "";
    return {
      id: row.id,
      kind: "share" as const,
      body: `${row.sharer ?? "Someone"} shared ${row.pro}${from} into ${row.dest}.${note}`,
      author: row.sharer ?? "Someone",
      photoUrl: row.photo_url,
      circle: row.dest,
      createdAt: row.created_at,
    };
  });
  return [...posts, ...shares].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8);
}

export function businessInviteMessage(clubName: string, url: string) {
  return `Need help with the repairs from your inspection report? Here are the pros we trust.\n\nJoin ${clubName} on ${brand.name}:\n${url}`;
}
