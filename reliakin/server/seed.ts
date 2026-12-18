import { brand } from "../shared/brand.ts";
import { demoAccounts, demoPassword } from "../shared/demo.ts";
import { get, run, transaction } from "./db.ts";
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
};

const children = [
  ["child_jonny", "usr_chris", "Jonny", 8, "Peanuts", "", "EpiPen is in the kitchen drawer. He knows not to share snacks.", "20:00"],
  ["child_caroline", "usr_chris", "Caroline", 12, "", "", "Can help with the younger two and reads before bed.", "21:00"],
  ["child_mikey", "usr_chris", "Mikey", 6, "", "", "Needs a night light.", "20:00"],
  ["child_emma", "usr_bob", "Emma", 5, "Dairy", "", "Cheese is fine. Milk is not.", "20:00"],
  ["child_lucas", "usr_bob", "Lucas", 3, "", "", "Still in a crib.", "19:30"],
  ["child_sofia", "usr_maya", "Sofia", 7, "", "Children's Claritin as needed", "Give Claritin only if her eyes get itchy. The bottle is labeled.", "20:30"],
  ["child_arjun", "usr_priya", "Arjun", 9, "", "", "Reads before bed and can help with his sister.", "21:00"],
  ["child_diya", "usr_priya", "Diya", 4, "Peanuts", "", "No shared snacks.", "20:00"],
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
      `INSERT INTO clubs (id, name, description, category, city, created_by, created_at, kind, join_policy, invite_policy, business_name)
       VALUES ('club_noble', 'Noble Home Inspections Network',
        'Customers from Noble Home Inspections. The pros we trust for the repairs on the report.',
        'handyman', 'Ocala', 'usr_chris', ?, 'business', 'auto', 'owners', 'Noble Home Inspections')`,
      [ts],
    );
  }
  run(
    `UPDATE clubs SET kind = 'business', join_policy = 'auto', invite_policy = 'owners', business_name = 'Noble Home Inspections'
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
      `INSERT INTO clubs (id, name, description, category, city, created_by, created_at, kind, join_policy, invite_policy, business_name, parent_club_id)
       VALUES ('club_noble_agents', 'Noble Agent Partners',
        'Real estate agents who share Noble''s trusted pros with their clients.',
        'handyman', 'Ocala', 'usr_chris', ?, 'agents', 'auto', 'owners', 'Noble Home Inspections', 'club_noble')`,
      [ts],
    );
  }
  run(
    `UPDATE clubs SET kind = 'agents', parent_club_id = 'club_noble', join_policy = 'auto', invite_policy = 'owners',
      business_name = 'Noble Home Inspections' WHERE id = 'club_noble_agents'`,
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

export function seed() {
  const existing = get<{ n: number }>("SELECT COUNT(*) AS n FROM users");
  if (!existing || Number(existing.n) === 0) {
  const passwordHash = hashPassword(demoPassword);

  transaction(() => {
    for (const category of [
      [brand.firstCategory, "Babysitting", 1, 1],
      ["lawn", "Lawn care", 0, 2],
      ["plumbing", "Plumbing", 0, 3],
      ["painting", "Painting", 0, 4],
      ["pool", "Pool care", 0, 5],
      ["handyman", "Handyman", 0, 6],
      ["mechanic", "Mechanic", 0, 7],
    ] as const) {
      run("INSERT INTO service_categories (slug, name, active, sort_order) VALUES (?, ?, ?, ?)", [...category]);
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
        `INSERT INTO children (id, parent_id, name, age, allergies, medications, notes, bedtime)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [...child],
      );
    }

    run(
      `INSERT INTO clubs (id, name, description, category, city, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        "club_east",
        "Ocala East Club",
        "Neighbors east of downtown who share the sitters we actually call.",
        brand.firstCategory,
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
        "Families out toward the farms. We share weekend sitters.",
        brand.firstCategory,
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
      ["prov_sarah_horse", "club_horse", "usr_sarah", "usr_priya", "Also in the east-side club."],
      ["prov_aiden_horse", "club_horse", "usr_aiden", "usr_priya", "Good when all the cousins are over."],
    ];
    for (const provider of providers) {
      run(
        "INSERT INTO club_providers (id, club_id, provider_id, added_by, note, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        [...provider, ago(18)],
      );
    }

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
      "Has anyone used Jess for a 7-year-old bedtime? Sofia wants one more chapter forever and I need a strategy.",
      ago(2),
    ]);
    run("INSERT INTO posts (id, club_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)", [
      "post_chris",
      "club_east",
      "usr_chris",
      "Sarah handled Jonny's peanut allergy without a fuss last month. Happy to share her with this club.",
      ago(1),
    ]);
    run("INSERT INTO posts (id, club_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)", [
      "post_bob",
      "club_east",
      "usr_bob",
      "We may need two sitters for Emma's birthday on the 18th. If your sitter has a friend they trust, send them our way.",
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

    notify("usr_chris", "Sarah Bennett is confirmed for Friday. The job sheet is ready.", "/bookings/book_sarah_chris");
    notify("usr_chris", "Jess's visit is paid and waiting on your review.", "/bookings/book_jess_chris");
    notify("usr_chris", "Bob asked the club about a birthday sitter.", "/clubs/club_east");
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
      category: string;
      description: string;
      provider: string;
      rate: number;
      profile: Record<string, string | number | boolean>;
      note: string;
    }[] = [
      {
        id: "club_lawn",
        name: "SE 46th Lawn Club",
        category: "lawn",
        description: "Neighbors who share the same mowing crew.",
        provider: "usr_diego",
        rate: 4500,
        profile: { equipment: true, commercialInsurance: true, maxLotSqft: 20000 },
        note: "Diego already mows three houses on this street.",
      },
      {
        id: "club_plumb",
        name: "Silver Springs Plumbing",
        category: "plumbing",
        description: "A short list for leaks and water heaters.",
        provider: "usr_helen",
        rate: 9500,
        profile: { licensed: true, licenseNumber: "CFC1429381", emergency: true },
        note: "Helen fixed Maya's kitchen leak last spring.",
      },
      {
        id: "club_paint",
        name: "Marion Painters",
        category: "painting",
        description: "Interior jobs the club has already paid for.",
        provider: "usr_marcus",
        rate: 6500,
        profile: { interior: true, exterior: false, insured: true },
        note: "Marcus painted Priya's hallway.",
      },
      {
        id: "club_pool",
        name: "Oak Run Pool Club",
        category: "pool",
        description: "Weekly cleans and openings.",
        provider: "usr_lila",
        rate: 8500,
        profile: { certified: true, chemicals: true },
        note: "Lila does the weekly on Thursday.",
      },
      {
        id: "club_handy",
        name: "East Ocala Handymen",
        category: "handyman",
        description: "Odd jobs that don't need a contractor.",
        provider: "usr_owen",
        rate: 5500,
        profile: { insured: false, tools: true },
        note: "Owen hung the TV at Bob's.",
      },
      {
        id: "club_mech",
        name: "Ocala Mobile Mechanics",
        category: "mechanic",
        description: "Driveway mechanics people here have used.",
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
        trade.category,
        ago(12),
      ]);
      run("INSERT INTO club_members (id, club_id, user_id, is_admin, created_at) VALUES (?, ?, 'usr_ana', 1, ?)", [
        `mem_ana_${trade.category}`,
        trade.id,
        ago(12),
      ]);
      run("INSERT INTO club_providers (id, club_id, provider_id, added_by, note, created_at) VALUES (?, ?, ?, 'usr_ana', ?, ?)", [
        `prov_${trade.category}`,
        trade.id,
        trade.provider,
        trade.note,
        ago(12),
      ]);
      run(
        `INSERT INTO provider_services (id, user_id, category, rate_cents, profile_json, active, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)`,
        [`svc_${trade.provider}`, trade.provider, trade.category, trade.rate, JSON.stringify(trade.profile), ago(12)],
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
  ensureNobleNetwork();
}
