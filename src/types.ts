import type { ProScore } from "../shared/score";
import type { VouchTag, VouchTagRollup } from "../shared/vouch";

export type { VouchTag, VouchTagRollup };

export type Role = "parent" | "sitter" | "admin";

export type User = {
  id: string;
  name: string;
  firstName?: string;
  lastName?: string;
  role: Role;
  photoUrl: string | null;
  city: string | null;
  state: string | null;
  bio: string | null;
  age: number | null;
  hourlyRateCents: number | null;
  pricingMode?: "hourly" | "per_job" | "estimate";
  priceMinCents?: number | null;
  priceMaxCents?: number | null;
  estimateNote?: string | null;
  priceLabel?: string;
  cpr: boolean;
  firstAid: boolean;
  transportation: boolean;
  pets: boolean;
  maxKids: number | null;
  verificationStatus: string;
  rating: number | null;
  ratingCount: number;
  phone?: string | null;
  accountStatus?: string;
  consentUrl?: string | null;
  dateOfBirth?: string | null;
  coiStatus?: string | null;
  teenPro?: boolean;
  discoverableOutsideCircles?: boolean;
  minorPro?: boolean;
  circleCount?: number;
  facebookUrl?: string | null;
  instagramUrl?: string | null;
  licensed?: boolean;
  insured?: boolean;
  licenseVerified?: boolean;
  licenseType?: string | null;
  insuredThrough?: string | null;
  coiExpiresOn?: string | null;
  coiCoverageType?: string | null;
  coiExpired?: boolean;
  coiExpiring?: boolean;
  inspectbidOptIn?: boolean;
  hasLicenseDocument?: boolean;
  hasCoiDocument?: boolean;
  licenseNumber?: string | null;
  licenseState?: string | null;
  insuranceCarrier?: string | null;
  priceRangeLabel?: string | null;
  freeEstimates?: boolean;
  typicalReply?: string | null;
  typicalReplyLabel?: string | null;
  address?: string | null;
  zip?: string | null;
  household?: string | null;
  shortNameOnly?: boolean;
  email?: string;
  stripeAccountId?: string | null;
  authProvider?: string;
  onboardingSeen?: boolean;
  cardLast4?: string | null;
  businessName?: string | null;
  companyName?: string | null;
  website?: string | null;
  careOnly?: boolean;
  topPro?: boolean;
  topProEligible?: boolean;
  showTopProBadge?: boolean;
  vouchTags?: VouchTagRollup[];
  license?: string | null;
  brokerage?: string | null;
  areaLine?: string | null;
  areaNote?: string | null;
  createdAt?: string | null;
  serviceArea?: {
    places: { kind: "city" | "county"; name: string }[];
    zips: string[];
    radiusMiles: number | null;
    baseZip: string | null;
    note: string | null;
  } | null;
} & Partial<ProScore>;

export type Child = {
  id: string;
  name: string;
  age: number | null;
  gender?: "boy" | "girl" | "" | null;
  allergies: string;
  medications: string;
  notes: string;
  bedtime: string;
};

export type Review = {
  id: string;
  stars: number;
  body: string;
  photoUrl?: string | null;
  createdAt: string;
  authorId?: string;
  authorName: string;
  authorRole?: string;
  subjectId?: string;
};

export type Booking = {
  id: string;
  clubId: string | null;
  clubName: string | null;
  category: string;
  categoryName: string | null;
  kind: "open_post" | "direct_request" | string;
  status: string;
  date: string;
  startTime: string;
  endTime: string;
  homeBy: string | null;
  kidsCount: number;
  kids: Child[] | null;
  requirements: string;
  instructions: string | null;
  hourlyRateCents: number;
  totalCents: number;
  pricingMode?: string;
  parent: { id: string; name: string; phone: string | null; photoUrl: string | null };
  provider: { id: string; name: string; phone: string | null; photoUrl: string | null } | null;
  address: string | null;
  neighborhood?: string | null;
  city?: string | null;
  zip?: string | null;
  paymentStatus: string;
  paymentProvider: string | null;
  paymentIntentId: string | null;
  platformFeeCents?: number | null;
  providerPayoutCents?: number | null;
  feePreview?: { percent: number; feeCents: number; payoutCents: number; settled: boolean } | null;
  myReview: { stars: number; body: string } | null;
  reviews: Review[];
  canAccept: boolean;
  canRespond?: boolean;
  enRouteEtaMinutes?: number | null;
  enRouteEtaTime?: string | null;
  enRouteAt?: string | null;
  stillVouch?: StillVouch | null;
  wrap?: { completed: number } | null;
  access: string;
  createdAt: string;
  details?: Record<string, string | number | boolean>;
  tipCents?: number;
  refundCents?: number;
  payoutStatus?: string;
  quotes?: { id: string; providerId: string; providerName: string; amountCents: number; message: string; status: string }[];
  completionSummary?: string | null;
  completionPhoto?: string | null;
  sharedToCircle?: boolean;
};

export type FieldDef = {
  key: string;
  label: string;
  type: "text" | "textarea" | "number" | "boolean" | "select";
  required?: boolean;
  options?: string[];
  help?: string;
  profile?: boolean;
  job?: boolean;
};

export type ServiceCategory = {
  slug: string;
  name: string;
  active: boolean;
  clientNoun: string;
  providerNoun: string;
  rateLabel: string;
  ageGate: boolean;
  summary: string;
  fields: FieldDef[];
  subServices?: string[];
};

export type CirclePro = {
  id: string;
  name: string;
  companyName?: string | null;
  service?: string | null;
  topPro?: boolean;
  vouchCount?: number;
};

export type ClubSummary = {
  id: string;
  name: string;
  description: string;
  category: string;
  categoryName: string;
  city: string | null;
  area?: string | null;
  color?: string | null;
  pros?: CirclePro[];
  members?: { id: string; name: string; createdAt?: string | null }[];
  unreadCount?: number;
  customersServedCount?: number;
  isAdmin: boolean;
  memberCount: number | null;
  sitterCount: number;
  kind?: "friends" | "business" | "agents";
  businessName?: string | null;
  joinPolicy?: "auto" | "approval";
  invitePolicy?: "members" | "owners";
};

export type StillVouch = {
  eligible: boolean;
  decision: "yes" | "later" | null;
  verifiedAt: string | null;
  recentVouches: number;
};

export type MorningSummary = {
  greeting: string;
  overnightVouches: number;
  overnight: { id: string; name: string; body: string; at: string }[];
  pendingRequests: number;
  todayJobs: number;
};

export type Config = {
  googleConfigured: boolean;
  demoMode?: boolean;
  demoResetOpen?: boolean;
  paymentsMode: "stripe" | "mock";
  apple: "off" | "on" | "stub";
  mailer?: string;
  backgroundCheck?: string;
  stripePublishableKey: string | null;
  domain: string;
};

export type Me = {
  user: User;
  children: Child[];
  reviews: Review[];
};
