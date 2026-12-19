import { catalog } from "../shared/catalog.ts";
import { demoPassword } from "../shared/demo.ts";
import { all, get, run } from "./db.ts";
import { hashPassword } from "./lib.ts";

const FIRST = [
  "Ava", "Noah", "Mia", "Liam", "Sofia", "Ethan", "Chloe", "Mason", "Isla", "Lucas",
  "Amelia", "Owen", "Harper", "Caleb", "Nora", "Julian", "Elena", "Miles", "Ruby", "Jonah",
  "Layla", "Adrian", "Piper", "Micah", "Quinn", "Sienna", "Theo", "Willa", "Brooks", "Camille",
  "Declan", "Freya", "Gideon", "Hazel", "Ivan", "Jade", "Keaton", "Lila", "Marco", "Nina",
  "Orion", "Paige", "Remy", "Sage", "Talia", "Uma", "Vera", "Wes", "Ximena", "York",
  "Zara", "Bennett", "Clara", "Darius", "Eden", "Felix", "Greta", "Hugo", "Iris", "Joel",
];
const LAST = [
  "Hart", "Nguyen", "Patel", "Brooks", "Coleman", "Diaz", "Ellis", "Foster", "Grant", "Hayes",
  "Ingram", "Jensen", "Keller", "Lopez", "Morris", "Nash", "Ortiz", "Porter", "Quinn", "Reed",
  "Santos", "Turner", "Underwood", "Vargas", "Walsh", "Young", "Zimmer", "Abbott", "Bishop", "Cross",
];

const TRADES = [
  "roofing", "electrician", "plumbing", "hvac", "painting", "landscaping", "pool", "handyman",
  "house-cleaning", "babysitting", "pest-control", "tree-service", "pressure-washing", "fencing",
  "flooring", "garage-door", "appliance-repair", "irrigation", "lawn", "mechanic",
];

const CIRCLES = [
  "club_east",
  "club_horse",
  "club_lawn",
  "club_plumb",
  "club_paint",
  "club_pool",
  "club_handy",
  "club_mech",
  "club_gainesville",
  "club_noble",
  "club_noble_agents",
  "club_gainesville_agents",
];

const SOCIAL = CIRCLES.filter((id) => !id.includes("noble") && !id.includes("agents"));

function ago(days: number) {
  return new Date(Date.now() - days * 86400000).toISOString();
}

function pick<T>(list: T[], index: number) {
  return list[index % list.length];
}

function usedDisplayNames() {
  return new Set(all<{ name: string }>("SELECT name FROM users WHERE deleted_at IS NULL").map((row) => row.name.trim().toLowerCase()));
}

function unusedDisplayName(used: Set<string>, firstIndex: number, lastIndex: number) {
  for (let spin = 0; spin < FIRST.length * LAST.length; spin += 1) {
    const name = `${pick(FIRST, firstIndex + spin)} ${pick(LAST, lastIndex + spin * 7)}`;
    const key = name.toLowerCase();
    if (!used.has(key)) {
      used.add(key);
      return name;
    }
  }
  const fallback = `Neighbor ${used.size + 1}`;
  used.add(fallback.toLowerCase());
  return fallback;
}

/** Scale seed used to wrap first/last names, so two members could share a display name. */
export function uniquifyScaleNames() {
  const rows = all<{ id: string; name: string }>("SELECT id, name FROM users WHERE deleted_at IS NULL ORDER BY id");
  const used = new Set<string>();
  for (const row of rows) {
    const key = row.name.trim().toLowerCase();
    const generated = row.id.startsWith("usr_mem_") || row.id.startsWith("usr_pro_");
    if (!used.has(key)) {
      used.add(key);
      continue;
    }
    if (!generated) continue;
    const next = unusedDisplayName(used, used.size, used.size * 3);
    run("UPDATE users SET name = ? WHERE id = ?", [next, row.id]);
  }
}

function ensureGainesvilleCircle() {
  if (get("SELECT 1 AS ok FROM clubs WHERE id = 'club_gainesville'")) return;
  const owner = get<{ id: string }>("SELECT id FROM users WHERE id = 'usr_chris'")?.id;
  if (!owner) return;
  run(
    `INSERT INTO clubs (id, name, description, category, city, area, created_by, created_at, kind, join_policy, invite_policy, hide_members, color)
     VALUES ('club_gainesville', 'Gainesville',
      'Neighbors and friends around Gainesville. We pass along the sitters, lawn crews, and trades we already trust.',
      'neighborhood', 'Gainesville', 'Gainesville, FL', ?, ?, 'friends', 'auto', 'members', 0, 'sky')`,
    [owner, ago(18)],
  );
}

