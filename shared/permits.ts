/** Building-permit lookup types and demo records. Live providers stay on the server. */

export const PERMIT_TYPES = ["Roof", "HVAC", "Electrical", "Plumbing", "Pool"] as const;
export type PermitType = (typeof PERMIT_TYPES)[number];

export const PERMIT_STATUSES = ["Finaled", "Issued", "Open"] as const;
export type PermitStatus = (typeof PERMIT_STATUSES)[number];

export type PermitSource = "live" | "demo";

export type PermitRecord = {
  permitNumber: string;
  permitType: PermitType | string;
  issuedOn: string | null;
  finaledOn: string | null;
  happenedOn: string | null;
  status: PermitStatus | string;
  contractorName: string | null;
  description: string;
  tradeSlug: string;
};

export type PermitLookupQuery = {
  address?: string;
  city?: string;
  state?: string;
  zip?: string;
};

export const PERMIT_PRIVACY_LINE =
  "Private to you — permits are saved only to your Home History Log and never appear in circle feeds.";

export const OCALA_DEMO_HINT = "Try 731 SE 46th Court, Ocala, FL 34471";

export const TRADE_FOR_PERMIT: Record<string, string> = {
  Roof: "roofing",
  HVAC: "hvac",
  Electrical: "electrician",
  Plumbing: "plumbing",
  Pool: "pool",
};

export function tradeSlugForPermit(permitType: string) {
  const key = permitType.trim();
  if (TRADE_FOR_PERMIT[key]) return TRADE_FOR_PERMIT[key];
  const lower = key.toLowerCase();
  if (lower.includes("roof")) return "roofing";
  if (lower.includes("hvac") || lower.includes("mechanical") || lower.includes("a/c") || lower.includes("air")) return "hvac";
  if (lower.includes("electric")) return "electrician";
  if (lower.includes("plumb")) return "plumbing";
  if (lower.includes("pool") || lower.includes("spa")) return "pool";
  return "handyman";
}

export function normalizePermitStatus(raw: string | null | undefined): PermitStatus {
  const value = String(raw ?? "").trim().toLowerCase();
  if (!value) return "Issued";
  if (/(final|closed|complete|passed|co issued)/.test(value)) return "Finaled";
  if (/(open|review|pending|applied|submitted|active)/.test(value) && !/(issued|approved)/.test(value)) return "Open";
  if (/(issued|approved|permit issued)/.test(value)) return "Issued";
  if (value === "finaled" || value === "issued" || value === "open") {
    return `${value[0].toUpperCase()}${value.slice(1)}` as PermitStatus;
  }
  return "Issued";
}

export function composeAddress(query: PermitLookupQuery) {
  const street = String(query.address ?? "").trim();
  const city = String(query.city ?? "").trim();
  const state = String(query.state ?? "").trim();
  const zip = String(query.zip ?? "").trim();
  const locality = [city, state].filter(Boolean).join(", ");
  return [street, locality, zip].filter(Boolean).join(", ");
}

