/**
 * Service catalog. Add a category here and restart: it is synced into the database
 * and the job, profile, search, and fee screens read these fields.
 */
export type FieldType = "text" | "textarea" | "number" | "boolean" | "select";

export type FieldDef = {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: string[];
  help?: string;
  /** Shown on the provider profile. */
  profile?: boolean;
  /** Asked when someone posts or requests a job. */
  job?: boolean;
};

export type CategoryDef = {
  slug: string;
  name: string;
  sort: number;
  /** Platform fee percent. Admins can change the stored value. */
  feePercent: number;
  clientNoun: string;
  providerNoun: string;
  /** What the rate is for. */
  rateLabel: string;
  /** Providers must confirm they are 18 or older. */
  ageGate: boolean;
  summary: string;
  fields: FieldDef[];
};

export const catalog: CategoryDef[] = [
  {
    slug: "babysitting",
    name: "Babysitting",
    sort: 1,
    feePercent: 10,
    clientNoun: "Parent",
    providerNoun: "Sitter",
    rateLabel: "hour",
    ageGate: true,
    summary: "Parents in a club share sitters they already use.",
    fields: [
      { key: "cpr", label: "CPR certified", type: "boolean", profile: true },
      { key: "firstAid", label: "First aid", type: "boolean", profile: true },
      { key: "transportation", label: "Has a car", type: "boolean", profile: true },
      { key: "pets", label: "OK with pets", type: "boolean", profile: true },
      { key: "maxKids", label: "Max kids", type: "number", profile: true, required: true },
      { key: "petsOnSite", label: "Pets at home", type: "boolean", job: true },
    ],
  },
  {
    slug: "lawn",
    name: "Lawn mowing",
    sort: 2,
    feePercent: 10,
    clientNoun: "Client",
    providerNoun: "Lawn pro",
    rateLabel: "visit",
    ageGate: false,
    summary: "Mowing, edging, and cleanup from people your neighbors already hire.",
    fields: [
      { key: "equipment", label: "Brings mower and trimmer", type: "boolean", profile: true },
      { key: "commercialInsurance", label: "Commercially insured", type: "boolean", profile: true },
      { key: "maxLotSqft", label: "Largest lot (sq ft)", type: "number", profile: true },
      { key: "lotSqft", label: "Lot size (sq ft)", type: "number", job: true, required: true },
      { key: "terrain", label: "Terrain", type: "select", options: ["Flat", "Sloped", "Gated"], job: true, required: true },
      { key: "clippings", label: "Clippings", type: "select", options: ["Mulch", "Bag", "Leave"], job: true, required: true },
    ],
  },
  {
    slug: "plumbing",
    name: "Plumbing",
    sort: 3,
    feePercent: 12,
    clientNoun: "Client",
    providerNoun: "Plumber",
    rateLabel: "hour",
    ageGate: false,
    summary: "Leaks, clogs, and fixtures, with a quote before anyone starts.",
    fields: [
      { key: "licensed", label: "State licensed", type: "boolean", profile: true },
      { key: "licenseNumber", label: "License number", type: "text", profile: true },
      { key: "emergency", label: "Takes emergency calls", type: "boolean", profile: true },
      { key: "issue", label: "What's wrong", type: "select", options: ["Leak", "Clog", "Water heater", "Fixture", "Other"], job: true, required: true },
      { key: "emergencyJob", label: "This is an emergency", type: "boolean", job: true },
      { key: "waterOff", label: "Water is already off", type: "boolean", job: true },
    ],
  },
  {
    slug: "painting",
    name: "Painting",
    sort: 4,
    feePercent: 10,
    clientNoun: "Client",
    providerNoun: "Painter",
    rateLabel: "visit",
    ageGate: false,
    summary: "Interior and exterior paint from crews the club has used.",
    fields: [
      { key: "interior", label: "Does interiors", type: "boolean", profile: true },
      { key: "exterior", label: "Does exteriors", type: "boolean", profile: true },
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      { key: "rooms", label: "Rooms", type: "number", job: true, required: true },
      { key: "scope", label: "Scope", type: "select", options: ["Interior", "Exterior", "Both"], job: true, required: true },
      { key: "ceilingHeight", label: "Ceiling height (ft)", type: "number", job: true },
    ],
  },
  {
    slug: "pool",
    name: "Pool service",
    sort: 5,
    feePercent: 10,
    clientNoun: "Client",
    providerNoun: "Pool tech",
    rateLabel: "visit",
    ageGate: false,
    summary: "Weekly cleans, openings, and small repairs.",
    fields: [
      { key: "certified", label: "CPO certified", type: "boolean", profile: true },
      { key: "chemicals", label: "Brings chemicals", type: "boolean", profile: true },
      { key: "poolType", label: "Pool", type: "select", options: ["In-ground", "Above-ground", "Spa"], job: true, required: true },
      { key: "service", label: "Service", type: "select", options: ["Weekly clean", "Opening", "Closing", "Repair"], job: true, required: true },
    ],
  },
  {
    slug: "handyman",
    name: "Handyman",
    sort: 6,
    feePercent: 10,
    clientNoun: "Client",
    providerNoun: "Handyman",
    rateLabel: "hour",
    ageGate: false,
    summary: "The short list of odd jobs: mounts, doors, drywall, and furniture.",
    fields: [
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      { key: "tools", label: "Brings tools", type: "boolean", profile: true },
      { key: "tasks", label: "Tasks", type: "textarea", job: true, required: true },
      { key: "materials", label: "Materials", type: "select", options: ["I supply them", "You supply them", "Decide on site"], job: true, required: true },
    ],
  },
  {
    slug: "mechanic",
    name: "Mechanic",
    sort: 7,
    feePercent: 8,
    clientNoun: "Client",
    providerNoun: "Mechanic",
    rateLabel: "hour",
    ageGate: false,
    summary: "Mobile and shop mechanics people on the club have already paid.",
    fields: [
      { key: "mobile", label: "Comes to you", type: "boolean", profile: true },
      { key: "ase", label: "ASE certified", type: "boolean", profile: true },
      { key: "vehicle", label: "Vehicle", type: "text", job: true, required: true },
      { key: "issue", label: "Issue", type: "select", options: ["Won't start", "Brakes", "Oil", "Diagnostic", "Other"], job: true, required: true },
      { key: "where", label: "Where", type: "select", options: ["My driveway", "Your shop"], job: true, required: true },
    ],
  },
];