export function ensureScale() {
  if (!get("SELECT 1 AS ok FROM users WHERE id = 'usr_chris'")) return;
  ensureGainesvilleCircle();
  const passwordHash = hashPassword(demoPassword);
  const takenNames = usedDisplayNames();
  const existingParents = Number(get<{ n: number }>("SELECT COUNT(*) AS n FROM users WHERE role = 'parent' AND deleted_at IS NULL")?.n ?? 0);
  const existingPros = Number(get<{ n: number }>("SELECT COUNT(*) AS n FROM users WHERE role = 'sitter' AND deleted_at IS NULL")?.n ?? 0);
  const needParents = Math.max(0, 120 - existingParents);
  const needPros = Math.max(0, 50 - existingPros);

  for (let index = 0; index < needParents; index += 1) {
    const id = `usr_mem_${String(index + 1).padStart(3, "0")}`;
    if (get("SELECT 1 AS ok FROM users WHERE id = ?", [id])) continue;
    const name = unusedDisplayName(takenNames, index, index * 3 + 1);
    const city = index % 5 === 0 ? "Gainesville" : "Ocala";
    run(
      `INSERT INTO users (
        id, email, password_hash, role, name, phone, address, city, state, zip, household,
        auth_provider, age_confirmed, created_at, last_active_at
      ) VALUES (?, ?, ?, 'parent', ?, ?, ?, ?, 'FL', ?, ?, 'email', 1, ?, ?)`,
      [
        id,
        `member${index + 1}@circles.example`,
        passwordHash,
        name,
        `352-555-${String(1000 + index).slice(-4)}`,
        `${100 + index} Neighborhood Ln`,
        city,
        city === "Gainesville" ? "32601" : "34471",
        index % 2 === 0 ? "Married" : "Single",
        ago(20 + (index % 30)),
        ago(index % 14),
      ],
    );
    const home = pick(SOCIAL, index);
    const extra = pick(SOCIAL, index + 3);
    run(
      "INSERT OR IGNORE INTO club_members (id, club_id, user_id, is_admin, created_at) VALUES (?, ?, ?, 0, ?)",
      [`mem_${id}_${home}`, home, id, ago(12)],
    );
    if (extra !== home && index % 3 !== 0) {
      run(
        "INSERT OR IGNORE INTO club_members (id, club_id, user_id, is_admin, created_at) VALUES (?, ?, ?, 0, ?)",
        [`mem_${id}_${extra}`, extra, id, ago(9)],
      );
    }
    if (index % 11 === 0) {
      run(
        "INSERT OR IGNORE INTO club_members (id, club_id, user_id, is_admin, created_at) VALUES (?, ?, ?, 0, ?)",
        [`mem_${id}_gainesville`, "club_gainesville", id, ago(7)],
      );
    }
  }

  for (let index = 0; index < needPros; index += 1) {
    const id = `usr_pro_${String(index + 1).padStart(3, "0")}`;
    if (get("SELECT 1 AS ok FROM users WHERE id = ?", [id])) continue;
    const trade = pick(TRADES, index);
    const care = trade === "babysitting";
    const name = unusedDisplayName(takenNames, index + 7, index + 11);
    const company = care ? null : `${pick(LAST, index + 5)} ${catalog.find((item) => item.slug === trade)?.name ?? "Services"}`;
    run(
      `INSERT INTO users (
        id, email, password_hash, role, name, phone, city, state, zip, bio, age,
        hourly_rate_cents, cpr_certified, first_aid, own_transportation, ok_with_pets, max_kids,
        verification_status, auth_provider, age_confirmed, company_name, business_name, created_at, last_active_at
      ) VALUES (?, ?, ?, 'sitter', ?, ?, 'Ocala', 'FL', '34471', ?, ?, ?, ?, ?, ?, ?, ?, 'verified', 'email', 1, ?, ?, ?, ?)`,
      [
        id,
        `pro${index + 1}@trades.example`,
        passwordHash,
        name,
        `352-555-${String(2000 + index).slice(-4)}`,
        care
          ? "Weekend sitter for families who already know me through a neighbor."
          : `${catalog.find((item) => item.slug === trade)?.name ?? "Trade"} work for homeowners who want someone a friend already used.`,
        care ? 22 + (index % 10) : 28 + (index % 20),
        care ? 1600 + (index % 5) * 100 : 7500 + (index % 8) * 1500,
        care && index % 2 === 0 ? 1 : 0,
        care && index % 3 === 0 ? 1 : 0,
        care && index % 2 === 1 ? 1 : 0,
        care && index % 4 !== 0 ? 1 : 0,
        care ? 2 + (index % 4) : null,
        company,
        company,
        ago(25),
        ago(index % 10),
      ],
    );
    const profile = care
      ? JSON.stringify({
          cpr: index % 2 === 0,
          firstAid: index % 3 === 0,
          transportation: index % 2 === 1,
          pets: index % 4 !== 0,
          maxKids: 2 + (index % 4),
        })
      : JSON.stringify({ licensed: true });
    run(
      `INSERT OR IGNORE INTO provider_services (id, user_id, category, rate_cents, profile_json, active, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)`,
      [`svc_${id}`, id, trade, care ? 1800 : 12000, profile, ago(20)],
    );
    const circle = pick(SOCIAL, index);
    const voucher = get<{ user_id: string }>(
      "SELECT user_id FROM club_members WHERE club_id = ? ORDER BY created_at LIMIT 1",
      [circle],
    )?.user_id;
    if (!voucher) continue;
    run(
      `INSERT OR IGNORE INTO club_providers (id, club_id, provider_id, added_by, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [`prov_${id}_${circle}`, circle, id, voucher, "A neighbor already used them.", ago(8)],
    );
    if (index % 2 === 0) {
      const second = pick(SOCIAL, index + 2);
      if (second !== circle) {
        run(
          `INSERT OR IGNORE INTO club_providers (id, club_id, provider_id, added_by, note, created_at, shared_from_club_id)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [`prov_${id}_${second}`, second, id, voucher, "Shared from another circle.", ago(5), circle],
        );
      }
    }
    const sentiment = pick(["fair", "great", "high"] as const, index);
    run(
      `INSERT OR IGNORE INTO vouches (id, club_id, voucher_id, provider_id, body, created_at, price_sentiment)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        `vouch_${id}`,
        circle,
        voucher,
        id,
        sentiment === "high" ? "Good work, and the price ran high." : sentiment === "fair" ? "Fair price and they showed up when they said." : "Great work. I would hire them again.",
        ago(4),
        sentiment,
      ],
    );
  }

  uniquifyScaleNames();
  run("UPDATE vouches SET price_sentiment = 'fair' WHERE id = 'vouch_maya_diego' AND (price_sentiment IS NULL OR price_sentiment = '')");
  run("UPDATE vouches SET price_sentiment = 'great' WHERE id = 'vouch_bob_sarah' AND (price_sentiment IS NULL OR price_sentiment = '')");
  run("UPDATE users SET last_active_at = COALESCE(last_active_at, created_at)");

  if (!get("SELECT 1 AS ok FROM home_history WHERE id = 'hist_chris_permit'")) {
    run(
      `INSERT INTO home_history (id, user_id, title, body, kind, permit_number, permit_type, contractor_name, permit_status, happened_on, created_at)
       VALUES ('hist_chris_permit', 'usr_chris', 'Roof permit', 'Kept with the house records after the last inspection.', 'permit', 'OC-2024-1182', 'Roof', 'Navarro Roofing', 'Finaled', '2024-06-12', ?)`,
      [ago(40)],
    );
  }
  run(
    "UPDATE home_history SET contractor_name = COALESCE(contractor_name, 'Navarro Roofing'), permit_status = COALESCE(permit_status, 'Finaled') WHERE id = 'hist_chris_permit'",
  );
  if (!get("SELECT 1 AS ok FROM post_comments WHERE id = 'cmt_bob_painter'")) {
    run(
      `INSERT INTO post_comments (id, post_id, author_id, body, created_at)
       VALUES ('cmt_bob_painter', 'post_unread_east', 'usr_bob', 'Marcus taped our nursery last spring. Happy to share his number in the thread.', ?)`,
      [ago(0.01)],
    );
  }

  const diegoJobs = all<{ id: string }>("SELECT id FROM bookings WHERE provider_id = 'usr_diego' AND status IN ('paid','reviewed','completed')");
  if (diegoJobs.length < 2) {
    const members = all<{ user_id: string }>("SELECT user_id FROM club_members WHERE club_id = 'club_east' AND user_id != 'usr_chris' LIMIT 2");
    members.forEach((member, index) => {
      const id = `book_gap_diego_${index}`;
      if (get("SELECT 1 AS ok FROM bookings WHERE id = ?", [id])) return;
      run(
        `INSERT INTO bookings (
          id, club_id, parent_id, provider_id, kind, status, category, service_date, start_time, end_time,
          kids_count, kids_json, hourly_rate_cents, total_cents, address, parent_phone, parent_name, payment_status, created_at, updated_at
        ) VALUES (?, 'club_east', ?, 'usr_diego', 'direct_request', 'paid', 'lawn', ?, '09:00', '11:00', 0, '[]', ?, ?, '100 Oak St', '352-555-0100', 'Neighbor', 'paid', ?, ?)`,
        [id, member.user_id, ago(8 + index).slice(0, 10), index === 0 ? 4500 : 12000, index === 0 ? 4500 : 12000, ago(8 + index), ago(8 + index)],
      );
    });
  }
}
