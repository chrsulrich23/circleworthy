import type { ServiceArea } from "../shared/area.ts";
import { brand } from "../shared/brand.ts";
import { catalog } from "../shared/catalog.ts";
import { demoAccounts, demoPassword } from "../shared/demo.ts";
import { ensureCircleGroups, syncCatalog } from "./catalog.ts";
import { ensureCredentials } from "./seed-credentials.ts";
import { ensureScale } from "./seed-scale.ts";
import { all, clearAllTables, get, run, transaction } from "./db.ts";
import { backfillUserNames } from "./db.ts";
import { hashPassword, notify } from "./lib.ts";

function isoDays(offset: number) {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + offset);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function ago(days: number) {
  return new Date(Date.now() - days * 86400000).toISOString();
}

function ahead(days: number) {
  return new Date(Date.now() + days * 86400000).toISOString();
}

type Extra = {
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  zip?: string;
  household?: string;
  bio?: string;
  age?: number;
  hourly?: number;
  cpr?: number;
  aid?: number;
  car?: number;
  pets?: number;
  maxKids?: number;
  verification?: string;
  provider?: string;
};

const extras: Record<string, Extra> = {
  usr_chris: {
    phone: "352-207-0949",
    address: "731 SE 46th Court",
    city: "Ocala",
    state: "FL",
    zip: "34471",
    household: "Single",
  },
  usr_bob: {
    phone: "352-690-5432",
    address: "1842 SE 31st Street",
    city: "Ocala",
    state: "FL",
    zip: "34471",
    household: "Married",
  },
  usr_maya: {
    phone: "352-555-0148",
    address: "902 NE 8th Avenue",
    city: "Ocala",
    state: "FL",
    zip: "34470",
    household: "Single",
    provider: "google",
  },
  usr_priya: {
    phone: "352-555-0172",
    address: "4100 W Silver Springs Blvd",
    city: "Ocala",
    state: "FL",
    zip: "34475",
    household: "Married",
  },
  usr_sarah: {
    phone: "352-450-6394",
    city: "Ocala",
    state: "FL",
    age: 24,
    hourly: 1800,
    cpr: 1,
    aid: 1,
    car: 1,
    pets: 1,
    maxKids: 4,
    verification: "verified",
    bio: "Student at the College of Central Florida and a longtime sitter for families in east Ocala. I cook a simple dinner, keep the bedtime routine, and text when the kids are down.",
  },
  usr_jess: {
    phone: "352-555-0166",
    city: "Ocala",
    state: "FL",
    age: 21,
    hourly: 1500,
    cpr: 1,
    pets: 1,
    maxKids: 3,
    verification: "pending",
    bio: "Patient with toddlers and happy to do bedtime stories. I don't have a car, so I need a ride or a house I can bike to in town.",
  },
  usr_nicole: {
    phone: "352-555-0190",
    city: "Ocala",
    state: "FL",
    age: 19,
    hourly: 1400,
    maxKids: 2,
    verification: "none",
    bio: "Available most Saturdays. I'm more comfortable with older kids who can entertain themselves.",
  },
  usr_aiden: {
    phone: "352-555-0114",
    city: "Ocala",
    state: "FL",
    age: 27,
    hourly: 2000,
    cpr: 1,
    aid: 1,
    car: 1,
    pets: 1,
    maxKids: 5,
    verification: "pending",
    bio: "Weekend sitter and camp counselor. Fine with bigger groups, homework, and dogs.",
  },
  usr_ana: {
    phone: "352-555-0133",
    address: "2205 SE 17th Street",
    city: "Ocala",
    state: "FL",
    zip: "34471",
    household: "Married",
  },
  usr_diego: {
    phone: "352-555-0181",
    city: "Ocala",
    state: "FL",
    age: 34,
    hourly: 4500,
    verification: "verified",
    bio: "I mow the same east-side streets every week. I bring the mower, the trimmer, and I text when I'm leaving your gate.",
  },
  usr_helen: {
    phone: "352-555-0120",
    city: "Ocala",
    state: "FL",
    age: 41,
    hourly: 9500,
    verification: "verified",
    bio: "Licensed plumber. Leaks, disposals, and water heaters. I quote before I open a wall.",
  },
  usr_marcus: {
    phone: "352-555-0144",
    city: "Ocala",
    state: "FL",
    age: 38,
    hourly: 6500,
    verification: "pending",
    bio: "Interior painter. I tape, I don't rush the dry time, and I leave the floors cleaner than I found them.",
  },
  usr_lila: {
    phone: "352-555-0161",
    city: "Ocala",
    state: "FL",
    age: 29,
    hourly: 3500,
    verification: "verified",
    bio: "Weekly pool cleans and openings. I bring the chemicals and leave the chemistry numbers on the gate.",
  },
  usr_owen: {
    phone: "352-555-0199",
    city: "Ocala",
    state: "FL",
    age: 45,
    hourly: 5500,
    verification: "none",
    bio: "Mounts, doors, furniture, and the drywall patch you've been staring at. I bring the tools.",
  },
  usr_rosa: {
    phone: "352-555-0107",
    city: "Ocala",
    state: "FL",
    age: 36,
    hourly: 8500,
    verification: "verified",
    bio: "Mobile mechanic. Brakes, oil, and the no-start that happens on a Sunday. I come to the driveway.",
  },
  usr_lauren_hale: {
    phone: "352-555-0177",
    address: "400 SE 3rd Avenue",
    city: "Ocala",
    state: "FL",
    zip: "34471",
  },
  usr_lauren: {
    phone: "352-555-0188",
    address: "1200 SE 17th Street",
    city: "Ocala",
    state: "FL",
    zip: "34471",
    age: 26,
    hourly: 2200,
    cpr: 1,
    aid: 1,
    car: 1,
    pets: 1,
    maxKids: 3,
    verification: "verified",
    bio: "Nurse tech at AdventHealth Ocala. Evenings only. I teach CPR, so medical needs don't rattle me.",
  },
  usr_holly: {
    phone: "352-555-0142",
    city: "Ocala",
    state: "FL",
  },
  usr_wes: {
    phone: "352-555-0155",
    city: "Ocala",
    state: "FL",
  },
  usr_rita: {
    phone: "352-555-0168",
    city: "Ocala",
    state: "FL",
  },
  usr_dale: {
    phone: "352-555-0174",
    city: "Ocala",
    state: "FL",
  },
  usr_admin: {
    phone: "352-555-0100",
  },
};

const children = [
  ["child_jonny", "usr_chris", "Jonny", 8, "Peanuts", "", "EpiPen is in the kitchen drawer. He knows not to share snacks.", "20:00", "boy"],
  ["child_caroline", "usr_chris", "Caroline", 12, "", "", "Can help with the younger two and reads before bed.", "21:00", "girl"],
  ["child_mikey", "usr_chris", "Mikey", 6, "", "", "Needs a night light.", "20:00", "boy"],
  ["child_emma", "usr_bob", "Emma", 5, "Dairy", "", "Cheese is fine. Milk is not.", "20:00", "girl"],
  ["child_lucas", "usr_bob", "Lucas", 3, "", "", "Still in a crib.", "19:30", "boy"],
  ["child_sofia", "usr_maya", "Sofia", 7, "", "Children's Claritin as needed", "Give Claritin only if her eyes get itchy. The bottle is labeled.", "20:30", "girl"],
  ["child_arjun", "usr_priya", "Arjun", 9, "", "", "Reads before bed and can help with his sister.", "21:00", "boy"],
  ["child_diya", "usr_priya", "Diya", 4, "Peanuts", "", "No shared snacks.", "20:00", "girl"],
] as const;

function kidSnapshot(ids: string[]) {
  return JSON.stringify(
    children
      .filter((child) => ids.includes(child[0]))
      .map((child) => ({
        id: child[0],
        name: child[2],
        age: child[3],
        allergies: child[4],
        medications: child[5],
        notes: child[6],
        bedtime: child[7],
        gender: child[8],
      })),
  );
}

