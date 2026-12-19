import { isCareOnly } from "../shared/care.ts";
import {
  coiIsCurrent,
  coiState,
  insuredThroughLabel,
  normalizeLicenseNumber,
  normalizeLicenseType,
} from "../shared/credentials.ts";
import { all, get, run, uid, now } from "./db.ts";
import { HttpError, notify, providerCategories, providerIsCareOnly, publicOrigin, userById, type UserRow } from "./lib.ts";
import { lookupFloridaLicense } from "./dbpr.ts";
import { mimeForDoc, privateDocFile, removePrivateDoc, savePrivateDataUrl } from "./private-docs.ts";
import { demoModeEnabled } from "./demo-mode.ts";

export function tradeCredentialsAllowed(user: UserRow) {
  return user.role === "sitter" && !providerIsCareOnly(user.id);
}

export function assertTradePro(user: UserRow) {
  if (user.role !== "sitter") throw new HttpError(403, "License, insurance, and InspectBid tools are for trade and home-service pros.");
  if (providerIsCareOnly(user.id)) {
    throw new HttpError(403, "Babysitters do not use license, insurance, or InspectBid tools.");
  }
}

export function credentialBadges(user: UserRow) {
  if (user.role !== "sitter" || providerIsCareOnly(user.id)) {
    return {
      licenseVerified: false,
      licenseType: null as string | null,
      insuredThrough: null as string | null,
      coiExpired: false,
      coiExpiring: false,
      inspectbidOptIn: false,
      coiStatus: null as string | null,
    };
  }
  const approved = !user.coi_status || user.coi_status === "approved";
  const current = approved && Boolean(user.insured) && (user.coi_expires_on ? coiIsCurrent(user.coi_expires_on) : true);
  const state = coiState(user.coi_expires_on);
  return {
    licenseVerified: user.license_verified === 1,
    licenseType: user.license_type,
    insuredThrough: current && user.coi_expires_on ? insuredThroughLabel(user.coi_expires_on) : current ? "Insured" : null,
    coiExpired: state === "expired",
    coiExpiring: state === "expiring",
    inspectbidOptIn: user.inspectbid_opt_in === 1,
    coiStatus: user.coi_status,
  };
}