export function categoryBySlug(slug: string) {
  return catalog.find((item) => item.slug === slug);
}

export function profileFields(slug: string) {
  return categoryBySlug(slug)?.fields.filter((field) => field.profile) ?? [];
}

export function jobFields(slug: string) {
  return categoryBySlug(slug)?.fields.filter((field) => field.job) ?? [];
}

export function readDetails(input: unknown): Record<string, string | number | boolean> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") out[key] = value;
  }
  return out;
}

export function validateFields(fields: FieldDef[], details: Record<string, string | number | boolean>) {
  const errors: string[] = [];
  const clean: Record<string, string | number | boolean> = {};
  for (const field of fields) {
    const raw = details[field.key];
    if (raw === undefined || raw === "") {
      if (field.required) errors.push(`${field.label} is required.`);
      continue;
    }
    if (field.type === "boolean") {
      clean[field.key] = raw === true || raw === "true" || raw === 1;
      continue;
    }
    if (field.type === "number") {
      const n = Number(raw);
      if (!Number.isFinite(n)) errors.push(`${field.label} should be a number.`);
      else clean[field.key] = n;
      continue;
    }
    const text = String(raw).trim();
    if (field.type === "select" && field.options && !field.options.includes(text)) {
      errors.push(`${field.label} isn't one of the choices.`);
      continue;
    }
    if (!text && field.required) errors.push(`${field.label} is required.`);
    else if (text) clean[field.key] = text.slice(0, 500);
  }
  return { errors, clean };
}
