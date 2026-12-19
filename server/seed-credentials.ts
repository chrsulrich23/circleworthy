import { isCareCategory } from "../shared/care.ts";
import { all, get, run } from "./db.ts";
import { registerDemoLicense } from "./dbpr.ts";
import { savePrivateDoc } from "./private-docs.ts";

const TINY_PDF = Buffer.from(
  "%PDF-1.1\n1 0 obj<< /Type /Catalog >>endobj\ntrailer<< /Root 1 0 R >>\n%%EOF\n",
  "utf8",
);

const TRADE_LICENSE: Record<string, { type: string; prefix: string }> = {
  plumbing: { type: "CFC", prefix: "CFC" },
  roofing: { type: "CCC", prefix: "CCC" },
  hvac: { type: "CAC", prefix: "CAC" },
  electrician: { type: "EC", prefix: "EC" },
  pool: { type: "CPC", prefix: "CPC" },
  "home-inspection": { type: "HI", prefix: "HI" },
  "well-service": { type: "SCC", prefix: "SCC" },
  septic: { type: "SCC", prefix: "SCC" },
  handyman: { type: "CRC", prefix: "CRC" },
  painting: { type: "QB", prefix: "QB" },
  lawn: { type: "QB", prefix: "QB" },
  mechanic: { type: "QB", prefix: "QB" },
};

function isoDays(offset: number) {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + offset);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function licenseFor(category: string, index: number) {
  const spec = TRADE_LICENSE[category] ?? { type: "QB", prefix: "QB" };
  const number = `${spec.prefix}${String(1400000 + index).slice(-7)}`;
  return { type: spec.type, number };
}

function ensureDoc(userId: string, kind: "license" | "coi") {
  const column = kind === "license" ? "license_doc_name" : "coi_doc_name";
  const mimeCol = kind === "license" ? "license_doc_mime" : "coi_doc_mime";
  const current = get<{ name: string | null }>(`SELECT ${column} AS name FROM users WHERE id = ?`, [userId]);
  if (current?.name) return current.name;
  const name = savePrivateDoc(TINY_PDF, "application/pdf");
  run(`UPDATE users SET ${column} = ?, ${mimeCol} = 'application/pdf' WHERE id = ?`, [name, userId]);
  return name;
}