function normalizeHolderName(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function holderTokens(value: string) {
  return normalizeHolderName(value)
    .split(" ")
    .filter((token) => token.length > 1);
}

export function licenseHolderMatches(
  user: Pick<UserRow, "name" | "first_name" | "last_name" | "business_name" | "company_name">,
  holderName: string | null | undefined,
) {
  if (!holderName?.trim()) return false;
  const holder = normalizeHolderName(holderName);
  const holderParts = holderTokens(holderName);
  const candidates = [
    user.name,
    [user.first_name, user.last_name].filter(Boolean).join(" "),
    user.first_name && user.last_name ? `${user.last_name} ${user.first_name}` : "",
    user.business_name,
    user.company_name,
  ]
    .map((value) => String(value ?? "").trim())
    .filter(Boolean);
  for (const candidate of candidates) {
    if (normalizeHolderName(candidate) === holder) return true;
    const parts = holderTokens(candidate);
    if (parts.length >= 2 && parts.every((part) => holderParts.includes(part))) return true;
  }
  return false;
}

function insuredNow(user: Pick<UserRow, "insured" | "coi_expires_on" | "coi_status">) {
  if (user.coi_status && user.coi_status !== "approved") return false;
  return Boolean(user.insured) && (!user.coi_expires_on || coiIsCurrent(user.coi_expires_on));
}

export async function verifyLicense(user: UserRow, body: Record<string, unknown>) {
  assertTradePro(user);
  const licenseNumber = normalizeLicenseNumber(body.licenseNumber ?? user.license_number);
  const licenseType = normalizeLicenseType(body.licenseType ?? user.license_type);
  if (!licenseNumber) throw new HttpError(400, "Enter a Florida DBPR license number.");
  if (!licenseType) throw new HttpError(400, "Pick a Florida license type.");
  let lookup;
  try {
    lookup = await lookupFloridaLicense(licenseNumber, licenseType);
  } catch (error) {
    throw new HttpError(400, error instanceof Error ? error.message : "That license could not be checked.");
  }
  if (lookup.verified) {
    if (!licenseHolderMatches(user, lookup.holderName)) {
      throw new HttpError(400, "The DBPR license holder name doesn't match this profile.");
    }
    const taken = get<{ id: string }>(
      "SELECT id FROM users WHERE license_verified = 1 AND license_number = ? AND id != ? AND deleted_at IS NULL",
      [licenseNumber, user.id],
    );
    if (taken) throw new HttpError(400, "That license is already verified on another account.");
  }
  const verified = lookup.verified ? 1 : 0;
  run(
    `UPDATE users SET license_number = ?, license_state = 'FL', license_type = ?, license_verified = ?,
      license_status = ?, license_verified_at = ? WHERE id = ?`,
    [licenseNumber, licenseType, verified, lookup.status, verified ? now() : null, user.id],
  );
  return {
    lookup,
    user: userById(user.id)!,
  };
}

export function saveLicenseDocument(user: UserRow, dataUrl: unknown) {
  assertTradePro(user);
  try {
    const saved = savePrivateDataUrl(String(dataUrl ?? ""));
    removePrivateDoc(user.license_doc_name);
    run("UPDATE users SET license_doc_name = ?, license_doc_mime = ? WHERE id = ?", [saved.name, saved.mime, user.id]);
    return saved;
  } catch (error) {
    throw new HttpError(400, error instanceof Error ? error.message : "That license file could not be saved.");
  }
}

export function saveCoi(user: UserRow, body: Record<string, unknown>) {
  assertTradePro(user);
  const carrier = String(body.carrier ?? body.insuranceCarrier ?? "").trim().slice(0, 80);
  const coverageType = String(body.coverageType ?? "").trim().slice(0, 80);
  const expiresOn = String(body.expiresOn ?? "").trim();
  if (!carrier) throw new HttpError(400, "Enter the insurance carrier.");
  if (!coverageType) throw new HttpError(400, "Enter the coverage type.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiresOn)) throw new HttpError(400, "Enter an expiration date.");
  let docName = user.coi_doc_name;
  let docMime = user.coi_doc_mime;
  if (body.dataUrl) {
    try {
      const saved = savePrivateDataUrl(String(body.dataUrl));
      removePrivateDoc(user.coi_doc_name);
      docName = saved.name;
      docMime = saved.mime;
    } catch (error) {
      throw new HttpError(400, error instanceof Error ? error.message : "That insurance file could not be saved.");
    }
  }
  if (!docName) throw new HttpError(400, "Upload the certificate of insurance.");
  run(
    `UPDATE users SET insurance_carrier = ?, coi_coverage_type = ?, coi_expires_on = ?,
      coi_doc_name = ?, coi_doc_mime = ?, insured = 0, coi_status = 'pending', coi_reminder_sent_at = NULL WHERE id = ?`,
    [carrier, coverageType, expiresOn, docName, docMime, user.id],
  );
  return userById(user.id)!;
}

export function reviewCoi(proId: string, decisionRaw: unknown) {
  const user = userById(proId);
  if (!user || user.role !== "sitter" || user.deleted_at) throw new HttpError(404, "That pro doesn't exist.");
  const decision = String(decisionRaw ?? "").trim();
  if (decision !== "approved" && decision !== "rejected") {
    throw new HttpError(400, "Decision must be approved or rejected.");
  }
  if (!user.coi_doc_name) throw new HttpError(400, "That pro hasn't uploaded a certificate of insurance.");
  if (decision === "approved") {
    const current = Boolean(user.coi_expires_on) && coiIsCurrent(user.coi_expires_on);
    run("UPDATE users SET coi_status = 'approved', insured = ? WHERE id = ?", [current ? 1 : 0, user.id]);
  } else {
    run("UPDATE users SET coi_status = 'rejected', insured = 0 WHERE id = ?", [user.id]);
  }
  return userById(user.id)!;
}

export function pendingCoiReviews() {
  return all<UserRow>(
    `SELECT * FROM users
     WHERE role = 'sitter' AND deleted_at IS NULL AND coi_status = 'pending'
     ORDER BY name`,
  ).map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    carrier: user.insurance_carrier,
    coverageType: user.coi_coverage_type,
    expiresOn: user.coi_expires_on,
    hasDocument: Boolean(user.coi_doc_name),
  }));
}