function addBooking(row: {
  id: string;
  club: string | null;
  parent: string;
  parentName: string;
  phone: string;
  address: string;
  provider: string | null;
  kind: string;
  status: string;
  day: number;
  start: string;
  end: string;
  home: string;
  kids: string[];
  count?: number;
  requirements: string;
  instructions: string;
  hourly: number;
  hours: number;
  fee?: number;
  payout?: number;
  payProvider?: string;
  payId?: string;
  payStatus?: string;
  createdDaysAgo: number;
  category?: string;
  details?: string;
}) {
  const total = row.hourly * row.hours;
  const created = ago(row.createdDaysAgo);
  run(
    `INSERT INTO bookings (
      id, club_id, category, parent_id, provider_id, kind, status,
      service_date, start_time, end_time, home_by, kids_count, kids_json,
      requirements, instructions, hourly_rate_cents, total_cents,
      address, parent_phone, parent_name, platform_fee_cents, provider_payout_cents,
      payment_provider, payment_intent_id, payment_status, details_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      row.id,
      row.club,
      row.category ?? brand.firstCategory,
      row.parent,
      row.provider,
      row.kind,
      row.status,
      isoDays(row.day),
      row.start,
      row.end,
      row.home,
      row.count ?? row.kids.length,
      kidSnapshot(row.kids),
      row.requirements,
      row.instructions,
      row.hourly,
      total,
      row.address,
      row.phone,
      row.parentName,
      row.fee ?? null,
      row.payout ?? null,
      row.payProvider ?? null,
      row.payId ?? null,
      row.payStatus ?? "unpaid",
      row.details ?? "{}",
      created,
      created,
    ],
  );
}

function ensureNobleNetwork() {
  if (!get("SELECT 1 AS ok FROM users WHERE id = 'usr_chris'")) return;
  run(
    `UPDATE users SET brokerage = 'Hale Realty', license_text = 'BK308221',
      phone = COALESCE(phone, '352-555-0177'),
      address = COALESCE(address, '400 SE 3rd Avenue'),
      city = COALESCE(city, 'Ocala'), state = COALESCE(state, 'FL'), zip = COALESCE(zip, '34471')
     WHERE id = 'usr_lauren_hale'`,
  );
  const ts = ago(8);
  if (!get("SELECT 1 AS ok FROM users WHERE id = 'usr_lauren_hale'")) {
    run(
      `INSERT INTO users (
        id, email, password_hash, role, name, phone, address, city, state, zip,
        brokerage, license_text, auth_provider, age_confirmed, created_at
      ) VALUES (?, ?, ?, 'parent', 'Lauren Hale', '352-555-0177', '400 SE 3rd Avenue', 'Ocala', 'FL', '34471', 'Hale Realty', 'BK308221', 'email', 0, ?)`,
      ["usr_lauren_hale", "lauren@ocala.example", hashPassword(demoPassword), ts],
    );
  }
  if (!get("SELECT 1 AS ok FROM clubs WHERE id = 'club_noble'")) {
    run(
      `INSERT INTO clubs (id, name, description, category, city, created_by, created_at, kind, join_policy, invite_policy, business_name, hide_members)
       VALUES ('club_noble', 'Noble Home Inspections Network',
        'Customers from Noble Home Inspections. The pros we trust for the repairs on the report.',
        'business', 'Ocala', 'usr_chris', ?, 'business', 'auto', 'owners', 'Noble Home Inspections', 1)`,
      [ts],
    );
  }
  run(
    `UPDATE clubs SET kind = 'business', join_policy = 'auto', invite_policy = 'owners', business_name = 'Noble Home Inspections', category = 'business'
     WHERE id = 'club_noble'`,
  );
  const members: [string, string, string, number, string | null][] = [
    ["mem_chris_noble", "club_noble", "usr_chris", 1, null],
    ["mem_maya_noble", "club_noble", "usr_maya", 0, null],
  ];
  for (const member of members) {
    run(
      "INSERT OR IGNORE INTO club_members (id, club_id, user_id, is_admin, referrer_id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      [...member, ts],
    );
  }
  const pros: [string, string, string][] = [
    ["prov_helen_noble", "usr_helen", "Leak and water-heater calls after an inspection."],
    ["prov_marcus_noble", "usr_marcus", "Interior paint when the report calls for it."],
    ["prov_owen_noble", "usr_owen", "The small repairs on the report."],
  ];
  for (const pro of pros) {
    run(
      "INSERT OR IGNORE INTO club_providers (id, club_id, provider_id, added_by, note, created_at) VALUES (?, 'club_noble', ?, 'usr_chris', ?, ?)",
      [pro[0], pro[1], pro[2], ts],
    );
  }
  if (!get("SELECT 1 AS ok FROM clubs WHERE id = 'club_noble_agents'")) {
    run(
      `INSERT INTO clubs (id, name, description, category, city, created_by, created_at, kind, join_policy, invite_policy, business_name, parent_club_id, hide_members)
       VALUES ('club_noble_agents', 'Noble Agent Partners',
        'Real estate agents who share Noble''s trusted pros with their clients.',
        'business', 'Ocala', 'usr_chris', ?, 'agents', 'auto', 'owners', 'Noble Home Inspections', 'club_noble', 1)`,
      [ts],
    );
  }
  run(
    `UPDATE clubs SET kind = 'agents', parent_club_id = 'club_noble', join_policy = 'auto', invite_policy = 'owners',
      business_name = 'Noble Home Inspections', category = 'business' WHERE id = 'club_noble_agents'`,
  );
  run(
    "INSERT OR IGNORE INTO club_members (id, club_id, user_id, is_admin, created_at) VALUES ('mem_chris_noble_agents', 'club_noble_agents', 'usr_chris', 1, ?)",
    [ts],
  );
  run(
    "INSERT OR IGNORE INTO club_members (id, club_id, user_id, is_admin, created_at) VALUES ('mem_lauren_noble_agents', 'club_noble_agents', 'usr_lauren_hale', 0, ?)",
    [ts],
  );
  if (!get("SELECT 1 AS ok FROM invites WHERE token = 'noble-customers'")) {
    run(
      `INSERT INTO invites (id, club_id, token, code, intended_role, created_by, created_at, expires_at)
       VALUES ('inv_noble', 'club_noble', 'noble-customers', 'NOBLE', 'parent', 'usr_chris', ?, ?)`,
      [ts, ahead(365)],
    );
  }
}

export function resetDemo() {
  clearAllTables();
  seed();
}

export function seed() {
  ensureCircleGroups();
  const existing = get<{ n: number }>("SELECT COUNT(*) AS n FROM users");
  if (!existing || Number(existing.n) === 0) {
  const passwordHash = hashPassword(demoPassword);

  transaction(() => {
    for (const item of catalog) {
      run("INSERT INTO service_categories (slug, name, active, sort_order) VALUES (?, ?, 0, ?)", [item.slug, item.name, item.sort]);
    }

    for (const account of demoAccounts) {
      const extra = extras[account.id] ?? {};
      run(
        `INSERT INTO users (
          id, email, password_hash, role, name, phone, address, city, state, zip, household,
          bio, age, hourly_rate_cents, cpr_certified, first_aid, own_transportation, ok_with_pets,
          max_kids, verification_status, auth_provider, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          account.id,
          account.email,
          passwordHash,
          account.role,
          account.name,
          extra.phone ?? null,
          extra.address ?? null,
          extra.city ?? null,
          extra.state ?? null,
          extra.zip ?? null,
          extra.household ?? null,
          extra.bio ?? null,
          extra.age ?? null,
          extra.hourly ?? null,
          extra.cpr ?? 0,
          extra.aid ?? 0,
          extra.car ?? 0,
          extra.pets ?? 0,
          extra.maxKids ?? null,
          extra.verification ?? "none",
          extra.provider ?? "email",
          ago(40),
        ],
      );
    }

    for (const child of children) {
      run(
        `INSERT INTO children (id, parent_id, name, age, allergies, medications, notes, bedtime, gender)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [...child],
      );
    }

    run(
      `INSERT INTO clubs (id, name, description, category, city, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        "club_east",
        "Ocala East Neighbors",
        "Families east of downtown. We text each other when we find a sitter, a lawn crew, or a handyman worth sharing.",
        "neighborhood",
        "Ocala",
        "usr_chris",
        ago(30),
      ],
    );
    run(
      `INSERT INTO clubs (id, name, description, category, city, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        "club_horse",
        "Horse Country Friends",
        "Friends out toward the farms. Weekend sitters, and whoever else has earned a recommendation.",
        "friends",
        "Ocala",
        "usr_priya",
        ago(20),
      ],
    );

    const members: [string, string, string, number][] = [
      ["mem_chris_east", "club_east", "usr_chris", 1],
      ["mem_bob_east", "club_east", "usr_bob", 0],
      ["mem_maya_east", "club_east", "usr_maya", 0],
      ["mem_priya_east", "club_east", "usr_priya", 0],
      ["mem_priya_horse", "club_horse", "usr_priya", 1],
      ["mem_chris_horse", "club_horse", "usr_chris", 0],
    ];
    for (const member of members) {
      run("INSERT INTO club_members (id, club_id, user_id, is_admin, created_at) VALUES (?, ?, ?, ?, ?)", [
        ...member,
        ago(25),
      ]);
    }

    const providers: [string, string, string, string, string][] = [
      ["prov_sarah_east", "club_east", "usr_sarah", "usr_chris", "Best with peanut allergies. The kids ask for her."],
      ["prov_jess_east", "club_east", "usr_jess", "usr_maya", "Great bedtime energy. Needs a ride after 9."],
      ["prov_nicole_east", "club_east", "usr_nicole", "usr_bob", "Fine for a short Saturday. Not our first call for the toddler."],
      ["prov_sarah_horse", "club_horse", "usr_sarah", "usr_chris", "Shared from the neighbors east of downtown. The kids ask for her."],
      ["prov_aiden_horse", "club_horse", "usr_aiden", "usr_priya", "Good when all the cousins are over."],
    ];
    for (const provider of providers) {
      run(
        "INSERT INTO club_providers (id, club_id, provider_id, added_by, note, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        [...provider, ago(18)],
      );
    }
    run("UPDATE club_providers SET shared_from_club_id = 'club_east' WHERE id = 'prov_sarah_horse'");

    const blocks: [string, string, number, string, string][] = [
      ["av_sarah_fri", "usr_sarah", 5, "16:00", "23:00"],
      ["av_sarah_sat", "usr_sarah", 6, "09:00", "23:00"],
      ["av_sarah_sun", "usr_sarah", 0, "12:00", "20:00"],
      ["av_jess_thu", "usr_jess", 4, "16:00", "21:00"],
      ["av_jess_fri", "usr_jess", 5, "16:00", "21:00"],
      ["av_jess_sat", "usr_jess", 6, "12:00", "21:00"],
      ["av_nicole_sat", "usr_nicole", 6, "10:00", "18:00"],
      ["av_aiden_fri", "usr_aiden", 5, "15:00", "22:00"],
      ["av_aiden_sat", "usr_aiden", 6, "09:00", "22:00"],
      ["av_aiden_sun", "usr_aiden", 0, "09:00", "18:00"],
      ["av_lauren_mon", "usr_lauren", 1, "17:00", "22:00"],
      ["av_lauren_tue", "usr_lauren", 2, "17:00", "22:00"],
      ["av_lauren_wed", "usr_lauren", 3, "17:00", "22:00"],
      ["av_lauren_thu", "usr_lauren", 4, "17:00", "22:00"],
    ];
    for (const block of blocks) {
      run("INSERT INTO availability (id, provider_id, day_of_week, start_time, end_time) VALUES (?, ?, ?, ?, ?)", [
        ...block,
      ]);
    }

    run("INSERT INTO posts (id, club_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)", [
      "post_maya",
      "club_east",
      "usr_maya",
      "Sarah watched the kids Saturday and was amazing! Jonny asked if she can come back next weekend.",
      ago(2),
    ]);
    run("INSERT INTO posts (id, club_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)", [
      "post_chris",
      "club_east",
      "usr_chris",
      "Diego fixed our irrigation and trimmed the palms — super fair price. Sharing him here if anyone needs a lawn person.",
      ago(1),
    ]);
    run("INSERT INTO posts (id, club_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)", [
      "post_bob",
      "club_east",
      "usr_bob",
      "Anyone have a sitter for Emma's birthday on the 18th? We may need two. Drop a name if your person has a friend they trust.",
      ago(0.1),
    ]);
    run("INSERT INTO posts (id, club_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)", [
      "post_priya",
      "club_horse",
      "usr_priya",
      "Farm dinner next Sunday. Aiden is usually free, but if he's booked, who else do we like with dogs in the house?",
      ago(0.4),
    ]);
    run("INSERT INTO posts (id, club_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)", [
      "post_chris_horse",
      "club_horse",
      "usr_chris",
      "I can bring Sarah's schedule over. She is already comfortable with our kids.",
      ago(3),
    ]);

    run(
      `INSERT INTO invites (id, club_id, token, invited_name, intended_role, created_by, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ["inv_east_parent", "club_east", "ocala-east-parents", null, "parent", "usr_chris", ago(10), ahead(365)],
    );
    run(
      `INSERT INTO invites (id, club_id, token, invited_name, intended_role, created_by, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ["inv_east_sitter", "club_east", "ocala-east-sitters", null, "sitter", "usr_chris", ago(10), ahead(365)],
    );

    addBooking({
      id: "book_sarah_bob",
      club: "club_east",
      parent: "usr_bob",
      parentName: "Bob Smith",
      phone: "352-690-5432",
      address: "1842 SE 31st Street, Ocala, FL 34471",
      provider: "usr_sarah",
      kind: "direct_request",
      status: "reviewed",
      day: -10,
      start: "17:00",
      end: "22:00",
      home: "22:00",
      kids: ["child_emma", "child_lucas"],
      requirements: "Bedtime at 8 and 7:30. No dairy for Emma.",
      instructions: "Pizza money is on the counter. We'll be at a friend's on SE 24th. Text if Lucas won't settle.",
      hourly: 1800,
      hours: 5,
      fee: 900,
      payout: 8100,
      payProvider: "mock",
      payId: "mock_seed_bob",
      payStatus: "paid",
      createdDaysAgo: 14,
    });
    addBooking({
      id: "book_sarah_chris",
      club: "club_east",
      parent: "usr_chris",
      parentName: "Chris Ulrich",
      phone: "352-207-0949",
      address: "731 SE 46th Court, Ocala, FL 34471",
      provider: "usr_sarah",
      kind: "direct_request",
      status: "confirmed",
      day: 2,
      start: "17:00",
      end: "22:00",
      home: "22:00",
      kids: ["child_jonny", "child_caroline", "child_mikey"],
      requirements: "Peanut-free kitchen. Caroline can read to Mikey.",
      instructions:
        "No TV after 7. Dinner at 6 is in the fridge — lasagna, one portion each. We are at Outback Steakhouse on SW 19th Avenue Road and will be home at 10.",
      hourly: 1800,
      hours: 5,
      createdDaysAgo: 1,
    });
    addBooking({
      id: "book_open_maya",
      club: "club_east",
      parent: "usr_maya",
      parentName: "Maya Alvarez",
      phone: "352-555-0148",
      address: "902 NE 8th Avenue, Ocala, FL 34470",
      provider: null,
      kind: "open_post",
      status: "requested",
      day: 4,
      start: "18:00",
      end: "23:00",
      home: "23:00",
      kids: ["child_sofia"],
      requirements: "CPR preferred. Sofia can do her own shower.",
      instructions: "Claritin only if her allergies flare. We'll be downtown and home by 11.",
      hourly: 2000,
      hours: 5,
      createdDaysAgo: 0.3,
    });
    addBooking({
      id: "book_open_bob",
      club: "club_east",
      parent: "usr_bob",
      parentName: "Bob Smith",
      phone: "352-690-5432",
      address: "1842 SE 31st Street, Ocala, FL 34471",
      provider: null,
      kind: "open_post",
      status: "requested",
      day: 6,
      start: "12:00",
      end: "16:00",
      home: "16:00",
      kids: ["child_emma", "child_lucas"],
      requirements: "Short afternoon. Lucas still naps.",
      instructions: "Nap at 1. The dairy-free snack is in the bin labeled Emma.",
      hourly: 1600,
      hours: 4,
      createdDaysAgo: 0.5,
    });
    addBooking({
      id: "book_aiden_priya",
      club: "club_horse",
      parent: "usr_priya",
      parentName: "Priya Patel",
      phone: "352-555-0172",
      address: "4100 W Silver Springs Blvd, Ocala, FL 34475",
      provider: "usr_aiden",
      kind: "direct_request",
      status: "requested",
      day: 3,
      start: "10:00",
      end: "14:00",
      home: "14:00",
      kids: ["child_arjun", "child_diya"],
      requirements: "Dogs will be in the yard. Cousins might stop by.",
      instructions: "Arjun can help with Diya. No peanuts in the pantry on the left.",
      hourly: 2000,
      hours: 4,
      createdDaysAgo: 0.2,
    });
    addBooking({
      id: "book_jess_now",
      club: "club_east",
      parent: "usr_bob",
      parentName: "Bob Smith",
      phone: "352-690-5432",
      address: "1842 SE 31st Street, Ocala, FL 34471",
      provider: "usr_jess",
      kind: "direct_request",
      status: "in_progress",
      day: 0,
      start: "15:00",
      end: "21:00",
      home: "21:00",
      kids: ["child_emma", "child_lucas"],
      requirements: "Toddler bedtime help.",
      instructions: "Lucas is in the crib by 7:30. Emma can have a show until 8. Dairy-free ice cream is in the freezer.",
      hourly: 1500,
      hours: 6,
      createdDaysAgo: 2,
    });
    addBooking({
      id: "book_nicole_maya",
      club: "club_east",
      parent: "usr_maya",
      parentName: "Maya Alvarez",
      phone: "352-555-0148",
      address: "902 NE 8th Avenue, Ocala, FL 34470",
      provider: "usr_nicole",
      kind: "direct_request",
      status: "completed",
      day: -3,
      start: "18:00",
      end: "21:00",
      home: "21:00",
      kids: ["child_sofia"],
      requirements: "Short evening with an older kid.",
      instructions: "Sofia can choose a movie. Home by 9.",
      hourly: 1400,
      hours: 3,
      createdDaysAgo: 5,
    });
    addBooking({
      id: "book_jess_chris",
      club: "club_east",
      parent: "usr_chris",
      parentName: "Chris Ulrich",
      phone: "352-207-0949",
      address: "731 SE 46th Court, Ocala, FL 34471",
      provider: "usr_jess",
      kind: "direct_request",
      status: "paid",
      day: -6,
      start: "18:00",
      end: "22:00",
      home: "22:00",
      kids: ["child_jonny", "child_mikey"],
      requirements: "Two boys. Peanut allergy for Jonny.",
      instructions: "EpiPen in the kitchen drawer. Bedtime 8. We were at a work dinner.",
      hourly: 1500,
      hours: 4,
      fee: 600,
      payout: 5400,
      payProvider: "mock",
      payId: "mock_seed_chris",
      payStatus: "paid",
      createdDaysAgo: 8,
    });
    addBooking({
      id: "book_nicole_declined",
      club: "club_east",
      parent: "usr_priya",
      parentName: "Priya Patel",
      phone: "352-555-0172",
      address: "4100 W Silver Springs Blvd, Ocala, FL 34475",
      provider: "usr_nicole",
      kind: "direct_request",
      status: "declined",
      day: -1,
      start: "16:00",
      end: "19:00",
      home: "19:00",
      kids: ["child_diya"],
      requirements: "Short evening.",
      instructions: "Diya cannot have peanuts.",
      hourly: 1400,
      hours: 3,
      createdDaysAgo: 4,
    });

    run(
      `INSERT INTO reviews (id, booking_id, author_id, subject_id, stars, body, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        "rev_bob_sarah",
        "book_sarah_bob",
        "usr_bob",
        "usr_sarah",
        5,
        "Excellent with kids, showed on time. The kids love her.",
        ago(9),
      ],
    );
    run(
      `INSERT INTO reviews (id, booking_id, author_id, subject_id, stars, body, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        "rev_sarah_bob",
        "book_sarah_bob",
        "usr_sarah",
        "usr_bob",
        5,
        "Clear notes, kids were fed, and Bob was home when he said he would be.",
        ago(9),
      ],
    );

    notify("usr_chris", "Sarah Bennett is confirmed. The job sheet is ready.", "/bookings/book_sarah_chris");
    notify("usr_chris", "Jess's visit is paid and waiting on your review.", "/bookings/book_jess_chris");
    notify("usr_chris", "Bob asked the neighbors for a birthday sitter.", "/clubs/club_east");
    notify("usr_sarah", "Maya Alvarez posted an open job for Saturday evening.", "/bookings/book_open_maya");
    notify("usr_sarah", `You're on ${brand.name}. Ocala families can book the hours you publish.`, "/availability");
    notify("usr_aiden", "Priya Patel requested Sunday morning. Accept or decline on the job.", "/bookings/book_aiden_priya");
    notify("usr_maya", "Nicole's visit is finished. You can pay from the job sheet.", "/bookings/book_nicole_maya");

    run("UPDATE users SET age_confirmed = 1 WHERE role = 'sitter'");

    const babysittingProfiles: [string, string][] = [
      ["usr_sarah", JSON.stringify({ cpr: true, firstAid: true, transportation: true, pets: true, maxKids: 4 })],
      ["usr_jess", JSON.stringify({ cpr: true, firstAid: false, transportation: false, pets: true, maxKids: 3 })],
      ["usr_nicole", JSON.stringify({ cpr: false, firstAid: false, transportation: false, pets: false, maxKids: 2 })],
      ["usr_aiden", JSON.stringify({ cpr: true, firstAid: true, transportation: true, pets: false, maxKids: 6 })],
      ["usr_lauren", JSON.stringify({ cpr: true, firstAid: true, transportation: true, pets: true, maxKids: 3 })],
    ];
    for (const [providerId, profile] of babysittingProfiles) {
      const extra = extras[providerId] ?? {};
      run(
        `INSERT INTO provider_services (id, user_id, category, rate_cents, profile_json, active, created_at)
         VALUES (?, ?, 'babysitting', ?, ?, 1, ?)`,
        [`svc_${providerId}`, providerId, extra.hourly ?? null, profile, ago(20)],
      );
    }

    const trades: {
      id: string;
      name: string;
      group: string;
      service: string;
      description: string;
      provider: string;
      rate: number;
      profile: Record<string, string | number | boolean>;
      note: string;
    }[] = [
      {
        id: "club_lawn",
        name: "Trinity Soccer Parents",
        group: "school",
        service: "lawn",
        description: "Parents from the Trinity soccer sidelines. We pass along sitters, lawn crews, pool techs, and handymen who have shown up for our kids.",
        provider: "usr_diego",
        rate: 4500,
        profile: { equipment: true, commercialInsurance: true, maxLotSqft: 20000 },
        note: "Diego already mows three houses on this street.",
      },
      {
        id: "club_plumb",
        name: "Silver Springs Neighbors",
        group: "neighborhood",
        service: "plumbing",
        description: "Neighbors around Silver Springs. The group chat for a leak, a lawn, or anyone we'd call again.",
        provider: "usr_helen",
        rate: 9500,
        profile: { licensed: true, licenseNumber: "CFC1429384", emergency: true },
        note: "Helen fixed Maya's kitchen leak last spring.",
      },
      {
        id: "club_paint",
        name: "College Park Families",
        group: "friends",
        service: "painting",
        description: "Families in College Park. Painters, sitters, and the other people we already love.",
        provider: "usr_marcus",
        rate: 6500,
        profile: { interior: true, exterior: false, insured: true },
        note: "Marcus painted Priya's hallway.",
      },
      {
        id: "club_pool",
        name: "Oak Run Friends & Family",
        group: "friends",
        service: "pool",
        description: "Friends and family in Oak Run. Pool techs, sitters, and whoever else has earned a shout-out.",
        provider: "usr_lila",
        rate: 8500,
        profile: { certified: true, chemicals: true },
        note: "Lila does the weekly on Thursday.",
      },
      {
        id: "club_handy",
        name: "St. Mark's Community",
        group: "church",
        service: "handyman",
        description: "People from St. Mark's. Handymen, sitters, and the helpers our group already trusts.",
        provider: "usr_owen",
        rate: 5500,
        profile: { insured: false, tools: true },
        note: "Owen hung the TV at Bob's.",
      },
      {
        id: "club_mech",
        name: "Belleview Neighbors",
        group: "neighborhood",
        service: "mechanic",
        description: "Neighbors in Belleview. Mechanics, sitters, and the other pros we tell each other about.",
        provider: "usr_rosa",
        rate: 8500,
        profile: { mobile: true, ase: true },
        note: "Rosa replaced the brakes on Ana's Honda.",
      },
    ];

    for (const trade of trades) {
      run("INSERT INTO clubs (id, name, description, category, city, created_by, created_at) VALUES (?, ?, ?, ?, 'Ocala', 'usr_ana', ?)", [
        trade.id,
        trade.name,
        trade.description,
        trade.group,
        ago(12),
      ]);
      run("INSERT INTO club_members (id, club_id, user_id, is_admin, created_at) VALUES (?, ?, 'usr_ana', 1, ?)", [
        `mem_ana_${trade.service}`,
        trade.id,
        ago(12),
      ]);
      run("INSERT INTO club_providers (id, club_id, provider_id, added_by, note, created_at) VALUES (?, ?, ?, 'usr_ana', ?, ?)", [
        `prov_${trade.service}`,
        trade.id,
        trade.provider,
        trade.note,
        ago(12),
      ]);
      run(
        `INSERT INTO provider_services (id, user_id, category, rate_cents, profile_json, active, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)`,
        [`svc_${trade.provider}`, trade.provider, trade.service, trade.rate, JSON.stringify(trade.profile), ago(12)],
      );
      run("UPDATE users SET stripe_account_id = ? WHERE id = ? AND stripe_account_id IS NULL", [
        `acct_mock_${trade.provider.replace("usr_", "")}`,
        trade.provider,
      ]);
    }

    addBooking({
      id: "book_lawn_ana",
      club: "club_lawn",
      category: "lawn",
      parent: "usr_ana",
      parentName: "Ana Ruiz",
      phone: "352-555-0133",
      address: "2205 SE 17th Street, Ocala, FL 34471",
      provider: "usr_diego",
      kind: "direct_request",
      status: "confirmed",
      day: 3,
      start: "09:00",
      end: "10:00",
      home: "10:00",
      kids: [],
      requirements: "Front and back, bag the clippings.",
      instructions: "Gate code is on the job sheet.",
      hourly: 4500,
      hours: 1,
      details: JSON.stringify({ lotSqft: 8000, terrain: "Flat", clippings: "Bag" }),
      createdDaysAgo: 2,
    });
    addBooking({
      id: "book_plumb_ana",
      club: "club_plumb",
      category: "plumbing",
      parent: "usr_ana",
      parentName: "Ana Ruiz",
      phone: "352-555-0133",
      address: "2205 SE 17th Street, Ocala, FL 34471",
      provider: null,
      kind: "open_post",
      status: "requested",
      day: 4,
      start: "13:00",
      end: "15:00",
      home: "15:00",
      kids: [],
      requirements: "Kitchen sink is draining slowly.",
      instructions: "Dog is in the backyard.",
      hourly: 9500,
      hours: 2,
      details: JSON.stringify({ issue: "Clog", emergencyJob: false, waterOff: false }),
      createdDaysAgo: 1,
    });
    run(
      `INSERT INTO quotes (id, booking_id, provider_id, amount_cents, message, status, created_at)
       VALUES ('quo_helen', 'book_plumb_ana', 'usr_helen', 17500, 'I can clear the trap and check the vent. Parts extra if the disposal is shot.', 'offered', ?)`,
      [ago(1)],
    );
    addBooking({
      id: "book_paint_ana",
      club: "club_paint",
      category: "painting",
      parent: "usr_ana",
      parentName: "Ana Ruiz",
      phone: "352-555-0133",
      address: "2205 SE 17th Street, Ocala, FL 34471",
      provider: "usr_marcus",
      kind: "direct_request",
      status: "reviewed",
      day: -12,
      start: "08:00",
      end: "16:00",
      home: "16:00",
      kids: [],
      requirements: "Guest room, eggshell, color already bought.",
      instructions: "Paint is in the garage.",
      hourly: 32000,
      hours: 1,
      fee: 3200,
      payout: 28800,
      payProvider: "mock",
      payId: "mock_paint",
      payStatus: "paid",
      details: JSON.stringify({ rooms: 1, scope: "Interior", ceilingHeight: 9 }),
      createdDaysAgo: 20,
    });
    run(
      `INSERT INTO reviews (id, booking_id, author_id, subject_id, stars, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ["rev_ana_marcus", "book_paint_ana", "usr_ana", "usr_marcus", 5, "Taped every edge and left the room ready to use the next day.", ago(10)],
    );
    run(
      `INSERT INTO reviews (id, booking_id, author_id, subject_id, stars, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ["rev_marcus_ana", "book_paint_ana", "usr_marcus", "usr_ana", 5, "Paint was ready and the room was empty. Easy job.", ago(10)],
    );
    addBooking({
      id: "book_pool_ana",
      club: "club_pool",
      category: "pool",
      parent: "usr_ana",
      parentName: "Ana Ruiz",
      phone: "352-555-0133",
      address: "2205 SE 17th Street, Ocala, FL 34471",
      provider: "usr_lila",
      kind: "direct_request",
      status: "in_progress",
      day: 0,
      start: "11:00",
      end: "12:00",
      home: "12:00",
      kids: [],
      requirements: "Weekly clean.",
      instructions: "Skimmer baskets are on the lanai.",
      hourly: 8500,
      hours: 1,
      details: JSON.stringify({ poolType: "In-ground", service: "Weekly clean" }),
      createdDaysAgo: 3,
    });
    addBooking({
      id: "book_handy_ana",
      club: "club_handy",
      category: "handyman",
      parent: "usr_ana",
      parentName: "Ana Ruiz",
      phone: "352-555-0133",
      address: "2205 SE 17th Street, Ocala, FL 34471",
      provider: "usr_owen",
      kind: "direct_request",
      status: "requested",
      day: 6,
      start: "10:00",
      end: "12:00",
      home: "12:00",
      kids: [],
      requirements: "Mount a TV and patch one nail hole.",
      instructions: "The mount is still in the box.",
      hourly: 5500,
      hours: 2,
      details: JSON.stringify({ tasks: "Mount a TV and patch one nail hole.", materials: "I supply them" }),
      createdDaysAgo: 1,
    });
    addBooking({
      id: "book_mech_ana",
      club: "club_mech",
      category: "mechanic",
      parent: "usr_ana",
      parentName: "Ana Ruiz",
      phone: "352-555-0133",
      address: "2205 SE 17th Street, Ocala, FL 34471",
      provider: "usr_rosa",
      kind: "direct_request",
      status: "completed",
      day: -2,
      start: "09:00",
      end: "11:00",
      home: "11:00",
      kids: [],
      requirements: "Oil change and a look at the squeak.",
      instructions: "Honda Civic in the driveway.",
      hourly: 8500,
      hours: 2,
      details: JSON.stringify({ vehicle: "2016 Honda Civic", issue: "Oil", where: "My driveway" }),
      createdDaysAgo: 5,
    });

    run(
      `INSERT INTO vouches (id, club_id, voucher_id, provider_id, body, created_at)
       VALUES ('vouch_ana_diego', 'club_lawn', 'usr_ana', 'usr_diego', 'Diego has mowed our lawn all season and always texts when he is done.', ?)`,
      [ago(6)],
    );
    run(
      `INSERT INTO threads (id, booking_id, client_id, provider_id, created_at)
       VALUES ('thr_sarah', 'book_sarah_chris', 'usr_chris', 'usr_sarah', ?)`,
      [ago(1)],
    );
    run(
      `INSERT INTO messages (id, thread_id, sender_id, body, created_at) VALUES ('msg_chris', 'thr_sarah', 'usr_chris', 'Lasagna is in the fridge. Peanut butter is on the top shelf, out of reach.', ?)`,
      [ago(1)],
    );
    run(
      `INSERT INTO messages (id, thread_id, sender_id, body, created_at) VALUES ('msg_sarah', 'thr_sarah', 'usr_sarah', 'Got it. I will text when both kids are down.', ?)`,
      [ago(1)],
    );
    run(
      `INSERT INTO payment_events (id, booking_id, kind, amount_cents, fee_cents, provider, external_id, note, created_at)
       VALUES ('pay_seed_bob', 'book_sarah_bob', 'payout', 8100, 900, 'mock', 'po_seed_bob', 'Seeded payout', ?)`,
      [ago(9)],
    );
    run(
      `INSERT INTO payment_events (id, booking_id, kind, amount_cents, fee_cents, provider, external_id, note, created_at)
       VALUES ('pay_seed_paint', 'book_paint_ana', 'payout', 28800, 3200, 'mock', 'po_seed_paint', 'Seeded payout', ?)`,
      [ago(11)],
    );
  });
  }
  run("UPDATE users SET email = ? WHERE id = 'usr_admin'", [`admin@${brand.domain}`]);
  ensureNobleNetwork();
  ensureCircleAreas();
  ensureServiceAreas();
  ensureSocialCircles();
  ensureOverlaps();
  ensureMemberNotes();
  ensureDogSitter();
  ensureHomeTrades();
  ensureHomeInspector();
  ensureSpecialties();
  ensureMarketplace();
  ensureCheckIns();
  ensurePricing();
  ensureChildGenders();
  ensureCircleColors();
  ensureCompanyProfiles();
  ensureJobAreas();
  ensureUnread();
  ensureCareGallery();
  ensureShowcase();
  ensureOvernightVouches();
  ensureScale();
  ensureCredentials();
  ensureVouchTags();
  backfillUserNames();
}

