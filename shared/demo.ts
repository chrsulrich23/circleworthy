import { brand } from "./brand";

/** Demo seats. Seed data and the sign-in screen both use this list. */
export const demoPassword = "reliakin";

export type DemoRole = "parent" | "sitter" | "admin";

export type DemoAccount = {
  id: string;
  name: string;
  email: string;
  role: DemoRole;
  detail: string;
  featured?: boolean;
};

export const demoAccounts: DemoAccount[] = [
  {
    id: "usr_chris",
    name: "Chris Ulrich",
    email: "chris@ocala.example",
    role: "parent",
    detail: "Parent · Ocala East Neighbors & Horse Country",
    featured: true,
  },
  {
    id: "usr_bob",
    name: "Bob Smith",
    email: "bob@ocala.example",
    role: "parent",
    detail: "Parent · Ocala East Neighbors",
  },
  {
    id: "usr_maya",
    name: "Maya Alvarez",
    email: "maya@ocala.example",
    role: "parent",
    detail: "Parent · signs in with Google in the demo",
  },
  {
    id: "usr_priya",
    name: "Priya Patel",
    email: "priya@ocala.example",
    role: "parent",
    detail: "Parent · runs Horse Country Friends",
  },
  {
    id: "usr_sarah",
    name: "Sarah Bennett",
    email: "sarah@sitters.example",
    role: "sitter",
    detail: "Sitter · CPR, car, $18/hr",
  },
  {
    id: "usr_jess",
    name: "Jess Morales",
    email: "jess@sitters.example",
    role: "sitter",
    detail: "Sitter · bedtime pro, no car",
  },
  {
    id: "usr_nicole",
    name: "Nicole Hart",
    email: "nicole@sitters.example",
    role: "sitter",
    detail: "Sitter · Saturdays, older kids",
  },
  {
    id: "usr_aiden",
    name: "Aiden Brooks",
    email: "aiden@sitters.example",
    role: "sitter",
    detail: "Sitter · weekends, bigger groups",
  },
  {
    id: "usr_lauren",
    name: "Lauren Chen",
    email: "lauren@sitters.example",
    role: "sitter",
    detail: "Sitter · outside your circles",
  },
  {
    id: "usr_lauren_hale",
    name: "Lauren Hale",
    email: "lauren@ocala.example",
    role: "parent",
    detail: "Agent · Noble Agent Partners",
  },
  {
    id: "usr_ana",
    name: "Ana Ruiz",
    email: "ana@ocala.example",
    role: "parent",
    detail: "Client · lawn, plumbing, and the other trades",
  },
  {
    id: "usr_diego",
    name: "Diego Ramos",
    email: "diego@pros.example",
    role: "sitter",
    detail: "Lawn pro · SE 46th",
  },
  {
    id: "usr_helen",
    name: "Helen Cho",
    email: "helen@pros.example",
    role: "sitter",
    detail: "Plumber · licensed",
    featured: true,
  },
  {
    id: "usr_marcus",
    name: "Marcus Webb",
    email: "marcus@pros.example",
    role: "sitter",
    detail: "Painter · interiors",
  },
  {
    id: "usr_lila",
    name: "Lila Nguyen",
    email: "lila@pros.example",
    role: "sitter",
    detail: "Pool tech · weekly cleans",
  },
  {
    id: "usr_owen",
    name: "Owen Blake",
    email: "owen@pros.example",
    role: "sitter",
    detail: "Handyman · brings tools",
  },
  {
    id: "usr_rosa",
    name: "Rosa Delgado",
    email: "rosa@pros.example",
    role: "sitter",
    detail: "Mobile mechanic",
  },
  {
    id: "usr_holly",
    name: "Holly Grant",
    email: "holly@pros.example",
    role: "sitter",
    detail: "Dog sitter · overnight and drop-ins",
  },
  {
    id: "usr_wes",
    name: "Wes Calder",
    email: "wes@pros.example",
    role: "sitter",
    detail: "Well tech · pumps and water tests",
  },
  {
    id: "usr_rita",
    name: "Rita Navarro",
    email: "rita@pros.example",
    role: "sitter",
    detail: "Roofer · licensed & insured",
  },
  {
    id: "usr_dale",
    name: "Dale Brennan",
    email: "dale@pros.example",
    role: "sitter",
    detail: "Home inspector · 4-point and mold",
  },
  {
    id: "usr_admin",
    name: "Platform Admin",
    email: `admin@${brand.domain}`,
    role: "admin",
    detail: "Users, providers, fees, and disputes",
    featured: true,
  },
];

/** One-tap pro seats shown on the service-pro signup screen in demo mode. */
export const proDemoAccounts: DemoAccount[] = [
  {
    id: "usr_helen",
    name: "Helen Cho",
    email: "helen@pros.example",
    role: "sitter",
    detail: "Plumber · licensed trade pro",
  },
  {
    id: "usr_rita",
    name: "Rita Navarro",
    email: "rita@pros.example",
    role: "sitter",
    detail: "Roofer · licensed & insured trade pro",
  },
  {
    id: "usr_dale",
    name: "Dale Brennan",
    email: "dale@pros.example",
    role: "sitter",
    detail: "Home inspector · 4-point and mold",
  },
];
