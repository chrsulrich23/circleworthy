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
  /** Preset specialties a pro can check, plus their own tags. */
  subServices: string[];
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
    summary: "Sitters the people in your circles already love.",
    subServices: ["Date nights","After school","Infants","Bedtime","Homework help","Overnight","Special needs","Summer days"],
    fields: [
      { key: "cpr", label: "CPR certified", type: "boolean", profile: true },
      { key: "firstAid", label: "First aid", type: "boolean", profile: true },
      { key: "transportation", label: "Has a car", type: "boolean", profile: true },
      { key: "pets", label: "Good with pets", type: "boolean", profile: true },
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
    subServices: ["Weekly mowing","Edging","Leaf cleanup","Overgrowth","Hedge trim","Bag clippings"],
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
    subServices: ["Leak repair","Clogged drain","Water heater","Fixture install","Toilet repair","Garbage disposal","Emergency call"],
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
    summary: "Painters your circles have already paid.",
    subServices: ["Interior","Exterior","Cabinets","Popcorn ceiling","Drywall patch and paint","Deck stain"],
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
    subServices: ["Weekly cleaning","Chemical balance","Filter cleaning","Salt cell","Pump repair","Green pool recovery","Opening and closing"],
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
    subServices: ["TV mounting","Furniture assembly","Drywall patch","Door repair","Ceiling fan","Shelves","Odd jobs"],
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
    summary: "Mechanics people in your circles have already called.",
    subServices: ["Oil change","Brakes","Battery","Diagnostics","Won't start","Mobile visit"],
    fields: [
      { key: "mobile", label: "Comes to you", type: "boolean", profile: true },
      { key: "ase", label: "ASE certified", type: "boolean", profile: true },
      { key: "vehicle", label: "Vehicle", type: "text", job: true, required: true },
      { key: "issue", label: "Issue", type: "select", options: ["Won't start", "Brakes", "Oil", "Diagnostic", "Other"], job: true, required: true },
      { key: "where", label: "Where", type: "select", options: ["My driveway", "Your shop"], job: true, required: true },
    ],
  },
  {
    slug: "dog-sitting",
    name: "Dog watcher / sitter",
    sort: 8,
    feePercent: 10,
    clientNoun: "Pet owner",
    providerNoun: "Dog sitter",
    rateLabel: "day",
    ageGate: false,
    summary: "Trusted dog sitters and walkers your circles already leave their pups with.",
    subServices: ["Overnight boarding","Drop-in visits","Dog walking","House sitting","Medication","Puppy care"],
    fields: [
      { key: "overnightBoarding", label: "Overnight boarding", type: "boolean", profile: true },
      { key: "dropInVisits", label: "Drop-in visits / walking", type: "boolean", profile: true },
      { key: "fencedYard", label: "Fenced yard", type: "boolean", profile: true },
      { key: "givesMeds", label: "Comfortable with meds", type: "boolean", profile: true },
      { key: "maxDogs", label: "Max dogs at once", type: "number", profile: true },
      { key: "dogCount", label: "Number of dogs", type: "number", job: true, required: true },
      {
        key: "careType",
        label: "Type of care",
        type: "select",
        options: ["Boarding", "House sitting", "Drop-in visits", "Dog walking"],
        job: true,
        required: true,
      },
      { key: "notes", label: "Routine, feeding, or meds", type: "textarea", job: true },
    ],
  },
  {
    slug: "well-service",
    name: "Well service",
    sort: 9,
    feePercent: 10,
    clientNoun: "Homeowner",
    providerNoun: "Well tech",
    rateLabel: "visit",
    ageGate: false,
    summary: "Well pumps, pressure tanks, water testing, and filtration from techs your circles trust.",
    subServices: ["No-water emergency","Pressure tank","Pump repair","Water testing","Iron filter","Pressure switch"],
    fields: [
      { key: "licensed", label: "State licensed", type: "boolean", profile: true },
      { key: "emergency", label: "Takes no-water emergency calls", type: "boolean", profile: true },
      { key: "waterTesting", label: "Water testing & treatment", type: "boolean", profile: true },
      { key: "pumpRepair", label: "Pump & pressure tank repair", type: "boolean", profile: true },
      {
        key: "issue",
        label: "What's going on",
        type: "select",
        options: ["No water / low pressure", "Pump or pressure tank", "Water quality / filtration", "Routine service", "Other"],
        job: true,
        required: true,
      },
      { key: "emergencyJob", label: "Urgent / no water right now", type: "boolean", job: true },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "roofing",
    name: "Roofing",
    sort: 10,
    feePercent: 10,
    clientNoun: "Homeowner",
    providerNoun: "Roofer",
    rateLabel: "visit",
    ageGate: false,
    summary: "Leak repairs, inspections, and full roof replacements from roofers your circles vouch for.",
    subServices: ["Leak repair","Roof inspection","Full replacement","Storm damage","Shingle repair","Flat roof"],
    fields: [
      { key: "licensed", label: "State licensed", type: "boolean", profile: true },
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      { key: "freeEstimates", label: "Free estimates", type: "boolean", profile: true },
      { key: "stormWork", label: "Leak & storm repair", type: "boolean", profile: true },
      {
        key: "serviceType",
        label: "Service needed",
        type: "select",
        options: ["Leak repair", "Roof inspection", "Full replacement", "Storm damage", "Other"],
        job: true,
        required: true,
      },
      {
        key: "roofType",
        label: "Roof type",
        type: "select",
        options: ["Shingle", "Metal", "Tile", "Flat", "Not sure"],
        job: true,
      },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "hvac",
    name: "HVAC / AC repair",
    sort: 11,
    feePercent: 10,
    clientNoun: "Homeowner",
    providerNoun: "HVAC tech",
    rateLabel: "visit",
    ageGate: false,
    summary: "AC, heat, and tune-ups from techs your circles already call when the house won't cool.",
    subServices: ["No cooling","No heat","Tune-up","Filter change","Thermostat","Mini-split"],
    fields: [
      { key: "licensed", label: "State licensed", type: "boolean", profile: true },
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      { key: "emergency", label: "Same-day no-cool calls", type: "boolean", profile: true },
      { key: "maintenance", label: "Seasonal tune-ups", type: "boolean", profile: true },
      {
        key: "serviceType",
        label: "Service needed",
        type: "select",
        options: ["No cooling", "No heat", "Tune-up", "Install / replace", "Other"],
        job: true,
        required: true,
      },
      {
        key: "system",
        label: "System",
        type: "select",
        options: ["Central AC", "Heat pump", "Furnace", "Mini-split", "Not sure"],
        job: true,
      },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "electrician",
    name: "Electrician",
    sort: 12,
    feePercent: 10,
    clientNoun: "Homeowner",
    providerNoun: "Electrician",
    rateLabel: "hour",
    ageGate: false,
    summary: "Panels, outlets, and lighting from electricians your circles trust in the house.",
    subServices: ["Outlet or switch","Lighting","Ceiling fan","Panel","Troubleshooting","EV charger"],
    fields: [
      { key: "licensed", label: "State licensed", type: "boolean", profile: true },
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      { key: "emergency", label: "Takes emergency calls", type: "boolean", profile: true },
      { key: "panelWork", label: "Panel upgrades", type: "boolean", profile: true },
      {
        key: "issue",
        label: "What's needed",
        type: "select",
        options: ["Outlet / switch", "Lighting", "Panel", "Troubleshooting", "Other"],
        job: true,
        required: true,
      },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "septic",
    name: "Septic service",
    sort: 13,
    feePercent: 10,
    clientNoun: "Homeowner",
    providerNoun: "Septic tech",
    rateLabel: "visit",
    ageGate: false,
    summary: "Pump-outs, inspections, and repairs from septic techs your neighbors already use.",
    subServices: ["Pump-out","Inspection","Alarm or backup","Drain field","Lid repair"],
    fields: [
      { key: "licensed", label: "State licensed", type: "boolean", profile: true },
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      { key: "emergency", label: "Emergency backups", type: "boolean", profile: true },
      { key: "inspections", label: "Inspections", type: "boolean", profile: true },
      {
        key: "serviceType",
        label: "Service needed",
        type: "select",
        options: ["Pump-out", "Inspection", "Backup / alarm", "Repair", "Other"],
        job: true,
        required: true,
      },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "irrigation",
    name: "Irrigation / sprinklers",
    sort: 14,
    feePercent: 10,
    clientNoun: "Homeowner",
    providerNoun: "Irrigation tech",
    rateLabel: "visit",
    ageGate: false,
    summary: "Broken heads, leaks, and seasonal start-ups from sprinkler techs your circles know.",
    subServices: ["Broken head","Leak","Controller","New zone","Seasonal start-up","Valve repair"],
    fields: [
      { key: "licensed", label: "State licensed", type: "boolean", profile: true },
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      { key: "startup", label: "Seasonal start-up and shut-down", type: "boolean", profile: true },
      { key: "repairs", label: "Leak and head repair", type: "boolean", profile: true },
      {
        key: "issue",
        label: "What's going on",
        type: "select",
        options: ["Broken head", "Leak", "Won't turn on", "New zone", "Other"],
        job: true,
        required: true,
      },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "garage-door",
    name: "Garage door repair",
    sort: 15,
    feePercent: 10,
    clientNoun: "Homeowner",
    providerNoun: "Garage door tech",
    rateLabel: "visit",
    ageGate: false,
    summary: "Springs, openers, and off-track doors from garage techs your circles call.",
    subServices: ["Broken spring","Opener","Off-track door","New door","Remote or keypad","Tune-up"],
    fields: [
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      { key: "emergency", label: "Same-day stuck-door calls", type: "boolean", profile: true },
      { key: "springs", label: "Spring replacement", type: "boolean", profile: true },
      { key: "openers", label: "Opener repair", type: "boolean", profile: true },
      {
        key: "issue",
        label: "What's wrong",
        type: "select",
        options: ["Won't open", "Noisy", "Broken spring", "Opener", "Other"],
        job: true,
        required: true,
      },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "appliance-repair",
    name: "Appliance repair",
    sort: 16,
    feePercent: 10,
    clientNoun: "Homeowner",
    providerNoun: "Appliance tech",
    rateLabel: "visit",
    ageGate: false,
    summary: "Washers, fridges, and ovens repaired by techs your circles already let in.",
    subServices: ["Washer","Dryer","Refrigerator","Dishwasher","Oven","Ice maker"],
    fields: [
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      { key: "warranty", label: "Warranty on repairs", type: "boolean", profile: true },
      { key: "brands", label: "Most major brands", type: "boolean", profile: true },
      {
        key: "appliance",
        label: "Appliance",
        type: "select",
        options: ["Washer", "Dryer", "Refrigerator", "Dishwasher", "Oven / range", "Other"],
        job: true,
        required: true,
      },
      {
        key: "issue",
        label: "What's wrong",
        type: "select",
        options: ["Won't start", "Leaking", "Not cooling / heating", "Noisy", "Other"],
        job: true,
      },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "pest-control",
    name: "Pest control",
    sort: 17,
    feePercent: 10,
    clientNoun: "Homeowner",
    providerNoun: "Pest tech",
    rateLabel: "visit",
    ageGate: false,
    summary: "Ants, roaches, and termites handled by techs your circles already let inside.",
    subServices: ["Ants","Roaches","Rodents","Termites","Mosquitoes","Fleas","General spray"],
    fields: [
      { key: "licensed", label: "State licensed", type: "boolean", profile: true },
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      { key: "petSafe", label: "Pet-safe treatments", type: "boolean", profile: true },
      { key: "termites", label: "Termite inspections", type: "boolean", profile: true },
      {
        key: "pest",
        label: "Pest",
        type: "select",
        options: ["Ants", "Roaches", "Rodents", "Termites", "Mosquitoes", "Other"],
        job: true,
        required: true,
      },
      { key: "notes", label: "Where you've seen them", type: "textarea", job: true },
    ],
  },
  {
    slug: "tree-service",
    name: "Tree service",
    sort: 18,
    feePercent: 10,
    clientNoun: "Homeowner",
    providerNoun: "Tree crew",
    rateLabel: "visit",
    ageGate: false,
    summary: "Trimming, removal, and storm cleanup from crews your circles vouch for.",
    subServices: ["Trim","Removal","Storm cleanup","Stump grinding","Palm trimming","Lot clearing"],
    fields: [
      { key: "licensed", label: "State licensed", type: "boolean", profile: true },
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      { key: "emergency", label: "Storm cleanup", type: "boolean", profile: true },
      { key: "stump", label: "Stump grinding", type: "boolean", profile: true },
      {
        key: "serviceType",
        label: "Service needed",
        type: "select",
        options: ["Trim", "Removal", "Storm cleanup", "Stump", "Other"],
        job: true,
        required: true,
      },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "pressure-washing",
    name: "Pressure washing",
    sort: 19,
    feePercent: 10,
    clientNoun: "Homeowner",
    providerNoun: "Pressure washer",
    rateLabel: "visit",
    ageGate: false,
    summary: "Driveways, houses, and pool decks washed by people your neighbors already hire.",
    subServices: ["Driveway","House wash","Roof soft-wash","Pool deck","Fence","Patio"],
    fields: [
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      { key: "houseWash", label: "House washing", type: "boolean", profile: true },
      { key: "softWash", label: "Soft-wash roofs", type: "boolean", profile: true },
      { key: "concrete", label: "Driveways and patios", type: "boolean", profile: true },
      {
        key: "surface",
        label: "What to wash",
        type: "select",
        options: ["Driveway", "House", "Roof", "Pool deck", "Fence", "Other"],
        job: true,
        required: true,
      },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "fencing",
    name: "Fencing",
    sort: 20,
    feePercent: 10,
    clientNoun: "Homeowner",
    providerNoun: "Fence pro",
    rateLabel: "visit",
    ageGate: false,
    summary: "Wood, vinyl, and repairs from fence pros your circles have already hired.",
    subServices: ["Wood fence","Vinyl fence","Chain link","Gate repair","New install","Repair"],
    fields: [
      { key: "licensed", label: "State licensed", type: "boolean", profile: true },
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      { key: "freeEstimates", label: "Free estimates", type: "boolean", profile: true },
      { key: "repairs", label: "Repairs", type: "boolean", profile: true },
      {
        key: "serviceType",
        label: "Service needed",
        type: "select",
        options: ["New fence", "Repair", "Gate", "Estimate", "Other"],
        job: true,
        required: true,
      },
      {
        key: "material",
        label: "Material",
        type: "select",
        options: ["Wood", "Vinyl", "Chain link", "Aluminum", "Not sure"],
        job: true,
      },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "gutters",
    name: "Gutters",
    sort: 21,
    feePercent: 10,
    clientNoun: "Homeowner",
    providerNoun: "Gutter pro",
    rateLabel: "visit",
    ageGate: false,
    summary: "Cleaning, guards, and leak repairs from gutter pros your circles trust.",
    subServices: ["Cleaning","Guards","Leak repair","Replacement","Downspouts"],
    fields: [
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      { key: "guards", label: "Gutter guards", type: "boolean", profile: true },
      { key: "repairs", label: "Leak repair", type: "boolean", profile: true },
      { key: "twoStory", label: "Two-story work", type: "boolean", profile: true },
      {
        key: "serviceType",
        label: "Service needed",
        type: "select",
        options: ["Cleaning", "Guards", "Repair", "Replacement", "Other"],
        job: true,
        required: true,
      },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "landscaping",
    name: "Landscaping",
    sort: 22,
    feePercent: 10,
    clientNoun: "Homeowner",
    providerNoun: "Landscaper",
    rateLabel: "visit",
    ageGate: false,
    summary: "Beds, plantings, and cleanups from landscapers your neighbors already use.",
    subServices: ["Bed cleanup","Planting","Mulch","Shrub trim","Monthly maintenance","Sod"],
    fields: [
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      { key: "design", label: "Design help", type: "boolean", profile: true },
      { key: "maintenance", label: "Monthly maintenance", type: "boolean", profile: true },
      { key: "install", label: "Planting and beds", type: "boolean", profile: true },
      {
        key: "serviceType",
        label: "Service needed",
        type: "select",
        options: ["Cleanup", "Planting", "Beds", "Maintenance", "Other"],
        job: true,
        required: true,
      },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "house-cleaning",
    name: "House cleaning",
    sort: 23,
    feePercent: 10,
    clientNoun: "Homeowner",
    providerNoun: "Cleaner",
    rateLabel: "visit",
    ageGate: false,
    summary: "Recurring and deep cleans from cleaners your circles already have in the house.",
    subServices: ["Recurring clean","Deep clean","Move-out","Kitchen and baths","Laundry"],
    fields: [
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      { key: "supplies", label: "Brings supplies", type: "boolean", profile: true },
      { key: "recurring", label: "Recurring cleans", type: "boolean", profile: true },
      { key: "deep", label: "Deep cleans", type: "boolean", profile: true },
      {
        key: "serviceType",
        label: "Service needed",
        type: "select",
        options: ["Recurring clean", "Deep clean", "Move-out", "Other"],
        job: true,
        required: true,
      },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "carpet-tile-cleaning",
    name: "Carpet / tile cleaning",
    sort: 24,
    feePercent: 10,
    clientNoun: "Homeowner",
    providerNoun: "Floor cleaner",
    rateLabel: "visit",
    ageGate: false,
    summary: "Carpet, tile, and grout cleaning from pros your circles already book.",
    subServices: ["Carpet","Tile and grout","Upholstery","Pet stains","Area rugs"],
    fields: [
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      { key: "petStains", label: "Pet stain treatment", type: "boolean", profile: true },
      { key: "grout", label: "Grout cleaning", type: "boolean", profile: true },
      { key: "furniture", label: "Moves furniture", type: "boolean", profile: true },
      {
        key: "surface",
        label: "What to clean",
        type: "select",
        options: ["Carpet", "Tile", "Grout", "Upholstery", "Other"],
        job: true,
        required: true,
      },
      { key: "rooms", label: "Rooms", type: "number", job: true },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "flooring",
    name: "Flooring",
    sort: 25,
    feePercent: 10,
    clientNoun: "Homeowner",
    providerNoun: "Flooring pro",
    rateLabel: "visit",
    ageGate: false,
    summary: "Hardwood, tile, and vinyl from flooring pros your circles vouch for.",
    subServices: ["Hardwood install","Refinish","Tile","Vinyl plank","Repair"],
    fields: [
      { key: "licensed", label: "State licensed", type: "boolean", profile: true },
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      { key: "freeEstimates", label: "Free estimates", type: "boolean", profile: true },
      { key: "refinish", label: "Refinishing", type: "boolean", profile: true },
      {
        key: "serviceType",
        label: "Service needed",
        type: "select",
        options: ["Install", "Refinish", "Repair", "Estimate", "Other"],
        job: true,
        required: true,
      },
      {
        key: "floorType",
        label: "Floor type",
        type: "select",
        options: ["Hardwood", "Tile", "Vinyl", "Laminate", "Not sure"],
        job: true,
      },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "remodel-drywall",
    name: "Drywall / remodel contractor",
    sort: 26,
    feePercent: 10,
    clientNoun: "Homeowner",
    providerNoun: "Contractor",
    rateLabel: "visit",
    ageGate: false,
    summary: "Drywall, patches, and small remodels from contractors your circles trust.",
    subServices: ["Drywall patch","New drywall","Small remodel","Texture match","Paint-ready finish"],
    fields: [
      { key: "licensed", label: "State licensed", type: "boolean", profile: true },
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      { key: "freeEstimates", label: "Free estimates", type: "boolean", profile: true },
      { key: "drywall", label: "Drywall and patching", type: "boolean", profile: true },
      {
        key: "serviceType",
        label: "Service needed",
        type: "select",
        options: ["Drywall patch", "New drywall", "Small remodel", "Paint-ready finish", "Other"],
        job: true,
        required: true,
      },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "locksmith",
    name: "Locksmith",
    sort: 27,
    feePercent: 10,
    clientNoun: "Homeowner",
    providerNoun: "Locksmith",
    rateLabel: "visit",
    ageGate: false,
    summary: "Lockouts, rekeys, and new locks from locksmiths your circles call.",
    subServices: ["Lockout","Rekey","New locks","Deadbolt","Smart lock"],
    fields: [
      { key: "licensed", label: "State licensed", type: "boolean", profile: true },
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      { key: "emergency", label: "24-hour lockouts", type: "boolean", profile: true },
      { key: "rekey", label: "Rekey and new locks", type: "boolean", profile: true },
      {
        key: "serviceType",
        label: "Service needed",
        type: "select",
        options: ["Locked out", "Rekey", "New lock", "Safe", "Other"],
        job: true,
        required: true,
      },
      { key: "urgent", label: "Urgent / locked out right now", type: "boolean", job: true },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "house-farm-sitter",
    name: "House / farm sitter",
    sort: 28,
    feePercent: 10,
    clientNoun: "Homeowner",
    providerNoun: "House / farm sitter",
    rateLabel: "day",
    ageGate: false,
    summary: "Someone your circles trust to stay with the house, animals, and farm while you're away.",
    subServices: ["Overnight stay","Horses","Pets","Mail and plants","Farm chores"],
    fields: [
      { key: "overnight", label: "Overnight stays", type: "boolean", profile: true },
      { key: "animals", label: "Farm animals", type: "boolean", profile: true },
      { key: "mail", label: "Mail and plants", type: "boolean", profile: true },
      { key: "references", label: "References available", type: "boolean", profile: true },
      { key: "nights", label: "Nights", type: "number", job: true, required: true },
      {
        key: "livestock",
        label: "Animals on site",
        type: "select",
        options: ["None", "Pets", "Horses", "Other livestock"],
        job: true,
      },
      { key: "notes", label: "Routine and access", type: "textarea", job: true },
    ],
  },
  {
    slug: "tutor",
    name: "Tutor",
    sort: 29,
    feePercent: 10,
    clientNoun: "Family",
    providerNoun: "Tutor",
    rateLabel: "hour",
    ageGate: false,
    summary: "Homework and subject help from tutors the families in your circles already use.",
    subServices: ["Math","Reading","Science","Test prep","Homework help","Elementary","High school"],
    fields: [
      { key: "backgroundCheck", label: "Background checked", type: "boolean", profile: true },
      { key: "inHome", label: "Comes to you", type: "boolean", profile: true },
      { key: "online", label: "Online sessions", type: "boolean", profile: true },
      { key: "subjects", label: "Subjects", type: "text", profile: true },
      { key: "subject", label: "Subject", type: "text", job: true, required: true },
      {
        key: "grade",
        label: "Grade",
        type: "select",
        options: ["Elementary", "Middle school", "High school", "College", "Adult"],
        job: true,
      },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "mobile-detailing",
    name: "Mobile detailing",
    sort: 30,
    feePercent: 10,
    clientNoun: "Client",
    providerNoun: "Detailer",
    rateLabel: "visit",
    ageGate: false,
    summary: "Cars detailed in your driveway by people your circles already book.",
    subServices: ["Full detail","Interior","Exterior wash","Ceramic coating","Pet hair","Engine bay"],
    fields: [
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      { key: "mobile", label: "Comes to you", type: "boolean", profile: true },
      { key: "interior", label: "Interior detailing", type: "boolean", profile: true },
      { key: "ceramic", label: "Ceramic coating", type: "boolean", profile: true },
      { key: "vehicle", label: "Vehicle", type: "text", job: true, required: true },
      {
        key: "serviceType",
        label: "Service",
        type: "select",
        options: ["Wash", "Interior", "Full detail", "Ceramic", "Other"],
        job: true,
        required: true,
      },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "moving-junk-removal",
    name: "Moving / junk removal",
    sort: 31,
    feePercent: 10,
    clientNoun: "Homeowner",
    providerNoun: "Mover / hauler",
    rateLabel: "visit",
    ageGate: false,
    summary: "Local moves and junk hauls from crews your circles have already used.",
    subServices: ["Junk removal","Local move","Single item","Donation drop","Appliance haul","Garage cleanout"],
    fields: [
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      { key: "junk", label: "Junk removal", type: "boolean", profile: true },
      { key: "moving", label: "Local moves", type: "boolean", profile: true },
      { key: "sameDay", label: "Same-day hauls", type: "boolean", profile: true },
      {
        key: "serviceType",
        label: "Service needed",
        type: "select",
        options: ["Junk removal", "Local move", "Single item", "Donation drop", "Other"],
        job: true,
        required: true,
      },
      { key: "notes", label: "What and where", type: "textarea", job: true },
    ],
  },
  {
    slug: "home-inspection",
    name: "Home inspection",
    sort: 32,
    feePercent: 10,
    clientNoun: "Homeowner",
    providerNoun: "Home inspector",
    rateLabel: "visit",
    ageGate: false,
    summary: "Full home inspections, 4-point, wind mitigation, and pre-listing checks from inspectors your circles trust.",
    subServices: ["Full home inspection","4-point inspection","Wind mitigation","Mold testing","Radon testing","Water quality testing","Sewer scope","Thermal imaging","Pre-listing inspection"],
    fields: [
      { key: "licensed", label: "State licensed", type: "boolean", profile: true },
      { key: "insured", label: "E&O & liability insured", type: "boolean", profile: true },
      { key: "fourPointWindMit", label: "4-point & wind mitigation", type: "boolean", profile: true },
      { key: "sameDayReport", label: "Same-day report", type: "boolean", profile: true },
      {
        key: "inspectionType",
        label: "Inspection type",
        type: "select",
        options: ["Full home inspection", "4-point & wind mitigation", "Pre-listing inspection", "New construction / phase", "Other"],
        job: true,
        required: true,
      },
      { key: "sqft", label: "Approx. sq ft", type: "number", job: true },
      { key: "notes", label: "Property details & timeline", type: "textarea", job: true },
    ],
  },
  {
    slug: "real-estate-agent",
    name: "Real estate agent",
    sort: 33,
    feePercent: 0,
    clientNoun: "Client",
    providerNoun: "Agent",
    rateLabel: "consultation",
    ageGate: false,
    summary: "Trusted buyer and seller agents your circle has worked with firsthand.",
    subServices: ["Buyer representation", "Listing / selling", "Market valuation (CMA)", "Relocation / out-of-area referral", "Investment properties", "New construction"],
    fields: [
      { key: "brokerage", label: "Brokerage", type: "text", profile: true },
      { key: "licenseNumber", label: "License number", type: "text", profile: true },
      { key: "serviceAreas", label: "Service areas", type: "text", profile: true },
      {
        key: "transactionType",
        label: "Transaction type",
        type: "select",
        options: ["Buying", "Selling", "Both", "Referral"],
        job: true,
        required: true,
      },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "loan-officer",
    name: "Loan officer / mortgage broker",
    sort: 34,
    feePercent: 0,
    clientNoun: "Client",
    providerNoun: "Loan officer",
    rateLabel: "consultation",
    ageGate: false,
    summary: "Responsive lenders and mortgage brokers your circle trusts to close on time.",
    subServices: ["Pre-approval", "Conventional loan", "FHA / VA loan", "Jumbo loan", "Refinance", "Construction / rehab loan", "HELOC"],
    fields: [
      { key: "nmlsId", label: "NMLS ID", type: "text", profile: true },
      { key: "lenderName", label: "Lender or brokerage", type: "text", profile: true },
      { key: "purchaseAndRefi", label: "Purchase and refinance", type: "boolean", profile: true },
      {
        key: "loanType",
        label: "Loan type",
        type: "select",
        options: ["Pre-approval", "Conventional loan", "FHA / VA loan", "Jumbo loan", "Refinance", "Construction / rehab loan", "HELOC"],
        job: true,
        required: true,
      },
      {
        key: "timeline",
        label: "Timeline",
        type: "select",
        options: ["This week", "This month", "1-3 months", "Just exploring"],
        job: true,
        required: true,
      },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "land-surveyor",
    name: "Land surveyor",
    sort: 35,
    feePercent: 10,
    clientNoun: "Client",
    providerNoun: "Surveyor",
    rateLabel: "survey",
    ageGate: false,
    summary: "Boundary, elevation, and lot surveys from pros your circle relies on.",
    subServices: ["Boundary survey", "Elevation certificate", "ALTA / NSPS survey", "Lot stakeout", "New construction survey", "Fence line survey"],
    fields: [
      { key: "licensed", label: "State licensed", type: "boolean", profile: true },
      { key: "rushAvailable", label: "Rush available", type: "boolean", profile: true },
      { key: "insured", label: "Insured", type: "boolean", profile: true },
      {
        key: "surveyType",
        label: "Survey type",
        type: "select",
        options: ["Boundary survey", "Elevation certificate", "ALTA / NSPS survey", "Lot stakeout", "New construction survey", "Fence line survey"],
        job: true,
        required: true,
      },
      { key: "parcelAddress", label: "Parcel address", type: "text", job: true, required: true },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "insurance-agent",
    name: "Insurance agent",
    sort: 36,
    feePercent: 0,
    clientNoun: "Client",
    providerNoun: "Insurance agent",
    rateLabel: "quote",
    ageGate: false,
    summary: "Homeowners, wind, flood, and bundled coverage from local agents your circle trusts.",
    subServices: ["Homeowners policy", "Wind / hurricane coverage", "Flood insurance", "4-point & wind-mit binder", "Landlord / investment policy", "Auto + home bundle"],
    fields: [
      { key: "agencyName", label: "Agency", type: "text", profile: true },
      { key: "independentBroker", label: "Independent broker", type: "boolean", profile: true },
      { key: "licensed", label: "State licensed", type: "boolean", profile: true },
      {
        key: "coverageNeeded",
        label: "Coverage needed",
        type: "select",
        options: ["Homeowners policy", "Wind / hurricane coverage", "Flood insurance", "4-point & wind-mit binder", "Landlord / investment policy", "Auto + home bundle"],
        job: true,
        required: true,
      },
      { key: "closingDate", label: "Closing date", type: "text", job: true },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
  {
    slug: "title-closing",
    name: "Title & closing professional",
    sort: 37,
    feePercent: 0,
    clientNoun: "Client",
    providerNoun: "Title pro",
    rateLabel: "closing",
    ageGate: false,
    summary: "Title search, escrow, and smooth closings from teams your circle vouches for.",
    subServices: ["Title search & insurance", "Escrow coordination", "Residential closing", "Refinance closing", "Mobile notary / mail-away", "FSBO closing"],
    fields: [
      { key: "titleCompany", label: "Title company", type: "text", profile: true },
      { key: "mobileClosing", label: "Mobile closings", type: "boolean", profile: true },
      { key: "escrow", label: "Handles escrow", type: "boolean", profile: true },
      {
        key: "closingType",
        label: "Closing type",
        type: "select",
        options: ["Title search & insurance", "Escrow coordination", "Residential closing", "Refinance closing", "Mobile notary / mail-away", "FSBO closing"],
        job: true,
        required: true,
      },
      { key: "targetClosingDate", label: "Target closing date", type: "text", job: true },
      { key: "notes", label: "Details", type: "textarea", job: true },
    ],
  },
];

export function categoryBySlug(slug: string) {
  return catalog.find((item) => item.slug === slug);
}

/** Preset and custom specialties, capped and de-duplicated. */
export function cleanSubServices(input: unknown): string[] {
  const raw = Array.isArray(input) ? input : typeof input === "string" ? input.split(",") : [];
  const out: string[] = [];
  for (const item of raw) {
    const text = String(item).trim().replace(/\s+/g, " ").slice(0, 48);
    if (!text) continue;
    if (out.some((existing) => existing.toLowerCase() === text.toLowerCase())) continue;
    out.push(text);
    if (out.length >= 12) break;
  }
  return out;
}

export function readSubServices(profile: unknown): string[] {
  if (!profile || typeof profile !== "object" || Array.isArray(profile)) return [];
  return cleanSubServices((profile as { subServices?: unknown }).subServices);
}

/** Full category menus stay alphabetical so a long catalog still scans. */
export function byName<T extends { name: string }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.name.localeCompare(b.name, "en"));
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