function ensureVouchTags() {
  const seeded: [string, string[]][] = [
    ["vouch_chris_helen", ["always_on_time", "clean_work"]],
    ["vouch_chris_wes", ["always_on_time", "shows_up"]],
    ["vouch_bob_sarah", ["always_on_time", "clear_communication"]],
    ["vouch_maya_diego", ["clean_work", "shows_up"]],
    ["vouch_ana_diego", ["shows_up"]],
    ["vouch_bob_rita", ["clear_communication", "clean_work"]],
    ["vouch_chris_holly", ["shows_up", "clear_communication"]],
    ["vouch_chris_dale", ["clear_communication"]],
    ["vouch_priya_rita", ["always_on_time"]],
  ];
  for (const [id, tags] of seeded) {
    run(
      "UPDATE vouches SET tags_json = ? WHERE id = ? AND (tags_json IS NULL OR tags_json = '' OR tags_json = '[]')",
      [JSON.stringify(tags), id],
    );
  }
}

function ensureOvernightVouches() {
  const when = ago(0.35);
  const nights: [string, string, string, string][] = [
    ["still_maya_diego", "usr_maya", "usr_diego", "vouch_maya_diego"],
    ["still_bob_sarah", "usr_bob", "usr_sarah", "vouch_bob_sarah"],
  ];
  for (const [id, homeownerId, providerId, vouchId] of nights) {
    if (!get("SELECT 1 AS ok FROM users WHERE id = ?", [providerId])) continue;
    if (!get("SELECT 1 AS ok FROM vouches WHERE id = ?", [vouchId])) continue;
    run("UPDATE vouches SET verified_at = ? WHERE id = ? AND verified_at IS NULL", [when, vouchId]);
    run(
      `INSERT INTO still_vouches (id, homeowner_id, provider_id, booking_id, decision, verified_at, created_at, updated_at)
       VALUES (?, ?, ?, NULL, 'yes', ?, ?, ?)
       ON CONFLICT(homeowner_id, provider_id) DO NOTHING`,
      [id, homeownerId, providerId, when, when, when],
    );
  }
}