export function privateDocFor(viewer: UserRow, ownerId: string, kind: "license" | "coi") {
  const owner = userById(ownerId);
  if (!owner || owner.role !== "sitter") throw new HttpError(404, "That file isn't here.");
  const admin = viewer.role === "admin";
  if (viewer.id !== owner.id && !admin) throw new HttpError(403, "That file stays private.");
  const name = kind === "license" ? owner.license_doc_name : owner.coi_doc_name;
  const mime = kind === "license" ? owner.license_doc_mime : owner.coi_doc_mime;
  const file = privateDocFile(name);
  if (!file || !name) throw new HttpError(404, "That file isn't here.");
  return { file, mime: mimeForDoc(name, mime), name };
}

export function coiReminderFor(user: UserRow) {
  if (!tradeCredentialsAllowed(user) || !user.coi_expires_on) {
    return { due: false, expired: false, daysLeft: null as number | null, message: null as string | null, insuredThrough: null as string | null };
  }
  const state = coiState(user.coi_expires_on);
  const through = insuredThroughLabel(user.coi_expires_on);
  if (state === "expired") {
    return {
      due: true,
      expired: true,
      daysLeft: 0,
      message: "Your certificate of insurance has expired. Upload a renewed COI to keep the Insured badge.",
      insuredThrough: through,
    };
  }
  if (state === "expiring") {
    return {
      due: true,
      expired: false,
      daysLeft: null,
      message: `Your certificate of insurance expires soon${through ? ` (${through.replace("Insured through", "through")})` : ""}. Upload the renewed COI.`,
      insuredThrough: through,
    };
  }
  return { due: false, expired: false, daysLeft: null, message: null, insuredThrough: through };
}

export function runCoiReminders() {
  const rows = all<UserRow>(
    `SELECT * FROM users WHERE role = 'sitter' AND deleted_at IS NULL AND coi_expires_on IS NOT NULL AND coi_expires_on != ''`,
  );
  const notified: string[] = [];
  for (const user of rows) {
    if (providerIsCareOnly(user.id)) continue;
    const reminder = coiReminderFor(user);
    if (!reminder.due) continue;
    const already = user.coi_reminder_sent_at && user.coi_reminder_sent_at.slice(0, 10) === now().slice(0, 10);
    if (already) {
      notified.push(user.id);
      continue;
    }
    notify(user.id, reminder.message || "Renew your certificate of insurance.", "/profile");
    run("UPDATE users SET coi_reminder_sent_at = ?, insured = ? WHERE id = ?", [
      now(),
      reminder.expired ? 0 : user.insured,
      user.id,
    ]);
    notified.push(user.id);
  }
  return { checked: rows.length, notified: notified.length, providerIds: notified };
}

export function inspectbidKeyOk(header: string | undefined) {
  const expected = process.env.INSPECTBID_API_KEY?.trim() || (demoModeEnabled() ? "inspectbid-staging" : "");
  if (!expected) return false;
  return Boolean(header && header === expected);
}

function vouchedInCircle(providerId: string) {
  return Boolean(get("SELECT 1 AS ok FROM vouches WHERE provider_id = ? LIMIT 1", [providerId]));
}

