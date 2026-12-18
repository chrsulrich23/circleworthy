export type Role = "parent" | "sitter" | "admin";

export type User = {
  id: string;
  name: string;
  role: Role;
  photoUrl: string | null;
  city: string | null;
  state: string | null;
  bio: string | null;
  age: number | null;
  hourlyRateCents: number | null;
  cpr: boolean;
  firstAid: boolean;
  transportation: boolean;
  pets: boolean;
  maxKids: number | null;
  verificationStatus: string;
  rating: number | null;
  ratingCount: number;
  phone?: string | null;
  address?: string | null;
  zip?: string | null;
  household?: string | null;
  email?: string;
  stripeAccountId?: string | null;
  authProvider?: string;
  onboardingSeen?: boolean;
  cardLast4?: string | null;
  businessName?: string | null;
  license?: string | null;
  brokerage?: string | null;
};

export type Child = {
  id: string;
  name: string;
  age: number | null;
  allergies: string;
  medications: string;
  notes: string;
  bedtime: string;
};

export type Review = {
  id: string;
  stars: number;
  body: string;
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
  parent: { id: string; name: string; phone: string | null; photoUrl: string | null };
  provider: { id: string; name: string; phone: string | null; photoUrl: string | null } | null;
  address: string | null;
  paymentStatus: string;
  paymentProvider: string | null;
  paymentIntentId: string | null;
  platformFeeCents?: number | null;
  providerPayoutCents?: number | null;
  feePreview?: { percent: number; feeCents: number; payoutCents: number; settled: boolean } | null;
  myReview: { stars: number; body: string } | null;
  reviews: Review[];
  canAccept: boolean;
  access: string;
  createdAt: string;
  details?: Record<string, string | number | boolean>;
  tipCents?: number;
  refundCents?: number;
  payoutStatus?: string;
  quotes?: { id: string; providerId: string; providerName: string; amountCents: number; message: string; status: string }[];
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
};

export type ClubSummary = {
  id: string;
  name: string;
  description: string;
  category: string;
  categoryName: string;
  city: string | null;
  isAdmin: boolean;
  memberCount: number | null;
  sitterCount: number;
  kind?: "friends" | "business" | "agents";
  businessName?: string | null;
  joinPolicy?: "auto" | "approval";
  invitePolicy?: "members" | "owners";
};

export type Config = {
  googleConfigured: boolean;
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