function ensureCareGallery() {
  run(
    `DELETE FROM pro_gallery_photos WHERE provider_id IN (
       SELECT u.id FROM users u
       WHERE u.role = 'sitter'
         AND NOT EXISTS (
           SELECT 1 FROM provider_services ps
           WHERE ps.user_id = u.id AND ps.active = 1
             AND ps.category NOT IN ('babysitting', 'dog-sitting', 'house-farm-sitter')
         )
     )`,
  );
}

function ensureShowcase() {
  if (!get("SELECT 1 AS ok FROM users WHERE id = 'usr_chris'")) return;
  const jobs: {
    id: string;
    club: string;
    category: string;
    parent: string;
    parentName: string;
    phone: string;
    address: string;
    neighborhood: string;
    city: string;
    zip: string;
    provider: string;
    day: number;
    summary: string;
    photo: string;
    pricing: string;
    hourly: number;
    review?: string;
    reviewPhoto?: string;
  }[] = [
    {
      id: "book_done_dale",
      club: "club_east",
      category: "home-inspection",
      parent: "usr_chris",
      parentName: "Chris Ulrich",
      phone: "352-207-0949",
      address: "1204 SE 17th Street, Ocala, FL 34471",
      neighborhood: "Oak Run",
      city: "Ocala",
      zip: "34471",
      provider: "usr_dale",
      day: -18,
      summary: "Checked the attic, the electrical panel, and the moisture under the kitchen sink.",
      photo: "/gallery/dale-after.svg",
      pricing: "per_job",
      hourly: 42500,
      review: "Dale walked us through the panel and the attic without rushing.",
      reviewPhoto: "/gallery/dale-before.svg",
    },
    {
      id: "book_done_diego",
      club: "club_east",
      category: "lawn",
      parent: "usr_maya",
      parentName: "Maya Alvarez",
      phone: "352-555-0148",
      address: "902 NE 8th Avenue, Ocala, FL 34470",
      neighborhood: "Historic District",
      city: "Ocala",
      zip: "34470",
      provider: "usr_diego",
      day: -8,
      summary: "Mowed the yard, edged the walk, and blew the driveway clear.",
      photo: "/gallery/diego-after.svg",
      pricing: "hourly",
      hourly: 4500,
    },
    {
      id: "book_done_rita",
      club: "club_horse",
      category: "roofing",
      parent: "usr_priya",
      parentName: "Priya Patel",
      phone: "352-555-0172",
      address: "4100 W Silver Springs Blvd, Ocala, FL 34475",
      neighborhood: "Horse Country",
      city: "Ocala",
      zip: "34475",
      provider: "usr_rita",
      day: -14,
      summary: "Replaced the flashing around the chimney and sealed the valley.",
      photo: "/gallery/rita-roof.svg",
      pricing: "per_job",
      hourly: 64000,
    },
  ];
  for (const job of jobs) {
    const total = job.hourly;
    const created = ago(Math.abs(job.day) + 2);
    run(
      `INSERT OR IGNORE INTO bookings (
        id, club_id, category, parent_id, provider_id, kind, status,
        service_date, start_time, end_time, home_by, kids_count, kids_json,
        requirements, instructions, hourly_rate_cents, total_cents, pricing_mode,
        address, neighborhood, city, zip, parent_phone, parent_name,
        payment_status, details_json, completion_summary, completion_photo, shared_to_circle,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'direct_request', 'paid', ?, '09:00', '12:00', NULL, 0, '[]', '', '', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'paid', '{}', ?, ?, 1, ?, ?)`,
      [
        job.id,
        job.club,
        job.category,
        job.parent,
        job.provider,
        isoDays(job.day),
        job.hourly,
        total,
        job.pricing,
        job.address,
        job.neighborhood,
        job.city,
        job.zip,
        job.phone,
        job.parentName,
        job.summary,
        job.photo,
        created,
        created,
      ],
    );
    run(
      `UPDATE bookings
       SET completion_summary = ?, completion_photo = ?, shared_to_circle = 1, status = 'paid', payment_status = 'paid'
       WHERE id = ? AND (completion_summary IS NULL OR completion_summary = '')`,
      [job.summary, job.photo, job.id],
    );
    if (job.review) {
      run(
        `INSERT OR IGNORE INTO reviews (id, booking_id, author_id, subject_id, stars, body, photo_url, created_at)
         VALUES (?, ?, ?, ?, 5, ?, ?, ?)`,
        [`rev_${job.id}`, job.id, job.parent, job.provider, job.review, job.reviewPhoto ?? null, created],
      );
    }
  }
}