export function optedInTradePros(opts: { category?: string; zip?: string } = {}) {
  const category = String(opts.category ?? "").trim();
  const zip = String(opts.zip ?? "").trim();
  const rows = all<UserRow>(
    `SELECT * FROM users
     WHERE role = 'sitter' AND deleted_at IS NULL AND IFNULL(account_status, 'active') = 'active'
       AND inspectbid_opt_in = 1
     ORDER BY name`,
  );
  const list = rows
    .filter((user) => !providerIsCareOnly(user.id))
    .filter((user) => {
      if (!category) return true;
      return providerCategories(user.id).includes(category);
    })
    .filter((user) => !zip || !user.zip || user.zip === zip)
    .map((user) => {
      const badges = credentialBadges(user);
      const insured = insuredNow(user);
      return {
        id: user.id,
        name: user.name,
        companyName: user.company_name,
        category: providerCategories(user.id).find((slug) => !isCareOnly([slug])) ?? providerCategories(user.id)[0] ?? null,
        city: user.city,
        zip: user.zip,
        licenseVerified: badges.licenseVerified,
        licensedAndInsured: badges.licenseVerified && insured,
        insured,
        insuredThrough: badges.insuredThrough && badges.insuredThrough !== "Insured" ? badges.insuredThrough : null,
        vouchedByCircle: vouchedInCircle(user.id),
        score: (badges.licenseVerified ? 2 : 0) + (insured ? 1 : 0),
      };
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .map(({ score: _score, ...rest }) => rest);
  return list;
}

export function createInspectbidRequest(body: Record<string, unknown>) {
  const category = String(body.category ?? "").trim();
  const defectSummary = String(body.defectSummary ?? body.summary ?? "").trim().slice(0, 600);
  if (!category) throw new HttpError(400, "Pick a trade category.");
  if (isCareOnly([category])) throw new HttpError(400, "InspectBid repair requests are for trade and home-service work.");
  if (!defectSummary) throw new HttpError(400, "Add a defect summary.");
  const city = String(body.city ?? "").trim().slice(0, 60) || null;
  const zip = String(body.zip ?? "").trim().slice(0, 12) || null;
  const inspectbidId = String(body.inspectbidRequestId ?? body.externalId ?? "").trim().slice(0, 80) || null;
  const id = uid("ibr");
  const ts = now();
  run(
    `INSERT INTO inspectbid_requests (id, inspectbid_id, category, defect_summary, city, zip, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`,
    [id, inspectbidId, category, defectSummary, city, zip, ts],
  );
  const matches = optedInTradePros({ category, zip: zip ?? undefined });
  const recipients = [];
  for (const pro of matches) {
    const token = uid("ibt") + uid("tok");
    const recipientId = uid("ibp");
    run(
      `INSERT INTO inspectbid_recipients (id, request_id, provider_id, token, status, created_at)
       VALUES (?, ?, ?, ?, 'pending', ?)`,
      [recipientId, id, pro.id, token, ts],
    );
    notify(pro.id, "New InspectBid repair quote request.", `/inspectbid/respond/${token}`);
    recipients.push({
      providerId: pro.id,
      name: pro.name,
      token,
      magicUrl: `${publicOrigin()}/inspectbid/respond/${token}`,
      licenseVerified: pro.licenseVerified,
      licensedAndInsured: pro.licensedAndInsured,
      vouchedByCircle: pro.vouchedByCircle,
    });
  }
  return { id, inspectbidId, category, defectSummary, city, zip, status: "open", recipients };
}

function requestDto(requestId: string) {
  const request = get<{
    id: string;
    inspectbid_id: string | null;
    category: string;
    defect_summary: string;
    city: string | null;
    zip: string | null;
    status: string;
    created_at: string;
  }>("SELECT * FROM inspectbid_requests WHERE id = ?", [requestId]);
  if (!request) return null;
  const recipients = all<{
    id: string;
    provider_id: string;
    status: string;
    amount_cents: number | null;
    message: string | null;
    responded_at: string | null;
    name: string;
  }>(
    `SELECT r.id, r.provider_id, r.status, r.amount_cents, r.message, r.responded_at, u.name
     FROM inspectbid_recipients r JOIN users u ON u.id = r.provider_id
     WHERE r.request_id = ? ORDER BY u.name`,
    [requestId],
  ).map((row) => ({
    id: row.id,
    providerId: row.provider_id,
    name: row.name,
    status: row.status,
    amountCents: row.amount_cents,
    message: row.message,
    respondedAt: row.responded_at,
  }));
  return {
    id: request.id,
    inspectbidId: request.inspectbid_id,
    category: request.category,
    defectSummary: request.defect_summary,
    city: request.city,
    zip: request.zip,
    status: request.status,
    createdAt: request.created_at,
    recipients,
  };
}

export function inspectbidRequestById(id: string) {
  const dto = requestDto(id);
  if (!dto) throw new HttpError(404, "That repair request isn't here.");
  return dto;
}

export function repairQuotesFor(user: UserRow) {
  assertTradePro(user);
  if (user.inspectbid_opt_in !== 1) return [];
  return all<{
    id: string;
    request_id: string;
    token: string;
    status: string;
    amount_cents: number | null;
    message: string | null;
    created_at: string;
    category: string;
    defect_summary: string;
    city: string | null;
    zip: string | null;
  }>(
    `SELECT r.id, r.request_id, r.token, r.status, r.amount_cents, r.message, r.created_at,
            q.category, q.defect_summary, q.city, q.zip
     FROM inspectbid_recipients r
     JOIN inspectbid_requests q ON q.id = r.request_id
     WHERE r.provider_id = ?
     ORDER BY r.created_at DESC`,
    [user.id],
  ).map((row) => {
    const badges = credentialBadges(user);
    const insured = insuredNow(user);
    return {
      id: row.id,
      requestId: row.request_id,
      token: row.token,
      status: row.status,
      amountCents: row.amount_cents,
      message: row.message,
      createdAt: row.created_at,
      category: row.category,
      defectSummary: row.defect_summary,
      city: row.city,
      zip: row.zip,
      vouchedByCircle: vouchedInCircle(user.id),
      licensedAndInsured: badges.licenseVerified && insured,
      licenseVerified: badges.licenseVerified,
      magicUrl: `${publicOrigin()}/inspectbid/respond/${row.token}`,
    };
  });
}

export function repairQuoteByToken(token: string) {
  const row = get<{
    id: string;
    request_id: string;
    provider_id: string;
    token: string;
    status: string;
    amount_cents: number | null;
    message: string | null;
    category: string;
    defect_summary: string;
    city: string | null;
    zip: string | null;
  }>(
    `SELECT r.id, r.request_id, r.provider_id, r.token, r.status, r.amount_cents, r.message,
            q.category, q.defect_summary, q.city, q.zip
     FROM inspectbid_recipients r
     JOIN inspectbid_requests q ON q.id = r.request_id
     WHERE r.token = ?`,
    [token],
  );
  if (!row) throw new HttpError(404, "That repair quote link isn't valid.");
  const user = userById(row.provider_id);
  if (!user || providerIsCareOnly(user.id)) throw new HttpError(404, "That repair quote link isn't valid.");
  const badges = credentialBadges(user);
  const insured = insuredNow(user);
  return {
    id: row.id,
    requestId: row.request_id,
    status: row.status,
    amountCents: row.amount_cents,
    message: row.message,
    category: row.category,
    defectSummary: row.defect_summary,
    city: row.city,
    zip: row.zip,
    providerName: user.name,
    vouchedByCircle: vouchedInCircle(user.id),
    licensedAndInsured: badges.licenseVerified && insured,
    licenseVerified: badges.licenseVerified,
  };
}

export function submitRepairQuote(opts: { token?: string; user?: UserRow; recipientId?: string; amountCents: unknown; message: unknown }) {
  const amount = Number(opts.amountCents);
  if (!Number.isInteger(amount) || amount < 100) throw new HttpError(400, "Enter a quote of at least $1.");
  const message = String(opts.message ?? "").trim().slice(0, 600);
  if (!message) throw new HttpError(400, "Add a short note with the quote.");
  let row: { id: string; provider_id: string; status: string } | undefined;
  if (opts.token) {
    row = get("SELECT id, provider_id, status FROM inspectbid_recipients WHERE token = ?", [opts.token]);
  } else if (opts.user && opts.recipientId) {
    assertTradePro(opts.user);
    row = get("SELECT id, provider_id, status FROM inspectbid_recipients WHERE id = ? AND provider_id = ?", [
      opts.recipientId,
      opts.user.id,
    ]);
  }
  if (!row) throw new HttpError(404, "That repair quote isn't here.");
  if (opts.user && row.provider_id !== opts.user.id) throw new HttpError(403, "That repair quote isn't yours.");
  run(
    `UPDATE inspectbid_recipients SET status = 'quoted', amount_cents = ?, message = ?, responded_at = ? WHERE id = ?`,
    [amount, message, now(), row.id],
  );
  return repairQuoteByToken(
    get<{ token: string }>("SELECT token FROM inspectbid_recipients WHERE id = ?", [row.id])!.token,
  );
}

export function setInspectbidOptIn(user: UserRow, on: boolean) {
  if (on) assertTradePro(user);
  else if (user.role !== "sitter") throw new HttpError(403, "InspectBid tools are for trade and home-service pros.");
  if (providerIsCareOnly(user.id) && on) {
    throw new HttpError(403, "Babysitters do not use license, insurance, or InspectBid tools.");
  }
  run("UPDATE users SET inspectbid_opt_in = ? WHERE id = ?", [on ? 1 : 0, user.id]);
  return userById(user.id)!;
}
