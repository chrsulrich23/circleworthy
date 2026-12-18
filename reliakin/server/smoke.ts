import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { demoAccounts, demoPassword } from "../shared/demo.ts";

const port = 8799;
const base = `http://127.0.0.1:${port}`;
const dir = mkdtempSync(path.join(tmpdir(), "reliakin-"));
const dbPath = path.join(dir, "smoke.sqlite");

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}

async function ready() {
  const started = Date.now();
  while (Date.now() - started < 15000) {
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) return;
    } catch {
      /* server still booting */
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error("API did not start");
}

async function call(pathname: string, opts: { method?: string; token?: string; body?: unknown } = {}) {
  const res = await fetch(`${base}${pathname}`, {
    method: opts.method ?? (opts.body ? "POST" : "GET"),
    headers: {
      ...(opts.body ? { "Content-Type": "application/json" } : {}),
      ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  return { status: res.status, data };
}

async function login(email: string) {
  const res = await call("/api/auth/login", { body: { email, password: demoPassword } });
  assert(res.status === 200, `login ${email}: ${res.status} ${res.data.error}`);
  return res.data.token as string;
}

const feeKeys = ["platformFeeCents", "providerPayoutCents", "feePreview", "feeCents", "feePercent", "payoutCents"];

function assertNoFee(value: unknown, label: string) {
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    for (const [key, child] of Object.entries(node as Record<string, unknown>)) {
      assert(!feeKeys.includes(key), `${label} includes ${key}`);
      walk(child);
    }
  };
  walk(value);
}

async function main() {
  const child: ChildProcess = spawn(process.execPath, ["node_modules/tsx/dist/cli.mjs", "server/index.ts"], {
    cwd: process.cwd(),
    detached: true,
    env: {
      ...process.env,
      PORT: String(port),
      DATABASE_PATH: dbPath,
      STRIPE_SECRET_KEY: "",
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
      PLATFORM_FEE_PERCENT: "10",
      PUBLIC_URL: base,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let logs = "";
  child.stdout?.on("data", (chunk) => {
    logs += chunk.toString();
  });
  child.stderr?.on("data", (chunk) => {
    logs += chunk.toString();
  });
  try {
    await ready();
    const health = await call("/api/health");
    assert(health.data.name === "ReliaKin", `name ${health.data.name}`);
    assert(health.data.tagline === "The people your friends already trust.", "tagline");
    assert(!JSON.stringify(health.data).includes("Trusted Circle"), "old name leaked");

    const bad = await call("/api/auth/login", { body: { email: "chris@ocala.example", password: "nope" } });
    assert(bad.status === 401, "bad password");

    const chris = await login("chris@ocala.example");
    const home = await call("/api/home", { token: chris });
    assert(home.data.clubs.length === 4, "chris clubs");
    assert(home.data.clubs.some((club: { id: string }) => club.id === "club_noble"), "noble club");
    assert(home.data.children.length === 3, "chris kids");
    const sheet = await call("/api/bookings/book_sarah_chris", { token: chris });
    assert(sheet.data.booking.instructions.includes("Outback"), "job sheet notes");
    assert(sheet.data.booking.kids.some((kid: { allergies: string }) => kid.allergies === "Peanuts"), "allergy");

    const bob = await login("bob@ocala.example");
    const redacted = await call("/api/bookings/book_sarah_chris", { token: bob });
    assert(redacted.data.booking.instructions === null, "club parent should not see private notes");
    assert(redacted.data.booking.address === null, "address stays private");

    const posted = await call("/api/clubs/club_east/jobs", {
      token: chris,
      body: {
        date: "2026-12-28",
        startTime: "18:00",
        endTime: "22:00",
        homeBy: "22:00",
        childIds: ["child_jonny", "child_mikey"],
        requirements: "Peanut-free",
        instructions: "Lasagna is in the fridge.",
        hourlyRateCents: 1800,
      },
    });
    assert(posted.status === 201, `post job ${posted.data.error}`);
    assert(posted.data.booking.totalCents === 7200, `total ${posted.data.booking.totalCents}`);
    const jobId = posted.data.booking.id as string;

    const sarah = await login("sarah@sitters.example");
    const offerings = await call("/api/offerings", { token: sarah });
    assert(offerings.data.offerings.some((job: { id: string }) => job.id === jobId), "sarah sees the offer");
    const accepted = await call(`/api/bookings/${jobId}/accept`, { method: "POST", token: sarah });
    assert(accepted.data.booking.status === "confirmed", "accepted");
    const started = await call(`/api/bookings/${jobId}/start`, { method: "POST", token: sarah });
    assert(started.data.booking.status === "in_progress", "started");
    const privateSheet = await call(`/api/bookings/${jobId}`, { token: sarah });
    assert(privateSheet.data.booking.instructions.includes("Lasagna"), "sitter sees notes after accept");
    assert(privateSheet.data.booking.address.includes("46th"), "sitter sees address");
    const done = await call(`/api/bookings/${jobId}/complete`, { method: "POST", token: sarah });
    assert(done.data.booking.status === "completed", "completed");

    const declinedPay = await call(`/api/bookings/${jobId}/pay`, {
      token: chris,
      body: { cardNumber: "4000000000000002", exp: "12/34", cvc: "123" },
    });
    assert(declinedPay.status === 402, "bad card declined");
    const paid = await call(`/api/bookings/${jobId}/pay`, {
      token: chris,
      body: { cardNumber: "4242 4242 4242 4242", exp: "12/34", cvc: "123" },
    });
    assert(paid.status === 200, `pay ${paid.data.error}`);
    assert(paid.data.provider === "mock", "mock payments");
    assert(paid.data.booking.status === "paid", "paid status");
    assertNoFee(paid.data, "client pay response");
    const clientBooking = await call(`/api/bookings/${jobId}`, { token: chris });
    assert(clientBooking.data.booking.status === "paid", "client booking");
    assertNoFee(clientBooking.data, "client booking");
    const providerBooking = await call(`/api/bookings/${jobId}`, { token: sarah });
    assert(providerBooking.data.booking.platformFeeCents === 720, "provider sees 10 percent fee");
    assert(providerBooking.data.booking.providerPayoutCents === 6480, "provider sees payout");

    const parentReview = await call(`/api/bookings/${jobId}/review`, {
      token: chris,
      body: { stars: 5, body: "Showed up early and handled the peanut allergy." },
    });
    assert(parentReview.status === 201, "parent review");
    const sitterReview = await call(`/api/bookings/${jobId}/review`, {
      token: sarah,
      body: { stars: 5, body: "Clear notes and home on time." },
    });
    assert(sitterReview.data.booking.status === "reviewed", "both reviews close the job");
    const again = await call(`/api/bookings/${jobId}/review`, {
      token: chris,
      body: { stars: 4, body: "Second try" },
    });
    assert(again.status === 409, "no double review");

    const outsider = await call("/api/auth/register", {
      body: { name: "Sam Outsider", email: "sam@example.com", password: "reliakin", role: "parent" },
    });
    const blocked = await call(`/api/bookings/${jobId}/review`, {
      token: outsider.data.token,
      body: { stars: 5, body: "I did not book this." },
    });
    assert(blocked.status === 403, "only the booking parent can review");
    const secret = await call("/api/clubs/club_east", { token: outsider.data.token });
    assert(secret.status === 403, "club is private");

    const searchIn = await call("/api/search?scope=in", { token: chris });
    assert(searchIn.data.sitters.some((s: { id: string }) => s.id === "usr_sarah"), "sarah in clubs");
    assert(!searchIn.data.sitters.some((s: { id: string }) => s.id === "usr_lauren"), "lauren not in");
    const searchOut = await call("/api/search?scope=out&cpr=1&transport=1", { token: chris });
    assert(searchOut.data.sitters.some((s: { id: string }) => s.id === "usr_lauren"), "lauren outside");
    assert(!searchOut.data.sitters.some((s: { id: string }) => s.id === "usr_sarah"), "sarah not outside");

    const invite = await call("/api/clubs/club_east/invites", {
      token: chris,
      body: { role: "parent", name: "Jordan Blake", email: "jordan@example.com" },
    });
    assert(invite.data.url.includes("/invite/"), "invite link");
    assert(String(invite.data.sampleMessage).includes("ReliaKin"), "invite uses the product name");
    const joined = await call(`/api/invites/${invite.data.token}/accept`, { method: "POST", token: outsider.data.token });
    assert(joined.status === 200 && joined.data.clubId === "club_east", `accepted invite ${joined.status} ${joined.data.error ?? ""}`);
    const seen = await call("/api/clubs/club_east", { token: outsider.data.token });
    assert(seen.status === 200, "new member sees the club");

    const block = await call("/api/availability", {
      token: sarah,
      body: { day: 1, startTime: "17:00", endTime: "21:00" },
    });
    assert(block.status === 201, "availability");

    const outside = await call("/api/sitters/usr_lauren/request", {
      token: chris,
      body: {
        date: "2026-12-29",
        startTime: "17:00",
        endTime: "21:00",
        childIds: ["child_caroline"],
        hourlyRateCents: 2200,
        requirements: "Older kid, homework.",
        instructions: "Caroline can heat leftovers.",
      },
    });
    assert(outside.status === 201, `outside request ${outside.data.error}`);
    const lauren = await login("lauren@sitters.example");
    const decline = await call(`/api/bookings/${outside.data.booking.id}/decline`, { method: "POST", token: lauren });
    assert(decline.data.booking.status === "declined", "declined");

    const magic = await call("/api/auth/magic", { body: { email: "chris@ocala.example" } });
    assert(magic.data.previewUrl.includes("/magic?token="), "magic preview");
    const consumed = await call("/api/auth/magic/consume", { body: { token: magic.data.token } });
    assert(consumed.data.user.email === "chris@ocala.example", "magic signs in");

    const google = await call("/api/auth/google/demo", { method: "POST" });
    assert(google.data.user.email === "maya@ocala.example", "demo google");
    const apple = await call("/api/auth/apple", { method: "POST" });
    assert(apple.status === 400 && apple.data.configured === false, "apple stays off without keys");

    const admin = await login(demoAccounts.find((account) => account.role === "admin")!.email);
    const summary = await call("/api/admin/summary", { token: admin });
    assert(summary.data.counts.clubs === 10, "admin clubs");
    const live = ["babysitting", "lawn", "plumbing", "painting", "pool", "handyman", "mechanic"];
    assert(
      live.every((slug) => summary.data.categories.some((c: { slug: string; active: boolean }) => c.slug === slug && c.active)),
      "every category is live",
    );
    assert(summary.data.categories.find((c: { slug: string; feePercent: number }) => c.slug === "plumbing")?.feePercent === 12, "plumbing fee");
    const adminBooking = await call(`/api/bookings/${jobId}`, { token: admin });
    assert(adminBooking.data.booking.platformFeeCents === 720, "admin sees fee");
    const publicCategories = await call("/api/categories");
    assertNoFee(publicCategories.data, "public categories");
    const sitterPost = await call("/api/clubs/club_east/jobs", { token: sarah, body: {} });
    assert(sitterPost.status === 403, "sitter cannot post a job");

    const ana = await login("ana@ocala.example");
    const diego = await login("diego@pros.example");
    const lawnJob = await call("/api/clubs/club_lawn/jobs", {
      token: ana,
      body: {
        date: "2026-12-28",
        startTime: "09:00",
        endTime: "10:00",
        hourlyRateCents: 4500,
        requirements: "Back yard only.",
        details: { lotSqft: 6000, terrain: "Flat", clippings: "Mulch" },
      },
    });
    assert(lawnJob.status === 201, `lawn post ${lawnJob.data.error}`);
    const lawnId = lawnJob.data.booking.id as string;
    const quote = await call(`/api/bookings/${lawnId}/quotes`, {
      token: diego,
      body: { amountCents: 5500, message: "Includes edging." },
    });
    assert(quote.status === 201, `quote ${quote.data.error}`);
    const quoteId = quote.data.booking.quotes[0].id as string;
    const tookQuote = await call(`/api/quotes/${quoteId}/accept`, { method: "POST", token: ana });
    assert(tookQuote.data.booking.status === "confirmed" && tookQuote.data.booking.totalCents === 5500, "quote accepted");
    const held = await call(`/api/bookings/${lawnId}/pay`, {
      token: ana,
      body: { cardNumber: "4242424242424242", exp: "12/30", cvc: "123" },
    });
    assert(held.data.held === true && held.data.booking.paymentStatus === "authorized", `hold ${held.data.error}`);
    assertNoFee(held.data, "client hold");
    const providerHold = await call(`/api/bookings/${lawnId}`, { token: diego });
    assert(providerHold.data.booking.feePreview.feeCents === 550, "provider sees lawn fee 10%");
    await call(`/api/bookings/${lawnId}/start`, { method: "POST", token: diego });
    const finished = await call(`/api/bookings/${lawnId}/complete`, { method: "POST", token: diego });
    assert(finished.data.booking.status === "paid", `capture on complete ${finished.data.error ?? finished.data.booking.status}`);
    const providerReceipt = await call(`/api/bookings/${lawnId}/receipt`, { token: diego });
    assert(providerReceipt.data.receipt.events.some((event: { kind: string }) => event.kind === "payout"), "payout event");
    assert(providerReceipt.data.receipt.feeCents === 550, "provider receipt fee");
    const anaReview = await call(`/api/bookings/${lawnId}/review`, {
      token: ana,
      body: { stars: 5, body: "Edges were clean." },
    });
    assert(anaReview.status === 201, "client review");
    await call(`/api/bookings/${lawnId}/review`, { token: diego, body: { stars: 5, body: "Easy yard." } });
    const tip = await call(`/api/bookings/${lawnId}/tip`, {
      token: ana,
      body: { amountCents: 500, cardNumber: "4242424242424242" },
    });
    assert(tip.status === 200 && tip.data.booking.tipCents === 500, `tip ${tip.data.error}`);
    assertNoFee(tip.data, "client tip response");
    const receipt = await call(`/api/bookings/${lawnId}/receipt`, { token: ana });
    assert(receipt.data.receipt.serviceCents === 5500, "client receipt service");
    assert(receipt.data.receipt.tipCents === 500, "client receipt tip");
    assert(receipt.data.receipt.totalCents === 6000, "client receipt total");
    assertNoFee(receipt.data, "client receipt");
    const earnings = await call("/api/me/earnings", { token: diego });
    assert(earnings.data.payoutsCents >= 4950, "diego earnings");
    assert(earnings.data.feesCents >= 550, "provider earnings show the fee");

    const later = await call("/api/clubs/club_lawn/jobs", {
      token: ana,
      body: {
        date: "2027-06-01",
        startTime: "09:00",
        endTime: "10:00",
        hourlyRateCents: 4500,
        details: { lotSqft: 6000, terrain: "Flat", clippings: "Bag" },
      },
    });
    const laterId = later.data.booking.id as string;
    const laterQuote = await call(`/api/bookings/${laterId}/quotes`, { token: diego, body: { amountCents: 4500, message: "Same as last time." } });
    await call(`/api/quotes/${laterQuote.data.booking.quotes[0].id}/accept`, { method: "POST", token: ana });
    await call(`/api/bookings/${laterId}/pay`, {
      token: ana,
      body: { cardNumber: "4242424242424242", exp: "12/30", cvc: "123" },
    });
    const cancelled = await call(`/api/bookings/${laterId}/cancel`, { method: "POST", token: ana });
    assert(cancelled.data.booking.paymentStatus === "refunded", `full void ${cancelled.data.error ?? cancelled.data.cancellation?.reason}`);

    const vouch = await call("/api/vouches", {
      token: ana,
      body: { clubId: "club_lawn", providerId: "usr_diego", body: "Shows up when he says he will." },
    });
    assert(vouch.status === 201, `vouch ${vouch.status} ${vouch.data.error}`);
    const trust = await call("/api/sitters/usr_diego", { token: ana });
    assert(trust.data.trust.vouches.length >= 1, "vouch is visible");
    const thread = await call("/api/threads", {
      token: ana,
      body: { bookingId: lawnId, body: "Gate will be unlocked." },
    });
    assert(thread.status === 201, `message ${thread.data.error}`);

    const dispute = await call(`/api/bookings/${lawnId}/dispute`, { token: ana, body: { body: "Testing the dispute queue." } });
    assert(dispute.status === 201, "dispute");
    const fee = await call("/api/admin/categories/mechanic", { method: "PATCH", token: admin, body: { feePercent: 9 } });
    assert(fee.status === 200 && fee.data.feePercent === 9, "admin fee");
    const reports = await call("/api/reports", {
      token: ana,
      body: { targetType: "user", targetId: "usr_diego", reason: "Smoke report, please dismiss." },
    });
    assert(reports.status === 201, "report");
    const analytics = await call("/api/admin/analytics", { token: admin });
    assert(analytics.data.openDisputes >= 1 && analytics.data.byCategory.length === 7, "analytics");

    const meBefore = await call("/api/me", { token: chris });
    assert(meBefore.data.user.onboardingSeen === false, "onboarding starts unseen");
    const seenFlag = await call("/api/me/onboarding", { method: "POST", token: chris, body: { seen: true } });
    assert(seenFlag.status === 200 && seenFlag.data.user.onboardingSeen === true, "onboarding seen");
    const meAfter = await call("/api/me", { token: chris });
    assert(meAfter.data.user.onboardingSeen === true, "onboarding stays seen");
    const booked = await call("/api/book", {
      token: chris,
      body: {
        providerId: "usr_sarah",
        category: "babysitting",
        clubId: "club_east",
        date: "2026-12-20",
        startTime: "18:00",
        endTime: "22:00",
        childIds: ["child_jonny"],
        hourlyRateCents: 1800,
        requirements: "Peanut-free",
        instructions: "Home by bedtime.",
        cardNumber: "4242424242424242",
        exp: "12/34",
        cvc: "123",
      },
    });
    assert(booked.status === 201 && booked.data.held === true, `book ${booked.data.error}`);
    assert(booked.data.booking.status === "confirmed" && booked.data.booking.paymentStatus === "authorized", "confirmed hold");
    assertNoFee(booked.data, "book flow");
    assert(booked.data.cardLast4 === "4242", "remembers card");
    const meCard = await call("/api/me", { token: chris });
    assert(meCard.data.user.cardLast4 === "4242", "card last4 saved");

    const preview = await call("/api/invites/noble-customers");
    assert(preview.status === 200 && preview.data.memberCount >= 2 && preview.data.providerCount >= 1, "invite preview counts");
    assert(preview.data.inviterName && preview.data.clubName, "invite preview names");
    await call("/api/clubs/club_east", { method: "PATCH", token: chris, body: { joinPolicy: "approval" } });
    const gated = await call("/api/clubs/club_east/invites", { token: chris, body: { role: "parent", name: "Casey Wait" } });
    const casey = await call("/api/auth/register", {
      body: { name: "Casey Wait", email: "casey@example.com", password: "reliakin", role: "parent" },
    });
    const waiting = await call(`/api/invites/${gated.data.token}/accept`, { method: "POST", token: casey.data.token });
    assert(waiting.status === 200 && waiting.data.pending === true, `approval hold ${waiting.data.error}`);
    const stillOut = await call("/api/clubs/club_east", { token: casey.data.token });
    assert(stillOut.status === 403, "pending member stays out");
    const ownerView = await call("/api/clubs/club_east", { token: chris });
    const requestId = ownerView.data.requests.find((item: { name: string }) => item.name === "Casey Wait").id;
    const approved = await call(`/api/clubs/club_east/requests/${requestId}`, { method: "POST", token: chris, body: { action: "approve" } });
    assert(approved.status === 200, "owner approves");
    const nowIn = await call("/api/clubs/club_east", { token: casey.data.token });
    assert(nowIn.status === 200, "approved member sees the club");
    await call("/api/clubs/club_east", { method: "PATCH", token: chris, body: { joinPolicy: "auto" } });
    const doomed = await call("/api/clubs/club_east/invites", { token: chris, body: { role: "parent" } });
    await call(`/api/clubs/club_east/invites/${doomed.data.token}/revoke`, { method: "POST", token: chris });
    const revoked = await call(`/api/invites/${doomed.data.token}/accept`, { method: "POST", token: casey.data.token });
    assert(revoked.status === 400, "revoked invite");

    const noble = await call("/api/clubs/club_noble", { token: chris });
    assert(noble.data.club.kind === "business" && noble.data.members.some((member: { id: string }) => member.id === "usr_maya"), "owner sees customers");
    const maya = await login("maya@ocala.example");
    const mayaNoble = await call("/api/clubs/club_noble", { token: maya });
    assert(mayaNoble.status === 200 && mayaNoble.data.members.length === 0, "customer cannot list members");
    assert(!JSON.stringify(mayaNoble.data.members).includes("usr_chris"), "customer list hides the owner");
    const mayaInvite = await call("/api/clubs/club_noble/invites", { token: maya, body: { role: "parent" } });
    assert(mayaInvite.status === 403, "customers cannot invite a business club");
    const bulk = await call("/api/clubs/club_noble/invites/bulk", {
      token: chris,
      body: { csv: "one@example.com,two@example.com" },
    });
    assert(bulk.status === 201 && bulk.data.sent === 2, "bulk invites");
    assert(String(bulk.data.message).includes("Need help with the repairs from your inspection report?"), "bulk message");

    const agent = await login("lauren@ocala.example");
    const laurenMe = await call("/api/me", { token: agent });
    assert(laurenMe.data.user.brokerage === "Hale Realty", "agent profile");
    const agentHome = await call("/api/home", { token: agent });
    const agentRow = agentHome.data.clubs.find((club: { id: string }) => club.id === "club_noble_agents");
    assert(agentRow?.kind === "agents" && agentRow.memberCount === null && agentRow.sitterCount >= 1, "agent home hides the roster");
    const agentClub = await call("/api/clubs/club_noble_agents", { token: agent });
    assert(agentClub.status === 200 && agentClub.data.members.length === 0, "agent cannot list other agents");
    assert(agentClub.data.providers.some((pro: { recommendedBy?: string }) => String(pro.recommendedBy).includes("Noble")), "recommended badge");
    const customers = await call("/api/clubs/club_noble", { token: agent });
    assert(customers.status === 200 && customers.data.members.length === 0, "agent cannot list customers");
    assert(!JSON.stringify(customers.data).includes("Maya"), "agent payload hides customers");
    const otherAgent = await call("/api/auth/register", {
      body: { name: "Ava Agent", email: "ava.agent@example.com", password: "reliakin", role: "parent" },
    });
    const agentInvite = await call("/api/clubs/club_noble_agents/invites", { token: chris, body: { role: "parent", name: "Ava Agent" } });
    await call(`/api/invites/${agentInvite.data.token}/accept`, { method: "POST", token: otherAgent.data.token });
    const hiddenAgents = await call("/api/clubs/club_noble_agents", { token: agent });
    assert(!JSON.stringify(hiddenAgents.data.members).includes("Ava"), "agent cannot see the other agent");
    const agentMessage = await call("/api/threads", {
      token: agent,
      body: { clubId: "club_noble_agents", memberId: otherAgent.data.user.id, body: "Are you free?" },
    });
    assert(agentMessage.status === 403, "agents cannot message each other");
    const customerMessage = await call("/api/threads", {
      token: agent,
      body: { clubId: "club_noble", memberId: "usr_maya", body: "Hi Maya" },
    });
    assert(customerMessage.status === 403, "agent cannot message a customer");
    const referred = await call("/api/clubs/club_noble_agents/refer", {
      token: agent,
      body: { email: "client.pat@example.com", name: "Pat Client" },
    });
    assert(referred.status === 201 && referred.data.referrerId === laurenMe.data.user.id, "invite records the agent");
    assert(referred.data.clubId === "club_noble", "referral joins the customer club");
    const pat = await call("/api/auth/register", {
      body: { name: "Pat Client", email: "client.pat@example.com", password: "reliakin", role: "parent" },
    });
    const patJoin = await call(`/api/invites/${referred.data.token}/accept`, { method: "POST", token: pat.data.token });
    assert(patJoin.status === 200 && patJoin.data.pending === false, "referred client joins");
    const referrals = await call("/api/clubs/club_noble", { token: chris });
    assert(referrals.data.referrals.some((row: { agentId: string; count: number }) => row.agentId === laurenMe.data.user.id && row.count >= 1), "owner sees the agent count");
    assert(referrals.data.members.some((member: { name: string; referredBy?: { id: string } | null }) => member.name === "Pat Client" && member.referredBy?.id === laurenMe.data.user.id), "owner sees who referred the customer");
    const patView = await call("/api/clubs/club_noble", { token: pat.data.token });
    assert(patView.data.members.length === 0 && !JSON.stringify(patView.data.members).includes("Maya"), "new customer cannot list members");
    assertNoFee(patView.data, "business club");

    const reset = await call("/api/auth/forgot", { body: { email: "ana@ocala.example" } });
    assert(String(reset.data.previewUrl).includes("/reset?token="), "password reset preview");
    const resetToken = new URL(reset.data.previewUrl).searchParams.get("token");
    const resetDone = await call("/api/auth/reset", { body: { token: resetToken, password: "reliakin" } });
    assert(resetDone.status === 200, `reset ${resetDone.data.error}`);

    const config = await call("/api/auth/config");
    assert(config.data.paymentsMode === "mock", "mock mode");
    assert(config.data.apple === "off", "apple config");
    assertNoFee(config.data, "auth config");
    console.log("smoke ok");
  } catch (error) {
    console.error(logs);
    throw error;
  } finally {
    if (child.pid) {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        try {
          child.kill("SIGKILL");
        } catch {
          /* already stopped */
        }
      }
    }
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 500);
      child.once("exit", () => {
        clearTimeout(timer);
        resolve(null);
      });
    });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