function ensureChildGenders() {
  for (const child of children) {
    run("UPDATE children SET gender = ? WHERE id = ?", [child[8], child[0]]);
  }
  const known = new Map<string, string>(children.map((child) => [child[0], child[8]]));
  for (const booking of all<{ id: string; kids_json: string }>("SELECT id, kids_json FROM bookings")) {
    let kids: { id?: string; gender?: string | null }[];
    try {
      const parsed = JSON.parse(booking.kids_json || "[]");
      if (!Array.isArray(parsed)) continue;
      kids = parsed;
    } catch {
      continue;
    }
    let dirty = false;
    for (const kid of kids) {
      const gender = kid.id ? known.get(kid.id) : undefined;
      if (gender && kid.gender !== gender) {
        kid.gender = gender;
        dirty = true;
      }
    }
    if (dirty) run("UPDATE bookings SET kids_json = ? WHERE id = ?", [JSON.stringify(kids), booking.id]);
  }
}

function ensureDogSitter() {
  if (!get("SELECT 1 AS ok FROM users WHERE id = 'usr_chris'")) return;
  syncCatalog();
  const id = "usr_holly";
  const bio = "I board two or three dogs at a time at my place off SE 36th, and I do drop-in walks when you're out of town. Meds are fine. You'll get a photo every evening.";
  const area = JSON.stringify({
    places: [{ kind: "city", name: "Ocala" }],
    zips: ["34470", "34471"],
    radiusMiles: null,
    baseZip: null,
    note: null,
  });
  const profile = JSON.stringify({
    overnightBoarding: true,
    dropInVisits: true,
    fencedYard: true,
    givesMeds: true,
    maxDogs: 3,
  });
  if (!get("SELECT 1 AS ok FROM users WHERE id = ?", [id])) {
    run(
      `INSERT INTO users (
        id, email, password_hash, role, name, phone, city, state, zip, bio, age,
        hourly_rate_cents, own_transportation, verification_status, stripe_account_id,
        auth_provider, age_confirmed, service_area_json, created_at
      ) VALUES (?, ?, ?, 'sitter', 'Holly Grant', '352-555-0142', 'Ocala', 'FL', '34471', ?, 32, 6500, 1, 'verified', 'acct_mock_holly', 'email', 1, ?, ?)`,
      [id, "holly@pros.example", hashPassword(demoPassword), bio, area, ago(24)],
    );
  }
  run(
    `UPDATE users SET
      name = 'Holly Grant', role = 'sitter', phone = '352-555-0142',
      city = 'Ocala', state = 'FL', zip = '34471', bio = ?, age = 32,
      hourly_rate_cents = 6500, own_transportation = 1, verification_status = 'verified',
      age_confirmed = 1, stripe_account_id = COALESCE(stripe_account_id, 'acct_mock_holly'),
      service_area_json = ?
     WHERE id = ?`,
    [bio, area, id],
  );
  run(
    `INSERT INTO provider_services (id, user_id, category, rate_cents, profile_json, active, created_at)
     VALUES ('svc_usr_holly', ?, 'dog-sitting', 6500, ?, 1, ?)
     ON CONFLICT(user_id, category) DO UPDATE SET
       rate_cents = excluded.rate_cents,
       profile_json = excluded.profile_json,
       active = 1`,
    [id, profile, ago(20)],
  );
  const eastNote = "Overnight and drop-ins. The dogs come home tired and happy.";
  const horseNote = "Shared from the neighbors. She sent photos all weekend.";
  run(
    `INSERT OR IGNORE INTO club_providers (id, club_id, provider_id, added_by, note, created_at)
     VALUES ('prov_holly_east', 'club_east', ?, 'usr_chris', ?, ?)`,
    [id, eastNote, ago(12)],
  );
  run("UPDATE club_providers SET note = ?, added_by = 'usr_chris' WHERE id = 'prov_holly_east'", [eastNote]);
  run(
    `INSERT OR IGNORE INTO club_providers (id, club_id, provider_id, added_by, note, shared_from_club_id, created_at)
     VALUES ('prov_holly_horse', 'club_horse', ?, 'usr_chris', ?, 'club_east', ?)`,
    [id, horseNote, ago(5)],
  );
  run(
    "UPDATE club_providers SET note = ?, added_by = 'usr_chris', shared_from_club_id = 'club_east' WHERE id = 'prov_holly_horse'",
    [horseNote],
  );
  const vouch = "Holly kept both dogs for the weekend and sent a photo every night.";
  run(
    `INSERT OR IGNORE INTO vouches (id, club_id, voucher_id, provider_id, body, created_at)
     VALUES ('vouch_chris_holly', 'club_east', 'usr_chris', ?, ?, ?)`,
    [id, vouch, ago(6)],
  );
  run("UPDATE vouches SET body = ? WHERE id = 'vouch_chris_holly'", [vouch]);
  const checks: [string, string, string, number, string, number][] = [
    ["chk_holly_chris", "club_east", "usr_chris", 5, "Overnight with both dogs. Photos every night.", 6],
    ["chk_holly_bob", "club_east", "usr_bob", 5, "Drop-in walks while we were at work. The yard was fine.", 12],
    ["chk_holly_priya", "club_horse", "usr_priya", 5, "She watched our lab for two days and the house was calm.", 3],
  ];
  for (const [checkId, clubId, authorId, stars, body, days] of checks) {
    run(
      `INSERT INTO check_ins (id, club_id, author_id, provider_id, stars, hire_again, body, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         club_id = excluded.club_id,
         author_id = excluded.author_id,
         provider_id = excluded.provider_id,
         stars = excluded.stars,
         hire_again = excluded.hire_again,
         body = excluded.body,
         created_at = excluded.created_at`,
      [checkId, clubId, authorId, id, stars, body, ago(days)],
    );
  }
  const blocks: [string, number, string, string][] = [
    ["av_holly_fri", 5, "08:00", "18:00"],
    ["av_holly_sat", 6, "08:00", "18:00"],
    ["av_holly_sun", 0, "08:00", "18:00"],
  ];
  for (const [blockId, day, start, end] of blocks) {
    run("INSERT OR IGNORE INTO availability (id, provider_id, day_of_week, start_time, end_time) VALUES (?, ?, ?, ?, ?)", [
      blockId,
      id,
      day,
      start,
      end,
    ]);
  }
}

