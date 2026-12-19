import "./env.ts";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { joinPersonName, splitPersonName } from "../shared/member-name.ts";

const dbPath = process.env.DATABASE_PATH || path.join(process.cwd(), "data", "reliakin.sqlite");
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new DatabaseSync(dbPath);
db.exec("PRAGMA journal_mode = WAL");
db.exec("PRAGMA foreign_keys = ON");

function bind(params: unknown[]): SQLInputValue[] {
  return params.map((value) => {
    if (value === undefined || value === null) return null;
    if (typeof value === "string" || typeof value === "number" || typeof value === "bigint") return value;
    if (value instanceof Uint8Array) return value;
    throw new Error("Unsupported SQL value");
  });
}

function bindNamed(params: Record<string, unknown>): Record<string, SQLInputValue> {
  const named: Record<string, SQLInputValue> = {};
  for (const [key, value] of Object.entries(params)) named[key] = bind([value])[0];
  return named;
}

export function all<T>(sql: string, params: unknown[] | Record<string, unknown> = []): T[] {
  const statement = db.prepare(sql);
  const rows = Array.isArray(params) ? statement.all(...bind(params)) : statement.all(bindNamed(params));
  return rows as T[];
}

export function get<T>(sql: string, params: unknown[] | Record<string, unknown> = []): T | undefined {
  const statement = db.prepare(sql);
  const row = Array.isArray(params) ? statement.get(...bind(params)) : statement.get(bindNamed(params));
  return row as T | undefined;
}

export function run(sql: string, params: unknown[] | Record<string, unknown> = []) {
  const statement = db.prepare(sql);
  return Array.isArray(params) ? statement.run(...bind(params)) : statement.run(bindNamed(params));
}

export function changed(result: { changes: number | bigint }) {
  return Number(result.changes) > 0;
}

export function uid(prefix = ""): string {
  const id = crypto.randomUUID().slice(0, 8);
  return prefix ? `${prefix}_${id}` : id;
}

export function now(): string {
  return new Date().toISOString();
}