export function normalizeAddressKey(query: PermitLookupQuery) {
  return composeAddress(query).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function isMarionCountyAddress(query: PermitLookupQuery) {
  const hay = `${query.address ?? ""} ${query.city ?? ""} ${query.state ?? ""} ${query.zip ?? ""}`.toLowerCase();
  if (/\bocala\b/.test(hay) || /\bmarion\b/.test(hay)) return true;
  if (/\b3447[0-9]\b/.test(hay) || /\b3448[0-2]\b/.test(hay)) return true;
  return false;
}

export function countyLookupLink(query: PermitLookupQuery) {
  if (isMarionCountyAddress(query) || String(query.state ?? "").toUpperCase() === "FL") {
    return {
      label: "Marion County Civic Access",
      href: "https://selfservice.marionfl.org/EnerGov_Prod/SelfService",
      department: "Marion County Building Safety",
    };
  }
  const q = encodeURIComponent(`${composeAddress(query)} building permit`);
  return {
    label: "Search the local building department",
    href: `https://www.google.com/search?q=${q}`,
    department: "Local building department",
  };
}

function hashKey(value: string) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function pick<T>(items: T[], seed: number, offset: number) {
  return items[(seed + offset) % items.length];
}

const OCALA_CONTRACTORS: Record<PermitType, string[]> = {
  Roof: ["Navarro Roofing", "Rita Navarro", "Horse Country Roofing"],
  HVAC: ["Sunbelt Air LLC", "Ocala Comfort Systems", "Silver Springs Mechanical"],
  Electrical: ["Marion Electric Co", "Ocala Panel & Light", "Withlacoochee Electric"],
  Plumbing: ["Hayes Plumbing", "Helen Cho", "Ocala Pipeworks"],
  Pool: ["Lila Nguyen", "Nguyen Pool Service", "Rainbow Springs Pool Co"],
};

const US_CONTRACTORS: Record<PermitType, string[]> = {
  Roof: ["Summit Ridge Roofing", "Northline Roof Co", "Cedar & Copper Roofing"],
  HVAC: ["TrueTemp Mechanical", "Harbor Air LLC", "Lakeside HVAC"],
  Electrical: ["Brightwire Electric", "Main Street Electric", "Oak & Copper Electric"],
  Plumbing: ["Clearflow Plumbing", "Oak & Brass Plumbing", "Hometown Pipe Co"],
  Pool: ["Bluewater Pool Co", "Stillwater Pools", "Neighborhood Pool Service"],
};

const SCOPES: Record<PermitType, string[]> = {
  Roof: [
    "Tear-off and reroof with architectural shingles, including underlayment and drip edge.",
    "Storm leak repair over the rear slope, with matching shingles and flashing.",
    "Full roof replacement after inspection, including ridge vent and pipe boots.",
  ],
  HVAC: [
    "Replace the outdoor condenser and matching air handler. Includes startup and permit inspection.",
    "Like-for-like heat pump changeout with new pad, disconnect, and refrigerant lines.",
    "Duct repair and system tune-up after a no-cool call.",
  ],
  Electrical: [
    "Replace the main panel and add a whole-house surge protector.",
    "New dedicated circuit for an EV charger in the garage.",
    "Kitchen circuit upgrade and GFCI protection at the counters.",
  ],
  Plumbing: [
    "Replace the water heater and add an expansion tank and pan drain.",
    "Repipe the hall bath supply lines and replace the shutoff valves.",
    "Sewer line spot repair after a camera inspection.",
  ],
  Pool: [
    "Resurface the pool and replace the pump and filter.",
    "New pool equipment pad, heater, and bonding.",
    "Pool barrier and self-closing gate to meet the current code.",
  ],
};

const STATUSES: PermitStatus[] = ["Finaled", "Finaled", "Issued", "Open"];

function yearFromSeed(seed: number, offset: number) {
  return 2021 + ((seed + offset) % 5);
}

function dateFromSeed(seed: number, offset: number) {
  const year = yearFromSeed(seed, offset);
  const month = String(1 + ((seed + offset * 3) % 12)).padStart(2, "0");
  const day = String(1 + ((seed + offset * 7) % 27)).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function permitNumberFor(marion: boolean, seed: number, offset: number, year: number) {
  const serial = 1000 + ((seed + offset * 97) % 8000);
  if (marion) {
    const prefix = offset % 2 === 0 ? "OC" : "MC";
    return `${prefix}-${year}-${serial}`;
  }
  return `BP-${year}-${serial}`;
}

/** Chris Ulrich's seeded Ocala home. Keep OC-2024-1182 so Home History can dedupe. */
function chrisHomePermits(): PermitRecord[] {
  return [
    {
      permitNumber: "OC-2024-1182",
      permitType: "Roof",
      issuedOn: "2024-05-28",
      finaledOn: "2024-06-12",
      happenedOn: "2024-06-12",
      status: "Finaled",
      contractorName: "Navarro Roofing",
      description: "Architectural shingle reroof after the spring inspection, including underlayment and drip edge.",
      tradeSlug: "roofing",
    },
    {
      permitNumber: "OC-2023-0841",
      permitType: "HVAC",
      issuedOn: "2023-08-04",
      finaledOn: "2023-08-19",
      happenedOn: "2023-08-19",
      status: "Finaled",
      contractorName: "Sunbelt Air LLC",
      description: "Heat pump changeout with a new pad, disconnect, and startup inspection.",
      tradeSlug: "hvac",
    },
    {
      permitNumber: "MC-2023-4891",
      permitType: "Electrical",
      issuedOn: "2023-11-02",
      finaledOn: null,
      happenedOn: "2023-11-02",
      status: "Issued",
      contractorName: "Marion Electric Co",
      description: "Main panel replacement and a whole-house surge protector.",
      tradeSlug: "electrician",
    },
    {
      permitNumber: "OC-2022-3310",
      permitType: "Plumbing",
      issuedOn: "2022-03-14",
      finaledOn: "2022-03-22",
      happenedOn: "2022-03-22",
      status: "Finaled",
      contractorName: "Hayes Plumbing",
      description: "Water heater replacement with an expansion tank, pan, and drain.",
      tradeSlug: "plumbing",
    },
    {
      permitNumber: "MC-2021-2204",
      permitType: "Pool",
      issuedOn: "2021-06-08",
      finaledOn: null,
      happenedOn: "2021-06-08",
      status: "Open",
      contractorName: "Lila Nguyen",
      description: "Pool equipment pad, pump, and bonding inspection.",
      tradeSlug: "pool",
    },
  ];
}

function isChrisHome(query: PermitLookupQuery) {
  const key = normalizeAddressKey(query);
  return key.includes("731") && key.includes("46th") && (key.includes("ocala") || key.includes("34471") || !query.city);
}

export function demoPermitsFor(query: PermitLookupQuery): PermitRecord[] {
  if (isChrisHome(query)) return chrisHomePermits();
  const key = normalizeAddressKey(query) || "unknown home";
  const seed = hashKey(key);
  const marion = isMarionCountyAddress(query);
  const contractors = marion ? OCALA_CONTRACTORS : US_CONTRACTORS;
  return PERMIT_TYPES.map((permitType, index) => {
    const issuedOn = dateFromSeed(seed, index + 1);
    const year = Number(issuedOn.slice(0, 4));
    const status = pick(STATUSES, seed, index);
    const finaledOn = status === "Finaled" ? dateFromSeed(seed, index + 11) : null;
    return {
      permitNumber: permitNumberFor(marion, seed, index, year),
      permitType,
      issuedOn,
      finaledOn,
      happenedOn: finaledOn || issuedOn,
      status,
      contractorName: pick(contractors[permitType], seed, index),
      description: pick(SCOPES[permitType], seed, index),
      tradeSlug: TRADE_FOR_PERMIT[permitType],
    };
  });
}

export function permitTitle(permit: Pick<PermitRecord, "permitType" | "permitNumber">) {
  return `${permit.permitType} permit ${permit.permitNumber}`.slice(0, 80);
}

export function permitHistoryBody(permit: Pick<PermitRecord, "contractorName" | "description" | "status">) {
  const bits = [
    permit.contractorName ? `Contractor: ${permit.contractorName}` : null,
    permit.status ? `Status: ${permit.status}` : null,
    permit.description,
  ].filter(Boolean);
  return bits.join(" · ").slice(0, 500);
}