function ensureHomeTrades() {
  if (!get("SELECT 1 AS ok FROM users WHERE id = 'usr_chris'")) return;
  syncCatalog();
  const area = JSON.stringify({
    places: [{ kind: "city", name: "Ocala" }],
    zips: ["34470", "34471"],
    radiusMiles: null,
    baseZip: null,
    note: null,
  });
  const people: {
    id: string;
    email: string;
    name: string;
    phone: string;
    age: number;
    rate: number;
    stripe: string;
    bio: string;
    category: string;
    profile: Record<string, boolean>;
  }[] = [
    {
      id: "usr_wes",
      email: "wes@pros.example",
      name: "Wes Calder",
      phone: "352-555-0155",
      age: 47,
      rate: 18500,
      stripe: "acct_mock_wes",
      category: "well-service",
      bio: "I pull pumps, set pressure tanks, and test the water. Most no-water calls east of downtown are a pressure switch or a tired pump. I quote before I open the well.",
      profile: { licensed: true, emergency: true, waterTesting: true, pumpRepair: true },
    },
    {
      id: "usr_rita",
      email: "rita@pros.example",
      name: "Rita Navarro",
      phone: "352-555-0168",
      age: 39,
      rate: 22500,
      stripe: "acct_mock_rita",
      category: "roofing",
      bio: "Leak chases, inspections, and full replacements. I tarp a storm leak the same day, and I don't start a replacement without a written estimate.",
      profile: { licensed: true, insured: true, freeEstimates: true, stormWork: true },
    },
  ];
  for (const person of people) {
    if (!get("SELECT 1 AS ok FROM users WHERE id = ?", [person.id])) {
      run(
        `INSERT INTO users (
          id, email, password_hash, role, name, phone, city, state, zip, bio, age,
          hourly_rate_cents, own_transportation, verification_status, stripe_account_id,
          auth_provider, age_confirmed, service_area_json, created_at
        ) VALUES (?, ?, ?, 'sitter', ?, ?, 'Ocala', 'FL', '34471', ?, ?, ?, 1, 'verified', ?, 'email', 1, ?, ?)`,
        [person.id, person.email, hashPassword(demoPassword), person.name, person.phone, person.bio, person.age, person.rate, person.stripe, area, ago(30)],
      );
    }
    run(
      `UPDATE users SET
        name = ?, role = 'sitter', phone = ?, city = 'Ocala', state = 'FL', zip = '34471',
        bio = ?, age = ?, hourly_rate_cents = ?, own_transportation = 1,
        verification_status = 'verified', age_confirmed = 1,
        stripe_account_id = COALESCE(stripe_account_id, ?), service_area_json = ?
       WHERE id = ?`,
      [person.name, person.phone, person.bio, person.age, person.rate, person.stripe, area, person.id],
    );
    run(
      `INSERT INTO provider_services (id, user_id, category, rate_cents, profile_json, active, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)
       ON CONFLICT(user_id, category) DO UPDATE SET
         rate_cents = excluded.rate_cents,
         profile_json = excluded.profile_json,
         active = 1`,
      [`svc_${person.id}`, person.id, person.category, person.rate, JSON.stringify(person.profile), ago(20)],
    );
  }

  const seats: [string, string, string, string, string | null, number][] = [
    ["prov_wes_east", "club_east", "usr_wes", "usr_chris", null, 16],
    ["prov_wes_noble", "club_noble", "usr_wes", "usr_chris", null, 15],
    ["prov_wes_horse", "club_horse", "usr_wes", "usr_chris", "club_east", 14],
    ["prov_rita_horse", "club_horse", "usr_rita", "usr_priya", null, 16],
    ["prov_rita_east", "club_east", "usr_rita", "usr_priya", "club_horse", 13],
    ["prov_rita_noble", "club_noble", "usr_rita", "usr_chris", null, 15],
  ];
  const notes: Record<string, string> = {
    prov_wes_east: "No-water calls and pressure tanks. He quotes before he opens the well.",
    prov_wes_noble: "Well and water-quality calls after an inspection.",
    prov_wes_horse: "Same-day when the water is out.",
    prov_rita_horse: "She tarps a leak the day of the storm.",
    prov_rita_east: "Inspections and leak repairs.",
    prov_rita_noble: "Roof leaks and storm tarps when the report calls for it.",
  };
  for (const [id, clubId, providerId, addedBy, fromClub, days] of seats) {
    run(
      `INSERT OR IGNORE INTO club_providers (id, club_id, provider_id, added_by, note, shared_from_club_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, clubId, providerId, addedBy, notes[id], fromClub, ago(days)],
    );
    run("UPDATE club_providers SET note = ?, added_by = ?, shared_from_club_id = ? WHERE id = ?", [
      notes[id],
      addedBy,
      fromClub,
      id,
    ]);
  }

  const vouches: [string, string, string, string, string][] = [
    ["vouch_chris_wes", "club_east", "usr_chris", "usr_wes", "Wes got the water back on the same afternoon. Fair about the tank."],
    ["vouch_priya_rita", "club_horse", "usr_priya", "usr_rita", "Rita tarped the leak during the storm and came back to finish it."],
    ["vouch_bob_rita", "club_east", "usr_bob", "usr_rita", "She inspected our roof before the summer rains and the number was fair."],
  ];
  for (const [id, clubId, voucherId, providerId, body] of vouches) {
    run(
      `INSERT OR IGNORE INTO vouches (id, club_id, voucher_id, provider_id, body, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, clubId, voucherId, providerId, body, ago(7)],
    );
    run("UPDATE vouches SET body = ? WHERE id = ?", [body, id]);
  }

  const checks: [string, string, string, string, string, number][] = [
    ["chk_wes_chris", "club_east", "usr_chris", "usr_wes", "No water on a Sunday. He had the pressure switch replaced before dinner.", 4],
    ["chk_wes_bob", "club_east", "usr_bob", "usr_wes", "Tested the well and the iron filter. Clear about the price.", 11],
    ["chk_rita_priya", "club_horse", "usr_priya", "usr_rita", "She found the leak over the guest room and had it sealed the next morning.", 8],
    ["chk_rita_chris", "club_east", "usr_chris", "usr_rita", "Inspection before we list. Straight answer, no scare tactics.", 3],
  ];
  for (const [checkId, clubId, authorId, providerId, body, days] of checks) {
    run(
      `INSERT INTO check_ins (id, club_id, author_id, provider_id, stars, hire_again, body, created_at)
       VALUES (?, ?, ?, ?, 5, 1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         club_id = excluded.club_id,
         author_id = excluded.author_id,
         provider_id = excluded.provider_id,
         stars = excluded.stars,
         hire_again = excluded.hire_again,
         body = excluded.body,
         created_at = excluded.created_at`,
      [checkId, clubId, authorId, providerId, body, ago(days)],
    );
  }

  const blocks: [string, string, number, string, string][] = [
    ["av_wes_mon", "usr_wes", 1, "08:00", "17:00"],
    ["av_wes_tue", "usr_wes", 2, "08:00", "17:00"],
    ["av_wes_wed", "usr_wes", 3, "08:00", "17:00"],
    ["av_rita_thu", "usr_rita", 4, "08:00", "16:00"],
    ["av_rita_fri", "usr_rita", 5, "08:00", "16:00"],
    ["av_rita_sat", "usr_rita", 6, "09:00", "14:00"],
  ];
  for (const [blockId, providerId, day, start, end] of blocks) {
    run("INSERT OR IGNORE INTO availability (id, provider_id, day_of_week, start_time, end_time) VALUES (?, ?, ?, ?, ?)", [
      blockId,
      providerId,
      day,
      start,
      end,
    ]);
  }
}

function ensureMemberNotes() {
  const when = new Date(Date.now() - 86400000).toISOString();
  const notes: [string, string, string, string, string][] = [
    [
      "note_east_sarah",
      "club_east",
      "usr_bob",
      "usr_sarah",
      "Sarah is wonderful with the peanut allergy. She needs a ride home after 9.",
    ],
    [
      "note_east_diego",
      "club_east",
      "usr_maya",
      "usr_diego",
      "Diego prefers texts after 5pm; charged us $65 for half an acre.",
    ],
  ];
  for (const [id, clubId, authorId, providerId, body] of notes) {
    run(
      `INSERT INTO circle_notes (id, club_id, author_id, provider_id, body, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET body = excluded.body, provider_id = excluded.provider_id`,
      [id, clubId, authorId, providerId, body, when, when],
    );
  }
}

function ensureCircleAreas() {
  if (!get("SELECT 1 AS ok FROM users WHERE id = 'usr_chris'")) return;
  ensureCircleGroups();
  const areas: [string, string, string][] = [
    ["club_east", "Ocala, FL", "Ocala"],
    ["club_horse", "Marion County, FL", "Marion County"],
    ["club_noble", "Ocala, FL", "Ocala"],
    ["club_noble_agents", "Ocala, FL", "Ocala"],
    ["club_lawn", "Ocala, FL", "Ocala"],
    ["club_plumb", "Silver Springs, FL", "Silver Springs"],
    ["club_paint", "Ocala, FL", "Ocala"],
    ["club_pool", "Ocala, FL", "Ocala"],
    ["club_handy", "Ocala, FL", "Ocala"],
    ["club_mech", "Belleview, FL", "Belleview"],
  ];
  for (const [id, area, city] of areas) {
    run("UPDATE clubs SET area = ?, city = ? WHERE id = ?", [area, city, id]);
  }
  const ts = ago(6);
  if (!get("SELECT 1 AS ok FROM clubs WHERE id = 'club_gainesville_agents'")) {
    run(
      `INSERT INTO clubs (id, name, description, category, city, area, created_by, created_at, kind, join_policy, invite_policy, hide_members, color)
       VALUES ('club_gainesville_agents', 'Gainesville Agent Partners',
        'Real estate agents covering Gainesville and Alachua County. Inspectors, surveyors, title, lending, and insurance stay scoped to this market.',
        'agents', 'Gainesville', 'Gainesville, FL', 'usr_chris', ?, 'agents', 'auto', 'owners', 1, 'coral')`,
      [ts],
    );
  }
  run(
    `UPDATE clubs SET name = 'Gainesville Agent Partners', category = 'agents', kind = 'agents',
      city = 'Gainesville', area = 'Gainesville, FL', join_policy = 'auto', invite_policy = 'owners',
      hide_members = 1, color = COALESCE(NULLIF(color, ''), 'coral')
     WHERE id = 'club_gainesville_agents'`,
  );
  run(
    "INSERT OR IGNORE INTO club_members (id, club_id, user_id, is_admin, created_at) VALUES ('mem_chris_gainesville_agents', 'club_gainesville_agents', 'usr_chris', 1, ?)",
    [ts],
  );
  run(
    "INSERT OR IGNORE INTO club_members (id, club_id, user_id, is_admin, created_at) VALUES ('mem_lauren_gainesville_agents', 'club_gainesville_agents', 'usr_lauren_hale', 0, ?)",
    [ts],
  );
  run(
    "INSERT OR IGNORE INTO club_providers (id, club_id, provider_id, added_by, note, created_at) VALUES ('prov_jess_gainesville', 'club_gainesville_agents', 'usr_jess', 'usr_chris', 'Jess covers Alachua County for Gainesville showings and weekend sits.', ?)",
    [ts],
  );
}

function ensureSocialCircles() {
  const circles: [string, string, string, string][] = [
    ["club_east", "Ocala East Neighbors", "Families east of downtown. We text each other when we find a sitter, a lawn crew, or a handyman worth sharing.", "neighborhood"],
    ["club_horse", "Horse Country Friends", "Friends out toward the farms. Weekend sitters, and whoever else has earned a recommendation.", "friends"],
    ["club_lawn", "Trinity Soccer Parents", "Parents from the Trinity soccer sidelines. We pass along sitters, lawn crews, pool techs, and handymen who have shown up for our kids.", "school"],
    ["club_plumb", "Silver Springs Neighbors", "Neighbors around Silver Springs. The group chat for a leak, a lawn, or anyone we'd call again.", "neighborhood"],
    ["club_paint", "College Park Families", "Families in College Park. Painters, sitters, and the other people we already love.", "friends"],
    ["club_pool", "Oak Run Friends & Family", "Friends and family in Oak Run. Pool techs, sitters, and whoever else has earned a shout-out.", "friends"],
    ["club_handy", "St. Mark's Community", "People from St. Mark's. Handymen, sitters, and the helpers our group already trusts.", "church"],
    ["club_mech", "Belleview Neighbors", "Neighbors in Belleview. Mechanics, sitters, and the other pros we tell each other about.", "neighborhood"],
  ];
  for (const [id, name, description, category] of circles) {
    run("UPDATE clubs SET name = ?, description = ?, category = ? WHERE id = ?", [name, description, category, id]);
  }
  run("UPDATE posts SET body = ? WHERE id = ?", [
    "Sarah watched the kids Saturday and was amazing! Jonny asked if she can come back next weekend.",
    "post_maya",
  ]);
  run("UPDATE posts SET body = ? WHERE id = ?", [
    "Diego fixed our irrigation and trimmed the palms — super fair price. Sharing him here if anyone needs a lawn person.",
    "post_chris",
  ]);
  run("UPDATE posts SET body = ? WHERE id = ?", [
    "Anyone have a sitter for Emma's birthday on the 18th? We may need two. Drop a name if your person has a friend they trust.",
    "post_bob",
  ]);
  run("UPDATE activity SET message = ? WHERE message IN (?, ?)", [
    "Bob asked the neighbors for a birthday sitter.",
    "Bob asked the club about a birthday sitter.",
    "Bob asked the circle about a birthday sitter.",
  ]);
  const vouches: [string, string, string, string, string][] = [
    ["vouch_bob_sarah", "club_east", "usr_bob", "usr_sarah", "She is the one the kids ask for. Calm, on time, and the peanut thing is never a problem."],
    ["vouch_maya_diego", "club_east", "usr_maya", "usr_diego", "He fixed our irrigation and trimmed the palms. Super fair price."],
  ];
  const when = new Date(Date.now() - 2 * 86400000).toISOString();
  for (const [id, clubId, voucherId, providerId, body] of vouches) {
    run(
      `INSERT OR IGNORE INTO vouches (id, club_id, voucher_id, provider_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      [id, clubId, voucherId, providerId, body, when],
    );
  }
}

function ensureOverlaps() {
  const when = new Date(Date.now() - 6 * 86400000).toISOString();
  run(
    "INSERT OR IGNORE INTO club_members (id, club_id, user_id, is_admin, created_at) VALUES ('mem_maya_lawn', 'club_lawn', 'usr_maya', 0, ?)",
    [when],
  );
  const shares: [string, string, string, string, string, string][] = [
    ["prov_sarah_soccer", "club_lawn", "usr_sarah", "usr_maya", "The kids ask for her. Peanut allergy is no trouble.", "club_east"],
    ["prov_diego_east", "club_east", "usr_diego", "usr_maya", "He mows three houses on our street and the price is fair.", "club_lawn"],
    ["prov_diego_oak", "club_pool", "usr_diego", "usr_ana", "Same crew the soccer parents use.", "club_lawn"],
  ];
  for (const [id, clubId, providerId, addedBy, note, fromClub] of shares) {
    run(
      `INSERT OR IGNORE INTO club_providers (id, club_id, provider_id, added_by, note, shared_from_club_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, clubId, providerId, addedBy, note, fromClub, when],
    );
  }
  run(
    "UPDATE club_providers SET shared_from_club_id = 'club_east', added_by = 'usr_chris', note = ? WHERE id = 'prov_sarah_horse'",
    ["Shared from the neighbors east of downtown. The kids ask for her."],
  );
}