export function ensureCredentials() {
  if (!get("SELECT 1 AS ok FROM users WHERE id = 'usr_chris'")) return;

  const named: {
    id: string;
    license: string;
    type: string;
    carrier: string;
    coverage: string;
    expires: string;
    optIn: number;
    verified: number;
  }[] = [
    { id: "usr_helen", license: "CFC1429384", type: "CFC", carrier: "State Farm", coverage: "General Liability", expires: isoDays(220), optIn: 1, verified: 1 },
    { id: "usr_dale", license: "HI481", type: "HI", carrier: "Heritage Insurance", coverage: "Professional Liability", expires: isoDays(180), optIn: 1, verified: 1 },
    { id: "usr_rita", license: "CCC1330891", type: "CCC", carrier: "Travelers", coverage: "General Liability", expires: isoDays(140), optIn: 1, verified: 1 },
    { id: "usr_wes", license: "SCC131150442", type: "SCC", carrier: "Nationwide", coverage: "General Liability", expires: isoDays(160), optIn: 1, verified: 1 },
    { id: "usr_lila", license: "CPC1456721", type: "CPC", carrier: "Next Insurance", coverage: "General Liability", expires: isoDays(90), optIn: 0, verified: 1 },
    { id: "usr_owen", license: "CRC1815520", type: "CRC", carrier: "Next Insurance", coverage: "General Liability", expires: isoDays(18), optIn: 1, verified: 1 },
    { id: "usr_diego", license: "QB51220", type: "QB", carrier: "Next Insurance", coverage: "General Liability", expires: isoDays(200), optIn: 0, verified: 0 },
    { id: "usr_marcus", license: "QB51221", type: "QB", carrier: "Hiscox", coverage: "General Liability", expires: isoDays(75), optIn: 0, verified: 1 },
    { id: "usr_andre", license: "CRC1455001", type: "CRC", carrier: "Progressive", coverage: "General Liability", expires: isoDays(-12), optIn: 0, verified: 1 },
  ];

  for (const row of named) {
    if (!get("SELECT 1 AS ok FROM users WHERE id = ?", [row.id])) continue;
    registerDemoLicense({
      licenseNumber: row.license,
      licenseType: row.type,
      holderName: get<{ name: string }>("SELECT name FROM users WHERE id = ?", [row.id])?.name ?? row.id,
      status: "active",
    });
    run(
      `UPDATE users SET license_number = ?, license_state = 'FL', license_type = ?, license_verified = ?,
        license_status = ?, license_verified_at = ?, insured = ?, insurance_carrier = ?,
        coi_coverage_type = ?, coi_expires_on = ?, inspectbid_opt_in = ?, coi_status = 'approved'
       WHERE id = ?`,
      [
        row.license,
        row.type,
        row.verified,
        row.verified ? "active" : null,
        row.verified ? new Date().toISOString() : null,
        row.expires >= isoDays(0) ? 1 : 0,
        row.carrier,
        row.coverage,
        row.expires,
        row.optIn,
        row.id,
      ],
    );
    if (row.verified) ensureDoc(row.id, "license");
    ensureDoc(row.id, "coi");
    const services = all<{ category: string; profile_json: string }>(
      "SELECT category, profile_json FROM provider_services WHERE user_id = ? AND active = 1",
      [row.id],
    );
    for (const service of services) {
      const profile = JSON.parse(service.profile_json || "{}") as Record<string, unknown>;
      if ("licenseNumber" in profile) {
        profile.licenseNumber = row.license;
        run("UPDATE provider_services SET profile_json = ? WHERE user_id = ? AND category = ?", [
          JSON.stringify(profile),
          row.id,
          service.category,
        ]);
      }
    }
  }

  registerDemoLicense({ licenseNumber: "QB51221", licenseType: "QB", holderName: "Marcus Webb", status: "active" });
  registerDemoLicense({ licenseNumber: "CRC1455001", licenseType: "CRC", holderName: "Andre Pell", status: "active" });

  const pros = all<{ id: string; name: string; category: string }>(
    `SELECT u.id, u.name, ps.category
     FROM users u
     JOIN provider_services ps ON ps.user_id = u.id AND ps.active = 1
     WHERE u.role = 'sitter' AND u.deleted_at IS NULL
     ORDER BY u.id`,
  );
  const seen = new Set<string>();
  let index = 1;
  for (const pro of pros) {
    if (seen.has(pro.id) || isCareCategory(pro.category)) continue;
    seen.add(pro.id);
    if (named.some((row) => row.id === pro.id)) continue;
    const license = licenseFor(pro.category, index);
    index += 1;
    const verified = index % 3 !== 0 ? 1 : 0;
    const optIn = verified && index % 2 === 0 ? 1 : 0;
    const expires = isoDays(60 + (index % 120));
    registerDemoLicense({
      licenseNumber: license.number,
      licenseType: license.type,
      holderName: pro.name,
      status: "active",
    });
    run(
      `UPDATE users SET license_number = COALESCE(license_number, ?), license_state = 'FL', license_type = ?,
        license_verified = ?, license_status = ?, insured = 1, insurance_carrier = COALESCE(insurance_carrier, 'Next Insurance'),
        coi_coverage_type = COALESCE(coi_coverage_type, 'General Liability'), coi_expires_on = COALESCE(coi_expires_on, ?),
        inspectbid_opt_in = ?, coi_status = 'approved'
       WHERE id = ?`,
      [license.number, license.type, verified, verified ? "active" : null, expires, optIn, pro.id],
    );
    if (verified) ensureDoc(pro.id, "license");
    ensureDoc(pro.id, "coi");
  }

  run(
    `UPDATE users SET license_number = NULL, license_state = NULL, license_type = NULL, license_verified = 0,
      license_status = NULL, license_doc_name = NULL, insured = 0, insurance_carrier = NULL,
      coi_coverage_type = NULL, coi_expires_on = NULL, coi_doc_name = NULL, inspectbid_opt_in = 0, coi_status = NULL
     WHERE id IN (
       SELECT u.id FROM users u
       WHERE u.role = 'sitter'
         AND NOT EXISTS (
           SELECT 1 FROM provider_services ps
           WHERE ps.user_id = u.id AND ps.active = 1
             AND ps.category NOT IN ('babysitting', 'dog-sitting', 'house-farm-sitter')
         )
     )`,
  );

  const vouchWhen = new Date().toISOString();
  run(
    `INSERT OR IGNORE INTO vouches (id, club_id, voucher_id, provider_id, body, created_at, price_sentiment)
     VALUES ('vouch_chris_helen', 'club_east', 'usr_chris', 'usr_helen', 'Helen quoted the water heater and fixed the leak the same week.', ?, 'great')`,
    [vouchWhen],
  );
  run(
    `INSERT OR IGNORE INTO vouches (id, club_id, voucher_id, provider_id, body, created_at, price_sentiment)
     VALUES ('vouch_priya_rita_bid', 'club_horse', 'usr_priya', 'usr_rita', 'Rita is the roofer we already trust after the last storm.', ?, 'fair')`,
    [vouchWhen],
  );

  if (!get("SELECT 1 AS ok FROM inspectbid_requests WHERE id = 'ibr_seed_plumb'")) {
    run(
      `INSERT INTO inspectbid_requests (id, inspectbid_id, category, defect_summary, city, zip, status, created_at)
       VALUES ('ibr_seed_plumb', 'IB-1001', 'plumbing', 'Inspection flagged a slow leak at the water heater T&P valve and corrosion on the shutoff.', 'Ocala', '34471', 'open', ?)`,
      [new Date().toISOString()],
    );
  }
  if (!get("SELECT 1 AS ok FROM inspectbid_requests WHERE id = 'ibr_seed_roof'")) {
    run(
      `INSERT INTO inspectbid_requests (id, inspectbid_id, category, defect_summary, city, zip, status, created_at)
       VALUES ('ibr_seed_roof', 'IB-1002', 'roofing', 'Missing shingles on the south slope and lifted flashing at the plumbing vent.', 'Ocala', '34471', 'open', ?)`,
      [new Date().toISOString()],
    );
  }
  const helen = get("SELECT 1 AS ok FROM users WHERE id = 'usr_helen' AND inspectbid_opt_in = 1");
  if (helen && !get("SELECT 1 AS ok FROM inspectbid_recipients WHERE id = 'ibp_helen_plumb'")) {
    run(
      `INSERT INTO inspectbid_recipients (id, request_id, provider_id, token, status, created_at)
       VALUES ('ibp_helen_plumb', 'ibr_seed_plumb', 'usr_helen', 'helen-inspectbid-demo', 'pending', ?)`,
      [new Date().toISOString()],
    );
  }
  const rita = get("SELECT 1 AS ok FROM users WHERE id = 'usr_rita' AND inspectbid_opt_in = 1");
  if (rita && !get("SELECT 1 AS ok FROM inspectbid_recipients WHERE id = 'ibp_rita_roof'")) {
    run(
      `INSERT INTO inspectbid_recipients (id, request_id, provider_id, token, status, created_at)
       VALUES ('ibp_rita_roof', 'ibr_seed_roof', 'usr_rita', 'rita-inspectbid-demo', 'pending', ?)`,
      [new Date().toISOString()],
    );
  }
  const owen = get("SELECT 1 AS ok FROM users WHERE id = 'usr_owen' AND inspectbid_opt_in = 1");
  if (owen && !get("SELECT 1 AS ok FROM inspectbid_recipients WHERE id = 'ibp_owen_hvac'")) {
    run(
      `INSERT OR IGNORE INTO inspectbid_requests (id, inspectbid_id, category, defect_summary, city, zip, status, created_at)
       VALUES ('ibr_seed_hvac', 'IB-1003', 'handyman', 'Inspection noted a loose stair rail and a damaged garage door seal.', 'Ocala', '34471', 'open', ?)`,
      [new Date().toISOString()],
    );
    run(
      `INSERT INTO inspectbid_recipients (id, request_id, provider_id, token, status, created_at)
       VALUES ('ibp_owen_hvac', 'ibr_seed_hvac', 'usr_owen', 'owen-inspectbid-demo', 'pending', ?)`,
      [new Date().toISOString()],
    );
  }
}