export function transaction(fn: () => void) {
  db.exec("BEGIN");
  try {
    fn();
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function migrate() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT,
      role TEXT NOT NULL,
      name TEXT NOT NULL,
      phone TEXT,
      photo_url TEXT,
      address TEXT,
      city TEXT,
      state TEXT,
      zip TEXT,
      household TEXT,
      bio TEXT,
      age INTEGER,
      hourly_rate_cents INTEGER,
      cpr_certified INTEGER NOT NULL DEFAULT 0,
      first_aid INTEGER NOT NULL DEFAULT 0,
      own_transportation INTEGER NOT NULL DEFAULT 0,
      ok_with_pets INTEGER NOT NULL DEFAULT 0,
      max_kids INTEGER,
      verification_status TEXT NOT NULL DEFAULT 'none',
      stripe_customer_id TEXT,
      stripe_account_id TEXT,
      auth_provider TEXT NOT NULL DEFAULT 'email',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS children (
      id TEXT PRIMARY KEY,
      parent_id TEXT NOT NULL,
      name TEXT NOT NULL,
      age INTEGER,
      allergies TEXT,
      medications TEXT,
      notes TEXT,
      bedtime TEXT,
      FOREIGN KEY (parent_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS service_categories (
      slug TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS clubs (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      category TEXT NOT NULL,
      city TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (category) REFERENCES service_categories(slug),
      FOREIGN KEY (created_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS club_members (
      id TEXT PRIMARY KEY,
      club_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      is_admin INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      UNIQUE (club_id, user_id),
      FOREIGN KEY (club_id) REFERENCES clubs(id),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS club_providers (
      id TEXT PRIMARY KEY,
      club_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      added_by TEXT,
      note TEXT,
      created_at TEXT NOT NULL,
      UNIQUE (club_id, provider_id),
      FOREIGN KEY (club_id) REFERENCES clubs(id),
      FOREIGN KEY (provider_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS invites (
      id TEXT PRIMARY KEY,
      club_id TEXT NOT NULL,
      token TEXT NOT NULL UNIQUE,
      email TEXT,
      invited_name TEXT,
      intended_role TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (club_id) REFERENCES clubs(id),
      FOREIGN KEY (created_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      club_id TEXT NOT NULL,
      author_id TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (club_id) REFERENCES clubs(id),
      FOREIGN KEY (author_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS circle_notes (
      id TEXT PRIMARY KEY,
      club_id TEXT NOT NULL,
      author_id TEXT NOT NULL,
      provider_id TEXT,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (club_id) REFERENCES clubs(id),
      FOREIGN KEY (author_id) REFERENCES users(id),
      FOREIGN KEY (provider_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS check_ins (
      id TEXT PRIMARY KEY,
      club_id TEXT NOT NULL,
      author_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      stars INTEGER NOT NULL,
      hire_again INTEGER NOT NULL,
      body TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (club_id) REFERENCES clubs(id),
      FOREIGN KEY (author_id) REFERENCES users(id),
      FOREIGN KEY (provider_id) REFERENCES users(id)
    );

    CREATE INDEX IF NOT EXISTS idx_check_ins_provider ON check_ins(provider_id, created_at);

    CREATE TABLE IF NOT EXISTS availability (
      id TEXT PRIMARY KEY,
      provider_id TEXT NOT NULL,
      day_of_week INTEGER NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      FOREIGN KEY (provider_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      club_id TEXT,
      category TEXT NOT NULL,
      parent_id TEXT NOT NULL,
      provider_id TEXT,
      kind TEXT NOT NULL,
      status TEXT NOT NULL,
      service_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      home_by TEXT,
      kids_count INTEGER NOT NULL,
      kids_json TEXT NOT NULL,
      requirements TEXT,
      instructions TEXT,
      hourly_rate_cents INTEGER NOT NULL,
      total_cents INTEGER NOT NULL,
      address TEXT,
      parent_phone TEXT,
      parent_name TEXT NOT NULL,
      platform_fee_cents INTEGER,
      provider_payout_cents INTEGER,
      payment_provider TEXT,
      payment_intent_id TEXT,
      payment_status TEXT NOT NULL DEFAULT 'unpaid',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (club_id) REFERENCES clubs(id),
      FOREIGN KEY (parent_id) REFERENCES users(id),
      FOREIGN KEY (provider_id) REFERENCES users(id),
      FOREIGN KEY (category) REFERENCES service_categories(slug)
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL,
      author_id TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      stars INTEGER NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (booking_id, author_id),
      FOREIGN KEY (booking_id) REFERENCES bookings(id),
      FOREIGN KEY (author_id) REFERENCES users(id),
      FOREIGN KEY (subject_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS magic_links (
      token TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      message TEXT NOT NULL,
      href TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS oauth_states (
      state TEXT PRIMARY KEY,
      role TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_bookings_parent ON bookings(parent_id);
    CREATE INDEX IF NOT EXISTS idx_bookings_provider ON bookings(provider_id);
    CREATE INDEX IF NOT EXISTS idx_bookings_club ON bookings(club_id);
    CREATE INDEX IF NOT EXISTS idx_posts_club ON posts(club_id);
    CREATE INDEX IF NOT EXISTS idx_activity_user ON activity(user_id);
    CREATE INDEX IF NOT EXISTS idx_availability_provider ON availability(provider_id);
  `);
  ensureColumn("users", "age_confirmed", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("users", "deleted_at", "TEXT");
  ensureColumn("users", "onboarding_seen", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("users", "card_last4", "TEXT");
  ensureColumn("users", "business_name", "TEXT");
  ensureColumn("users", "company_name", "TEXT");
  ensureColumn("users", "website", "TEXT");
  ensureColumn("users", "show_top_pro_badge", "INTEGER NOT NULL DEFAULT 1");
  ensureColumn("users", "license_text", "TEXT");
  ensureColumn("users", "brokerage", "TEXT");
  ensureColumn("users", "service_area_json", "TEXT");
  ensureColumn("users", "date_of_birth", "TEXT");
  ensureColumn("users", "age_verified_at", "TEXT");
  ensureColumn("users", "account_status", "TEXT NOT NULL DEFAULT 'active'");
  ensureColumn("users", "guardian_name", "TEXT");
  ensureColumn("users", "guardian_email", "TEXT");
  ensureColumn("users", "guardian_consent_status", "TEXT");
  ensureColumn("users", "guardian_consented_at", "TEXT");
  ensureColumn("users", "consent_token", "TEXT");
  ensureColumn("users", "discoverable_outside_circles", "INTEGER NOT NULL DEFAULT 1");
  ensureColumn("users", "short_name_only", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("users", "first_name", "TEXT");
  ensureColumn("users", "last_name", "TEXT");
  backfillUserNames();
  ensureColumn("users", "facebook_url", "TEXT");
  ensureColumn("users", "instagram_url", "TEXT");
  ensureColumn("users", "license_number", "TEXT");
  ensureColumn("users", "license_state", "TEXT");
  ensureColumn("users", "insured", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("users", "insurance_carrier", "TEXT");
  ensureColumn("users", "price_range_label", "TEXT");
  ensureColumn("users", "pricing_mode", "TEXT NOT NULL DEFAULT 'hourly'");
  ensureColumn("users", "price_min_cents", "INTEGER");
  ensureColumn("users", "price_max_cents", "INTEGER");
  ensureColumn("users", "estimate_note", "TEXT");
  ensureColumn("users", "free_estimates", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("users", "typical_reply_label", "TEXT");
  ensureColumn("reviews", "photo_url", "TEXT");
  ensureColumn("posts", "kind", "TEXT NOT NULL DEFAULT 'note'");
  ensureColumn("posts", "category", "TEXT");
  ensureColumn("clubs", "kind", "TEXT NOT NULL DEFAULT 'friends'");
  ensureColumn("clubs", "join_policy", "TEXT NOT NULL DEFAULT 'auto'");
  ensureColumn("clubs", "invite_policy", "TEXT NOT NULL DEFAULT 'members'");
  ensureColumn("clubs", "business_name", "TEXT");
  ensureColumn("clubs", "parent_club_id", "TEXT");
  ensureColumn("clubs", "color", "TEXT");
  ensureColumn("clubs", "area", "TEXT");
  db.exec("UPDATE clubs SET area = city WHERE (area IS NULL OR area = '') AND city IS NOT NULL AND city != ''");
  ensureColumn("invites", "code", "TEXT");
  ensureColumn("invites", "revoked_at", "TEXT");
  ensureColumn("invites", "referrer_id", "TEXT");
  ensureColumn("invites", "service", "TEXT");
  ensureColumn("invites", "note", "TEXT");
  ensureColumn("invites", "invited_phone", "TEXT");
  ensureColumn("club_members", "referrer_id", "TEXT");
  ensureColumn("club_providers", "shared_from_club_id", "TEXT");
  // Circle privacy: member list hidden from non-admin members. Business/agent circles start hidden.
  if (ensureColumn("clubs", "hide_members", "INTEGER NOT NULL DEFAULT 0")) {
    db.exec("UPDATE clubs SET hide_members = CASE WHEN kind IN ('business', 'agents') THEN 1 ELSE 0 END");
  }
  // Per-member: hide my profile in this circle.
  ensureColumn("club_members", "hide_profile", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("service_categories", "fee_percent", "INTEGER NOT NULL DEFAULT 10");
  ensureColumn("service_categories", "fee_custom", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("service_categories", "client_noun", "TEXT NOT NULL DEFAULT 'Client'");
  ensureColumn("service_categories", "provider_noun", "TEXT NOT NULL DEFAULT 'Provider'");
  ensureColumn("service_categories", "rate_label", "TEXT NOT NULL DEFAULT 'hour'");
  ensureColumn("service_categories", "age_gate", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("service_categories", "summary", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("service_categories", "fields_json", "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn("bookings", "details_json", "TEXT NOT NULL DEFAULT '{}'");
  ensureColumn("bookings", "pricing_mode", "TEXT NOT NULL DEFAULT 'hourly'");
  ensureColumn("bookings", "tip_cents", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("bookings", "refund_cents", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("bookings", "payout_status", "TEXT NOT NULL DEFAULT 'none'");
  ensureColumn("bookings", "payout_id", "TEXT");
  ensureColumn("bookings", "neighborhood", "TEXT");
  ensureColumn("bookings", "city", "TEXT");
  ensureColumn("bookings", "zip", "TEXT");
  ensureColumn("bookings", "completion_summary", "TEXT");
  ensureColumn("bookings", "completion_photo", "TEXT");
  ensureColumn("bookings", "shared_to_circle", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("bookings", "en_route_eta_minutes", "INTEGER");
  ensureColumn("bookings", "en_route_eta_time", "TEXT");
  ensureColumn("bookings", "en_route_at", "TEXT");
  ensureColumn("children", "gender", "TEXT");
  db.exec(`
    CREATE TABLE IF NOT EXISTS provider_services (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      category TEXT NOT NULL,
      rate_cents INTEGER,
      profile_json TEXT NOT NULL DEFAULT '{}',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      UNIQUE (user_id, category),
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (category) REFERENCES service_categories(slug)
    );
    CREATE TABLE IF NOT EXISTS quotes (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      message TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (booking_id, provider_id),
      FOREIGN KEY (booking_id) REFERENCES bookings(id),
      FOREIGN KEY (provider_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS payment_events (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      fee_cents INTEGER NOT NULL DEFAULT 0,
      provider TEXT NOT NULL,
      external_id TEXT,
      note TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (booking_id) REFERENCES bookings(id)
    );
    CREATE TABLE IF NOT EXISTS vouches (
      id TEXT PRIMARY KEY,
      club_id TEXT NOT NULL,
      voucher_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (voucher_id, provider_id, club_id),
      FOREIGN KEY (club_id) REFERENCES clubs(id),
      FOREIGN KEY (voucher_id) REFERENCES users(id),
      FOREIGN KEY (provider_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS pro_hides (
      id TEXT PRIMARY KEY,
      club_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (club_id, user_id, provider_id),
      FOREIGN KEY (club_id) REFERENCES clubs(id),
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (provider_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS pro_flags (
      id TEXT PRIMARY KEY,
      club_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      note TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (club_id, user_id, provider_id),
      FOREIGN KEY (club_id) REFERENCES clubs(id),
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (provider_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS threads (
      id TEXT PRIMARY KEY,
      booking_id TEXT,
      client_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (booking_id, client_id, provider_id),
      FOREIGN KEY (booking_id) REFERENCES bookings(id),
      FOREIGN KEY (client_id) REFERENCES users(id),
      FOREIGN KEY (provider_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (thread_id) REFERENCES threads(id),
      FOREIGN KEY (sender_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS disputes (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL,
      opened_by TEXT NOT NULL,
      body TEXT NOT NULL,
      status TEXT NOT NULL,
      resolution TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (booking_id) REFERENCES bookings(id),
      FOREIGN KEY (opened_by) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      reporter_id TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (reporter_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS password_resets (
      token TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS mail_log (
      id TEXT PRIMARY KEY,
      recipient TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      provider TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS club_join_requests (
      id TEXT PRIMARY KEY,
      club_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      invite_id TEXT,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      decided_at TEXT,
      decided_by TEXT,
      UNIQUE (club_id, user_id),
      FOREIGN KEY (club_id) REFERENCES clubs(id),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS share_links (
      id TEXT PRIMARY KEY,
      club_id TEXT NOT NULL,
      token TEXT NOT NULL UNIQUE,
      created_by TEXT NOT NULL,
      email TEXT,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (club_id) REFERENCES clubs(id),
      FOREIGN KEY (created_by) REFERENCES users(id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_invites_code ON invites(code) WHERE code IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_consent_token ON users(consent_token) WHERE consent_token IS NOT NULL;
    CREATE TABLE IF NOT EXISTS pro_gallery_photos (
      id TEXT PRIMARY KEY,
      provider_id TEXT NOT NULL,
      photo_url TEXT NOT NULL,
      caption TEXT,
      kind TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (provider_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS quote_requests (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL,
      club_id TEXT,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (client_id) REFERENCES users(id),
      FOREIGN KEY (club_id) REFERENCES clubs(id),
      FOREIGN KEY (category) REFERENCES service_categories(slug)
    );
    CREATE TABLE IF NOT EXISTS quote_request_photos (
      id TEXT PRIMARY KEY,
      request_id TEXT NOT NULL,
      photo_url TEXT NOT NULL,
      FOREIGN KEY (request_id) REFERENCES quote_requests(id)
    );
    CREATE TABLE IF NOT EXISTS quote_request_recipients (
      id TEXT PRIMARY KEY,
      request_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      thread_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (request_id, provider_id),
      FOREIGN KEY (request_id) REFERENCES quote_requests(id),
      FOREIGN KEY (provider_id) REFERENCES users(id),
      FOREIGN KEY (thread_id) REFERENCES threads(id)
    );
    CREATE TABLE IF NOT EXISTS post_recommendations (
      id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL,
      author_id TEXT NOT NULL,
      provider_id TEXT,
      display_name TEXT,
      phone TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (post_id) REFERENCES posts(id),
      FOREIGN KEY (author_id) REFERENCES users(id),
      FOREIGN KEY (provider_id) REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_gallery_provider ON pro_gallery_photos(provider_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_quote_client ON quote_requests(client_id);
    CREATE INDEX IF NOT EXISTS idx_quote_provider ON quote_request_recipients(provider_id);
    CREATE INDEX IF NOT EXISTS idx_recommendations_post ON post_recommendations(post_id);
    CREATE TABLE IF NOT EXISTS still_vouches (
      id TEXT PRIMARY KEY,
      homeowner_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      booking_id TEXT,
      decision TEXT NOT NULL,
      verified_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (homeowner_id, provider_id),
      FOREIGN KEY (homeowner_id) REFERENCES users(id),
      FOREIGN KEY (provider_id) REFERENCES users(id),
      FOREIGN KEY (booking_id) REFERENCES bookings(id)
    );
    CREATE INDEX IF NOT EXISTS idx_still_vouches_provider ON still_vouches(provider_id, updated_at);
    CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages(thread_id);
    CREATE INDEX IF NOT EXISTS idx_events_booking ON payment_events(booking_id);
    CREATE TABLE IF NOT EXISTS circle_reads (
      user_id TEXT NOT NULL,
      club_id TEXT NOT NULL,
      last_viewed_at TEXT NOT NULL,
      PRIMARY KEY (user_id, club_id),
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (club_id) REFERENCES clubs(id)
    );
    CREATE TABLE IF NOT EXISTS post_comments (
      id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL,
      author_id TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (post_id) REFERENCES posts(id),
      FOREIGN KEY (author_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS home_history (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT,
      kind TEXT NOT NULL DEFAULT 'note',
      permit_number TEXT,
      permit_type TEXT,
      contractor_name TEXT,
      permit_status TEXT,
      happened_on TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS job_wraps (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL,
      completed INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (booking_id) REFERENCES bookings(id),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_post_comments_post ON post_comments(post_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_home_history_user ON home_history(user_id, created_at);
  `);
  ensureColumn("home_history", "contractor_name", "TEXT");
  ensureColumn("home_history", "permit_status", "TEXT");
  ensureColumn("vouches", "verified_at", "TEXT");
  ensureColumn("vouches", "price_sentiment", "TEXT");
  ensureColumn("vouches", "tags_json", "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn("activity", "read_at", "TEXT");
  ensureColumn("users", "last_active_at", "TEXT");
  ensureColumn("users", "license_type", "TEXT");
  ensureColumn("users", "license_verified", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("users", "license_verified_at", "TEXT");
  ensureColumn("users", "license_status", "TEXT");
  ensureColumn("users", "license_doc_name", "TEXT");
  ensureColumn("users", "license_doc_mime", "TEXT");
  ensureColumn("users", "coi_coverage_type", "TEXT");
  ensureColumn("users", "coi_expires_on", "TEXT");
  ensureColumn("users", "coi_doc_name", "TEXT");
  ensureColumn("users", "coi_doc_mime", "TEXT");
  ensureColumn("users", "coi_reminder_sent_at", "TEXT");
  ensureColumn("users", "inspectbid_opt_in", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("users", "coi_status", "TEXT");
  run("UPDATE users SET coi_status = 'approved' WHERE insured = 1 AND IFNULL(coi_status, '') = ''");
  db.exec(`
    CREATE TABLE IF NOT EXISTS inspectbid_requests (
      id TEXT PRIMARY KEY,
      inspectbid_id TEXT,
      category TEXT NOT NULL,
      defect_summary TEXT NOT NULL,
      city TEXT,
      zip TEXT,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS inspectbid_recipients (
      id TEXT PRIMARY KEY,
      request_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      token TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL,
      amount_cents INTEGER,
      message TEXT,
      responded_at TEXT,
      created_at TEXT NOT NULL,
      UNIQUE (request_id, provider_id),
      FOREIGN KEY (request_id) REFERENCES inspectbid_requests(id),
      FOREIGN KEY (provider_id) REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_inspectbid_provider ON inspectbid_recipients(provider_id, created_at);
  `);
}

/** Deletes every application row so seed() can rebuild the known demo. Schema stays. */
export function clearAllTables() {
  const tables = all<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
  );
  db.exec("PRAGMA foreign_keys = OFF");
  db.exec("BEGIN");
  try {
    for (const table of tables) {
      const name = table.name.replaceAll('"', '""');
      db.exec(`DELETE FROM "${name}"`);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  } finally {
    db.exec("PRAGMA foreign_keys = ON");
  }
}

/** Fill first_name / last_name from `name`, and keep `name` as "First Last". */
export function backfillUserNames() {
  const rows = all<{ id: string; name: string; first_name: string | null; last_name: string | null }>(
    "SELECT id, name, first_name, last_name FROM users",
  );
  for (const row of rows) {
    const storedFirst = String(row.first_name ?? "").trim();
    const storedLast = String(row.last_name ?? "").trim();
    if (storedFirst && storedLast) {
      const synced = joinPersonName(storedFirst, storedLast);
      if (synced && synced !== row.name) run("UPDATE users SET name = ? WHERE id = ?", [synced, row.id]);
      continue;
    }
    const split = splitPersonName(row.name);
    const firstName = storedFirst || split.firstName;
    const lastName = storedLast || split.lastName;
    run("UPDATE users SET first_name = ?, last_name = ?, name = ? WHERE id = ?", [
      firstName || null,
      lastName || null,
      joinPersonName(firstName, lastName) || row.name,
      row.id,
    ]);
  }
}

function ensureColumn(table: string, column: string, ddl: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((col) => col.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
    return true;
  }
  return false;
}