function ensureServiceAreas() {
  const areas: Record<string, ServiceArea> = {
    usr_sarah: {
      places: [
        { kind: "city", name: "Ocala" },
        { kind: "city", name: "Belleview" },
        { kind: "city", name: "The Villages" },
      ],
      zips: [],
      radiusMiles: null,
      baseZip: null,
      note: null,
    },
    usr_jess: {
      places: [{ kind: "county", name: "Alachua" }],
      zips: [],
      radiusMiles: null,
      baseZip: null,
      note: null,
    },
    usr_aiden: {
      places: [
        { kind: "county", name: "Sumter" },
        { kind: "city", name: "The Villages" },
      ],
      zips: [],
      radiusMiles: null,
      baseZip: null,
      note: null,
    },
    usr_diego: {
      places: [{ kind: "county", name: "Marion" }],
      zips: [],
      radiusMiles: 25,
      baseZip: "34471",
      note: "Travel fee outside Marion County",
    },
    usr_helen: {
      places: [],
      zips: ["34470", "34471", "34475"],
      radiusMiles: null,
      baseZip: null,
      note: null,
    },
    usr_marcus: {
      places: [
        { kind: "city", name: "Ocala" },
        { kind: "city", name: "Belleview" },
      ],
      zips: [],
      radiusMiles: null,
      baseZip: null,
      note: null,
    },
    usr_lauren: {
      places: [{ kind: "county", name: "Alachua" }],
      zips: [],
      radiusMiles: null,
      baseZip: null,
      note: null,
    },
  };
  for (const [id, area] of Object.entries(areas)) {
    run(
      `UPDATE users SET service_area_json = ? WHERE id = ? AND (service_area_json IS NULL OR service_area_json = '')`,
      [JSON.stringify(area), id],
    );
  }
  run(
    `UPDATE users SET zip = COALESCE(NULLIF(zip, ''), '34471'), city = COALESCE(city, 'Ocala'), state = COALESCE(state, 'FL') WHERE id = 'usr_diego'`,
  );
}

function ensureHomeInspector() {
  if (!get("SELECT 1 AS ok FROM users WHERE id = 'usr_chris'")) return;
  syncCatalog();
  const id = "usr_dale";
  const area = JSON.stringify({
    places: [{ kind: "city", name: "Ocala" }],
    zips: ["34470", "34471"],
    radiusMiles: null,
    baseZip: null,
    note: null,
  });
  const bio = "Full home inspections, 4-point, and wind mitigation. I test for mold, radon, and water quality, and the report is usually ready the same day.";
  const profile = {
    licensed: true,
    insured: true,
    fourPointWindMit: true,
    sameDayReport: true,
    subServices: ["Full home inspection", "4-point inspection", "Wind mitigation", "Mold testing", "Radon testing", "Water quality testing"],
  };
  if (!get("SELECT 1 AS ok FROM users WHERE id = ?", [id])) {
    run(
      `INSERT INTO users (
        id, email, password_hash, role, name, phone, city, state, zip, bio, age,
        hourly_rate_cents, own_transportation, verification_status, stripe_account_id,
        auth_provider, age_confirmed, service_area_json, created_at
      ) VALUES (?, 'dale@pros.example', ?, 'sitter', 'Dale Brennan', '352-555-0174', 'Ocala', 'FL', '34471', ?, 44, 35000, 1, 'verified', 'acct_mock_dale', 'email', 1, ?, ?)`,
      [id, hashPassword(demoPassword), bio, area, ago(28)],
    );
  }
  run(
    `UPDATE users SET
      name = 'Dale Brennan', role = 'sitter', phone = '352-555-0174',
      city = 'Ocala', state = 'FL', zip = '34471', bio = ?, age = 44,
      hourly_rate_cents = 35000, own_transportation = 1, verification_status = 'verified',
      age_confirmed = 1, stripe_account_id = COALESCE(stripe_account_id, 'acct_mock_dale'),
      service_area_json = ?
     WHERE id = ?`,
    [bio, area, id],
  );
  run(
    `INSERT INTO provider_services (id, user_id, category, rate_cents, profile_json, active, created_at)
     VALUES ('svc_usr_dale', ?, 'home-inspection', 35000, ?, 1, ?)
     ON CONFLICT(user_id, category) DO UPDATE SET
       rate_cents = excluded.rate_cents,
       profile_json = excluded.profile_json,
       active = 1`,
    [id, JSON.stringify(profile), ago(20)],
  );
  const seats: [string, string, string | null, string, number][] = [
    ["prov_dale_east", "club_east", null, "Full inspections, 4-point, wind mitigation, mold, and radon.", 17],
    ["prov_dale_noble", "club_noble", null, "Inspections, 4-point, and wind mitigation when a contract needs one.", 16],
    ["prov_dale_horse", "club_horse", "club_east", "Same inspector the neighbors use for listings.", 20],
  ];
  for (const [seatId, clubId, fromClub, note, days] of seats) {
    run(
      `INSERT OR IGNORE INTO club_providers (id, club_id, provider_id, added_by, note, shared_from_club_id, created_at)
       VALUES (?, ?, ?, 'usr_chris', ?, ?, ?)`,
      [seatId, clubId, id, note, fromClub, ago(days)],
    );
    run("UPDATE club_providers SET note = ?, added_by = 'usr_chris', shared_from_club_id = ? WHERE id = ?", [note, fromClub, seatId]);
  }
  run(
    `INSERT OR IGNORE INTO vouches (id, club_id, voucher_id, provider_id, body, created_at)
     VALUES ('vouch_chris_dale', 'club_east', 'usr_chris', ?, ?, ?)`,
    [id, "Dale's report was ready the same day. Straight about the roof and the attic.", ago(6)],
  );
  run("UPDATE vouches SET body = ? WHERE id = 'vouch_chris_dale'", ["Dale's report was ready the same day. Straight about the roof and the attic."]);
  const checks: [string, string, string, number][] = [
    ["chk_dale_chris", "usr_chris", "Full inspection before we listed. The report was in that afternoon.", 5],
    ["chk_dale_bob", "usr_bob", "4-point and wind mitigation for the insurance renewal. Clear and on time.", 9],
  ];
  for (const [checkId, authorId, body, days] of checks) {
    run(
      `INSERT INTO check_ins (id, club_id, author_id, provider_id, stars, hire_again, body, created_at)
       VALUES (?, 'club_east', ?, ?, 5, 1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         stars = 5, hire_again = 1, body = excluded.body, created_at = excluded.created_at`,
      [checkId, authorId, id, body, ago(days)],
    );
  }
  for (const [blockId, day] of [["av_dale_tue", 2], ["av_dale_wed", 3]] as const) {
    run("INSERT OR IGNORE INTO availability (id, provider_id, day_of_week, start_time, end_time) VALUES (?, ?, ?, '08:00', '17:00')", [
      blockId,
      id,
      day,
    ]);
  }
}

function ensureSpecialties() {
  const seeded: [string, string, string[]][] = [
    ["usr_sarah", "babysitting", ["Date nights", "After school", "Infants", "Bedtime"]],
    ["usr_jess", "babysitting", ["After school", "Bedtime", "Date nights"]],
    ["usr_nicole", "babysitting", ["Date nights", "After school"]],
    ["usr_aiden", "babysitting", ["Overnight", "Date nights", "Homework help"]],
    ["usr_lauren", "babysitting", ["Infants", "Date nights", "Bedtime"]],
    ["usr_diego", "lawn", ["Weekly mowing", "Edging", "Leaf cleanup"]],
    ["usr_helen", "plumbing", ["Leak repair", "Clogged drain", "Water heater"]],
    ["usr_marcus", "painting", ["Interior", "Cabinets", "Drywall patch and paint"]],
    ["usr_lila", "pool", ["Weekly cleaning", "Chemical balance", "Salt cell", "Filter cleaning"]],
    ["usr_owen", "handyman", ["TV mounting", "Drywall patch", "Furniture assembly"]],
    ["usr_rosa", "mechanic", ["Oil change", "Brakes", "Diagnostics"]],
    ["usr_holly", "dog-sitting", ["Overnight boarding", "Drop-in visits", "Dog walking", "Medication"]],
    ["usr_wes", "well-service", ["No-water emergency", "Pressure tank", "Pump repair", "Water testing"]],
    ["usr_rita", "roofing", ["Leak repair", "Roof inspection", "Storm damage", "Shingle repair"]],
    ["usr_dale", "home-inspection", ["Full home inspection", "4-point inspection", "Wind mitigation", "Mold testing", "Radon testing", "Water quality testing"]],
  ];
  for (const [userId, category, subServices] of seeded) {
    const row = get<{ profile_json: string }>("SELECT profile_json FROM provider_services WHERE user_id = ? AND category = ?", [userId, category]);
    if (!row) continue;
    const profile = JSON.parse(row.profile_json || "{}") as Record<string, unknown>;
    profile.subServices = subServices;
    run("UPDATE provider_services SET profile_json = ? WHERE user_id = ? AND category = ?", [JSON.stringify(profile), userId, category]);
  }
}

function ensureCheckIns() {
  const rows: [string, string, string, string, number, number, string, number][] = [
    ["chk_sarah_bob", "club_east", "usr_bob", "usr_sarah", 5, 1, "The kids asked if she can come back Saturday.", 20],
    ["chk_sarah_maya", "club_lawn", "usr_maya", "usr_sarah", 5, 1, "School night, and she was home on time.", 11],
    ["chk_sarah_chris", "club_east", "usr_chris", "usr_sarah", 5, 1, "Easy evening. We would ask her again this week.", 3],
    ["chk_diego_ana", "club_lawn", "usr_ana", "usr_diego", 5, 1, "He has mowed our lawn all season.", 200],
    ["chk_diego_maya_old", "club_east", "usr_maya", "usr_diego", 5, 1, "Fair price, and he texted when he finished.", 140],
    ["chk_diego_maya", "club_east", "usr_maya", "usr_diego", 4, 1, "A little rushed on the side yard.", 8],
    ["chk_diego_chris", "club_east", "usr_chris", "usr_diego", 3, 0, "Showed up late and left the clippings.", 2],
  ];
  for (const [id, clubId, authorId, providerId, stars, hireAgain, body, days] of rows) {
    run(
      `INSERT INTO check_ins (id, club_id, author_id, provider_id, stars, hire_again, body, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         club_id = excluded.club_id,
         author_id = excluded.author_id,
         provider_id = excluded.provider_id,
         stars = excluded.stars,
         hire_again = excluded.hire_again,
         body = excluded.body,
         created_at = excluded.created_at`,
      [id, clubId, authorId, providerId, stars, hireAgain, body, ago(days)],
    );
  }
}

function ensureMarketplace() {
  const profiles: [string, string | null, string | null, number, string | null, string | null, number, string | null, string | null, string | null][] = [
    ["usr_dale", "HI481", "FL", 1, "Heritage Insurance", null, 0, "Usually replies in under 2 hrs", "https://www.facebook.com/dalebrennaninspections", "https://www.instagram.com/daleinspects"],
    ["usr_diego", null, "FL", 1, "Next Insurance", null, 0, "Usually replies the same day", null, "https://www.instagram.com/diegolawn"],
    ["usr_owen", null, "FL", 1, "Next Insurance", "Free estimates", 1, "Usually replies in under 2 hrs", null, null],
    ["usr_helen", "CFC1429384", "FL", 1, "State Farm", null, 0, "Usually replies in under 2 hrs", "https://www.facebook.com/helenhayesplumbing", null],
  ];
  for (const [id, license, state, insured, carrier, price, free, reply, facebook, instagram] of profiles) {
    if (!get("SELECT 1 AS ok FROM users WHERE id = ?", [id])) continue;
    run(
      `UPDATE users SET license_number = ?, license_state = ?, insured = ?, insurance_carrier = ?,
        price_range_label = ?, free_estimates = ?, typical_reply_label = ?, facebook_url = ?, instagram_url = ?
       WHERE id = ?`,
      [license, state, insured, carrier, price, free, reply, facebook, instagram, id],
    );
  }
  const photos: [string, string, string, string, string][] = [
    ["gal_dale_before", "usr_dale", "/gallery/dale-before.svg", "Attic before the inspection.", "before"],
    ["gal_dale_after", "usr_dale", "/gallery/dale-after.svg", "Walk-through after the report.", "after"],
    ["gal_diego_before", "usr_diego", "/gallery/diego-before.svg", "Side yard before the mow.", "before"],
    ["gal_diego_after", "usr_diego", "/gallery/diego-after.svg", "After edging and cleanup.", "after"],
    ["gal_owen_work", "usr_owen", "/gallery/owen-work.svg", "Shelf and TV mount.", "work"],
  ];
  for (const [id, providerId, url, caption, kind] of photos) {
    if (!get("SELECT 1 AS ok FROM users WHERE id = ?", [providerId])) continue;
    run(
      `INSERT INTO pro_gallery_photos (id, provider_id, photo_url, caption, kind, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET photo_url = excluded.photo_url, caption = excluded.caption, kind = excluded.kind`,
      [id, providerId, url, caption, kind, ago(12)],
    );
  }
  run(
    `UPDATE reviews SET photo_url = '/gallery/diego-after.svg'
     WHERE subject_id = 'usr_diego' AND (photo_url IS NULL OR photo_url = '')
       AND id = (SELECT id FROM reviews WHERE subject_id = 'usr_diego' ORDER BY created_at DESC LIMIT 1)`,
  );
}

function ensurePricing() {
  if (!get("SELECT 1 AS ok FROM users WHERE id = 'usr_chris'")) return;
  syncCatalog();
  const area = JSON.stringify({
    places: [{ kind: "city", name: "Ocala" }],
    zips: ["34470", "34471"],
    radiusMiles: null,
    baseZip: null,
    note: null,
  });
  const fresh: {
    id: string;
    email: string;
    name: string;
    phone: string;
    age: number;
    bio: string;
    category: string;
    profile: Record<string, unknown>;
  }[] = [
    {
      id: "usr_evan",
      email: "evan@pros.example",
      name: "Evan Cho",
      phone: "352-555-0194",
      age: 31,
      bio: "Math and reading, at the kitchen table or online. I send a short note after each session.",
      category: "tutor",
      profile: { backgroundCheck: true, inHome: true, online: true, subServices: ["Math", "Reading", "Homework help"] },
    },
    {
      id: "usr_nina",
      email: "nina@pros.example",
      name: "Nina Brooks",
      phone: "352-555-0184",
      age: 36,
      bio: "Recurring cleans and the deep clean before family comes to town. I bring the supplies.",
      category: "house-cleaning",
      profile: { subServices: ["Recurring clean", "Deep clean", "Move-out clean"] },
    },
    {
      id: "usr_andre",
      email: "andre@pros.example",
      name: "Andre Pell",
      phone: "352-555-0179",
      age: 44,
      bio: "Drywall, patches, and small remodels. I look at the room, or a photo, before I name a price.",
      category: "remodel-drywall",
      profile: { licensed: true, insured: true, subServices: ["Drywall patch", "Small remodel", "Paint-ready finish"] },
    },
  ];
  for (const person of fresh) {
    if (!get("SELECT 1 AS ok FROM users WHERE id = ?", [person.id])) {
      run(
        `INSERT INTO users (
          id, email, password_hash, role, name, phone, city, state, zip, bio, age,
          hourly_rate_cents, own_transportation, verification_status, auth_provider, age_confirmed,
          service_area_json, created_at
        ) VALUES (?, ?, ?, 'sitter', ?, ?, 'Ocala', 'FL', '34471', ?, ?, NULL, 1, 'verified', 'email', 1, ?, ?)`,
        [person.id, person.email, hashPassword(demoPassword), person.name, person.phone, person.bio, person.age, area, ago(18)],
      );
    }
    run(
      `INSERT INTO provider_services (id, user_id, category, profile_json, active, created_at)
       VALUES (?, ?, ?, ?, 1, ?)
       ON CONFLICT(user_id, category) DO UPDATE SET profile_json = excluded.profile_json, active = 1`,
      [`svc_${person.id}`, person.id, person.category, JSON.stringify(person.profile), ago(18)],
    );
    run(
      `INSERT OR IGNORE INTO club_providers (id, club_id, provider_id, added_by, note, created_at)
       VALUES (?, 'club_east', ?, 'usr_chris', ?, ?)`,
      [`prov_${person.id}_east`, person.id, "Priced the way this work is usually sold.", ago(18)],
    );
  }
  const rows: [string, "hourly" | "per_job" | "estimate", number | null, number | null, number | null, string | null][] = [
    ["usr_sarah", "hourly", 1800, null, null, null],
    ["usr_jess", "hourly", 1500, null, null, null],
    ["usr_nicole", "hourly", 1400, null, null, null],
    ["usr_aiden", "hourly", 2000, null, null, null],
    ["usr_lauren", "hourly", 2200, null, null, null],
    ["usr_holly", "hourly", 6500, null, null, null],
    ["usr_rosa", "hourly", 8500, null, null, null],
    ["usr_marcus", "hourly", 6500, null, null, null],
    ["usr_owen", "hourly", 7500, 6500, 9500, null],
    ["usr_evan", "hourly", 4000, null, null, null],
    ["usr_dale", "per_job", 42500, 37500, 55000, null],
    ["usr_diego", "per_job", 8500, 4500, 12000, null],
    ["usr_nina", "per_job", 42500, null, null, null],
    ["usr_rita", "estimate", null, null, null, "Free photo estimate for a leak check"],
    ["usr_helen", "estimate", null, null, null, "On-site estimate before any pipe work"],
    ["usr_lila", "estimate", null, null, null, "Free look before a repair or a weekly route"],
    ["usr_wes", "estimate", null, null, null, "I quote before I open the well"],
    ["usr_andre", "estimate", null, null, null, "Free on-site or photo estimate"],
  ];
  for (const [id, mode, rate, min, max, note] of rows) {
    if (!get("SELECT 1 AS ok FROM users WHERE id = ?", [id])) continue;
    run(
      `UPDATE users SET pricing_mode = ?, hourly_rate_cents = ?, price_min_cents = ?, price_max_cents = ?, estimate_note = ?
       WHERE id = ?`,
      [mode, rate, min, max, note, id],
    );
  }
}

function ensureCircleColors() {
  const colors: [string, string][] = [
    ["club_east", "teal"],
    ["club_horse", "amber"],
    ["club_noble", "indigo"],
    ["club_noble_agents", "plum"],
    ["club_lawn", "emerald"],
    ["club_plumb", "sky"],
    ["club_paint", "coral"],
    ["club_pool", "rose"],
  ];
  for (const [id, color] of colors) {
    run("UPDATE clubs SET color = ? WHERE id = ? AND (color IS NULL OR color = '')", [color, id]);
  }
}

function ensureCompanyProfiles() {
  const rows: [string, string, string][] = [
    ["usr_helen", "Hayes Plumbing", "https://hayesplumbing.example"],
    ["usr_dale", "Brennan Inspections", "https://brennaninspections.example"],
    ["usr_rita", "Navarro Roofing", "https://navarroroofing.example"],
  ];
  for (const [id, company, website] of rows) {
    if (!get("SELECT 1 AS ok FROM users WHERE id = ?", [id])) continue;
    run("UPDATE users SET company_name = ? WHERE id = ? AND (company_name IS NULL OR company_name = '')", [company, id]);
    run("UPDATE users SET website = ? WHERE id = ? AND (website IS NULL OR website = '')", [website, id]);
  }
}

function ensureUnread() {
  if (!get("SELECT 1 AS ok FROM users WHERE id = 'usr_chris'")) return;
  const seen = ago(0.08);
  const asked = ago(0.03);
  const answered = ago(0.02);
  run(
    `INSERT OR IGNORE INTO circle_reads (user_id, club_id, last_viewed_at)
     SELECT user_id, club_id, ? FROM club_members`,
    [seen],
  );
  run(
    `INSERT OR IGNORE INTO circle_reads (user_id, club_id, last_viewed_at)
     SELECT provider_id, club_id, ? FROM club_providers`,
    [seen],
  );
  run(
    `INSERT OR IGNORE INTO posts (id, club_id, author_id, body, kind, category, created_at)
     VALUES ('post_unread_east', 'club_east', 'usr_maya', ?, 'ask', 'painting', ?)`,
    ["Anyone have a painter for the nursery this week? We need someone who tapes carefully.", asked],
  );
  run(
    `INSERT OR IGNORE INTO post_recommendations (id, post_id, author_id, provider_id, display_name, phone, created_at)
     VALUES ('rec_unread_bob', 'post_unread_east', 'usr_bob', 'usr_marcus', 'Marcus Webb', NULL, ?)`,
    [answered],
  );
  run(
    `INSERT OR IGNORE INTO posts (id, club_id, author_id, body, kind, category, created_at)
     VALUES ('post_unread_horse', 'club_horse', 'usr_priya', ?, 'ask', 'babysitting', ?)`,
    ["Who do we like for a Saturday sitter if Aiden is booked? The cousins are coming.", asked],
  );
}

function ensureJobAreas() {
  const rows: [string, string, string, string][] = [
    ["book_open_maya", "Historic District", "Ocala", "34470"],
    ["book_open_bob", "Ocala East", "Ocala", "34471"],
    ["book_plumb_ana", "Oak Run", "Ocala", "34471"],
  ];
  for (const [id, neighborhood, city, zip] of rows) {
    run("UPDATE bookings SET neighborhood = ?, city = ?, zip = ? WHERE id = ?", [neighborhood, city, zip, id]);
  }
}
