import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { areaLine, coverageFor, milesBetween, zipByCode, type ServiceArea } from "../shared/area.ts";
import { coverageForCircleArea, parseCircleArea, placeFromCircleArea } from "../shared/circle-area.ts";
import { demoGoogleSignInStatus, demoModeEnabled, demoResetOpen, demoResetStatus } from "./demo-mode.ts";
import { AGE_RULE } from "../shared/age.ts";
import { brand } from "../shared/brand.ts";
import { demoAccounts, demoPassword, proDemoAccounts } from "../shared/demo.ts";
import { liveLookupEnabled, lookupFloridaLicense, parseLiveDetailHtml, parseLiveSearchHtml } from "./dbpr.ts";
import { inviteQrSvg, inviteSmsHref } from "../shared/qr.ts";
import { freshnessLabel, rateScore, ratingLegend, ratingTier } from "../shared/score.ts";
import { topProEligible } from "../shared/top-pro.ts";
import { coiState, insuredThroughLabel } from "../shared/credentials.ts";
import { prosMatchingTrade } from "../shared/quote.ts";
import { canUseRepairQuotes } from "../shared/repair-quotes.ts";
import { exactEtaMessage, formatClockTime, timeGreeting } from "../shared/time.ts";
import { formatPublicMemberName } from "../shared/member-name.ts";
import { assertCircleClusterUi } from "./cluster-ui.ts";
import { assertOnMyWayUi } from "./eta-ui.ts";

const require = createRequire(import.meta.url);
const jsQR = require("jsqr") as (
  data: Uint8ClampedArray,
  width: number,
  height: number,
) => { data: string } | null;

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

const signupPhone = "352-555-0101";

async function call(pathname: string, opts: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> } = {}) {
  let body = opts.body;
  if (pathname === "/api/auth/register" && body && typeof body === "object" && !Array.isArray(body) && !("phone" in body)) {
    body = { phone: signupPhone, ...(body as Record<string, unknown>) };
  }
  const res = await fetch(`${base}${pathname}`, {
    method: opts.method ?? (body ? "POST" : "GET"),
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      ...(opts.headers ?? {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  return { status: res.status, data };
}

function dobYearsAgo(years: number) {
  const date = new Date();
  date.setFullYear(date.getFullYear() - years);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

const adult = { dateOfBirth: dobYearsAgo(30), ageConfirmed: true };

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

function rasterInvite(svg: string, scale = 6) {
  const dim = Number(svg.match(/viewBox="0 0 (\d+) /)?.[1]);
  assert(dim > 0, "qr viewBox");
  const width = dim * scale;
  const data = new Uint8ClampedArray(width * width * 4);
  data.fill(255);
  for (const rect of svg.matchAll(/<rect x="(\d+)" y="(\d+)" width="1" height="1"\/>/g)) {
    const x0 = Number(rect[1]) * scale;
    const y0 = Number(rect[2]) * scale;
    for (let y = 0; y < scale; y += 1) {
      for (let x = 0; x < scale; x += 1) {
        const i = ((y0 + y) * width + (x0 + x)) * 4;
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
        data[i + 3] = 255;
      }
    }
  }
  return { data, width };
}

function assertInviteQr() {
  const url = `https://${brand.domain}/invite/abc123def4567890`;
  const svg = inviteQrSvg(url);
  assert(svg.includes("<svg") && svg.includes('fill="#FFFFFF"') && svg.includes('fill="#000000"'), "qr is black on white");
  assert(!/api\.qrserver|chart\.googleapis|quickchart/.test(svg), "qr is drawn locally");
  assert(!svg.includes("<image") && !svg.includes(url), "invite url is not sent out as an image");
  const quiet = Number(svg.match(/data-quiet="(\d+)"/)?.[1]);
  assert(quiet >= 4, "quiet zone is at least four modules");
  const dim = Number(svg.match(/viewBox="0 0 (\d+) /)?.[1]);
  const rects = [...svg.matchAll(/<rect x="(\d+)" y="(\d+)" width="1" height="1"\/>/g)];
  assert(rects.length > 20, "qr has modules");
  for (const rect of rects) {
    const x = Number(rect[1]);
    const y = Number(rect[2]);
    assert(x >= quiet && y >= quiet && x < dim - quiet && y < dim - quiet, "quiet zone stays blank");
  }
  assert(inviteQrSvg(`${url}b`) !== svg, "each invite draws its own code");
  const scanned = jsQR(rasterInvite(svg).data, rasterInvite(svg).width, rasterInvite(svg).width);
  assert(scanned?.data === url, `camera read ${scanned?.data}`);
  const longer = `https://${brand.domain}/invite/${"a".repeat(40)}`;
  const longSvg = inviteQrSvg(longer);
  const longBits = rasterInvite(longSvg);
  assert(jsQR(longBits.data, longBits.width, longBits.width)?.data === longer, "longer invite urls still scan");
  const sms = inviteSmsHref(url, `Come meet us.\n\n${url}`);
  assert(sms.startsWith("sms:?&body="), "text fallback uses the sms body link");
  const decoded = decodeURIComponent(sms.slice("sms:?&body=".length));
  assert(decoded.includes(url) && !/api\.qrserver|chart\.googleapis/.test(sms), "the text is the invite itself");
  assert(inviteSmsHref(url, "Come meet us", "123") === inviteSmsHref(url, "Come meet us"), "fewer than 7 digits stays unaddressed");
  const plain = inviteSmsHref(url, "Come meet us", "(352) 555-0199");
  assert(plain.startsWith("sms:3525550199?body="), `android text is addressed ${plain.slice(0, 40)}`);
  assert(decodeURIComponent(plain.split("body=")[1]).includes(url), "addressed text still carries the invite");
  const previousNavigator = globalThis.navigator;
  Object.defineProperty(globalThis, "navigator", {
    value: { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)" },
    configurable: true,
  });
  try {
    const ios = inviteSmsHref(url, "Come meet us", "+1 (352) 555-0199");
    assert(ios.startsWith("sms:+13525550199&body="), `ios text is addressed ${ios.slice(0, 48)}`);
    assert(!ios.includes("?body="), "ios uses the ampersand body form");
  } finally {
    Object.defineProperty(globalThis, "navigator", { value: previousNavigator, configurable: true });
  }
}

function assertMigrateAgain() {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, ["node_modules/tsx/dist/cli.mjs", "server/migrate-again.ts"], {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_PATH: dbPath },
    });
    let output = "";
    child.stdout?.on("data", (chunk) => {
      output += chunk.toString();
    });
    child.stderr?.on("data", (chunk) => {
      output += chunk.toString();
    });
    child.on("exit", (status) => {
      if (status === 0 && output.includes("migrate-ok")) resolve();
      else reject(new Error(`second migrate ${status} ${output}`));
    });
  });
}

async function assertProDemo() {
  const owen = await login("owen@pros.example");
  const before = await call("/api/home", { token: owen });
  assert(before.status === 200, "owen home");
  const pendingBefore = before.data.morning.pendingRequests as number;
  assert(pendingBefore >= 1, "owen has a pending request");
  assert(["Good morning", "Good afternoon", "Good evening"].includes(before.data.morning.greeting), "time-aware greeting");
  const handy = before.data.bookings.find((booking: { id: string }) => booking.id === "book_handy_ana");
  assert(handy?.canRespond === true && handy?.canAccept === false && handy?.status === "requested", "direct request offers accept without a quote");
  const badEta = await call("/api/bookings/book_handy_ana/en-route", { token: owen, body: { etaMinutes: 12 } });
  assert(badEta.status === 409 || badEta.status === 400, "eta waits for a confirmed job");
  const accepted = await call("/api/bookings/book_handy_ana/accept", { method: "POST", token: owen });
  assert(accepted.status === 200 && accepted.data.booking.status === "confirmed", `accept direct request ${accepted.status} ${accepted.data.error ?? ""}`);
  const wrongEta = await call("/api/bookings/book_handy_ana/en-route", { token: owen, body: { etaMinutes: 12 } });
  assert(wrongEta.status === 400, "eta choices are 10, 15, 20, or 30");
  const eta = await call("/api/bookings/book_handy_ana/en-route", { token: owen, body: { etaMinutes: 15 } });
  assert(eta.status === 200 && eta.data.booking.enRouteEtaMinutes === 15 && eta.data.booking.enRouteAt, "on my way stores the eta");
  assert(!eta.data.booking.enRouteEtaTime, "minute presets leave the exact ETA time empty");
  const ana = await login("ana@ocala.example");
  const anaView = await call("/api/bookings/book_handy_ana", { token: ana });
  assert(anaView.data.booking.enRouteEtaMinutes === 15 && anaView.data.booking.status === "confirmed", "homeowner sees the eta");
  const anaNotes = await call("/api/notifications", { token: ana });
  assert(
    (anaNotes.data.items as { message: string }[]).some((item) => item.message.includes("About 15 minutes")),
    "minute preset notification stays about 15 minutes",
  );
  const started = await call("/api/bookings/book_handy_ana/start", { method: "POST", token: owen });
  assert(started.status === 200 && started.data.booking.status === "in_progress", "start still moves a confirmed job");
  assert(formatClockTime("18:00") === "6:00 PM" && formatClockTime("18:15") === "6:15 PM", "clock times format in 12-hour time");
  assert(exactEtaMessage("18:00") === "On my way — ETA 6:00 PM", "exact ETA copy uses 12-hour time");
  const diegoEta = await login("diego@pros.example");
  const badClock = await call("/api/bookings/book_lawn_ana/en-route", { token: diegoEta, body: { etaTime: "25:00" } });
  assert(badClock.status === 400, "an invalid ETA clock time is rejected");
  const exact = await call("/api/bookings/book_lawn_ana/en-route", { token: diegoEta, body: { etaTime: "18:00" } });
  assert(
    exact.status === 200 && exact.data.booking.enRouteEtaTime === "18:00" && !exact.data.booking.enRouteEtaMinutes && exact.data.booking.enRouteAt,
    `exact ETA stores 18:00 ${exact.status} ${exact.data.error ?? ""}`,
  );
  const anaExact = await call("/api/bookings/book_lawn_ana", { token: ana });
  assert(anaExact.data.booking.enRouteEtaTime === "18:00" && anaExact.data.booking.status === "confirmed", "homeowner sees the exact ETA time");
  const anaExactNotes = await call("/api/notifications", { token: ana });
  assert(
    (anaExactNotes.data.items as { message: string }[]).some((item) => item.message.includes("ETA 6:00 PM")),
    "exact ETA notification uses 6:00 PM",
  );
  const anaInbox = await call("/api/inbox", { token: ana });
  const lawnThread = (anaInbox.data.threads as { id: string; bookingId: string | null; lastBody: string | null }[]).find(
    (row) => row.bookingId === "book_lawn_ana",
  );
  assert(lawnThread?.lastBody === "On my way — ETA 6:00 PM", `exact ETA chat uses 6:00 PM, saw ${lawnThread?.lastBody ?? "none"}`);
  const laterExact = await call("/api/bookings/book_lawn_ana/en-route", { token: diegoEta, body: { etaTime: "18:15" } });
  assert(laterExact.status === 200 && laterExact.data.booking.enRouteEtaTime === "18:15", "exact ETA can be updated to 18:15");
  const anaLaterNotes = await call("/api/notifications", { token: ana });
  assert(
    (anaLaterNotes.data.items as { message: string }[]).some((item) => item.message.includes("ETA 6:15 PM")),
    "updated exact ETA notification uses 6:15 PM",
  );
  const after = await call("/api/home", { token: owen });
  assert(after.data.morning.pendingRequests === pendingBefore - 1, "accepting a direct request clears it from the morning count");
  const finished = await call("/api/bookings/book_mech_ana", { token: ana });
  assert(finished.data.booking.stillVouch?.eligible === true && finished.data.booking.stillVouch?.decision == null, "completed job asks still vouch");
  const beforeCount = finished.data.booking.stillVouch.recentVouches as number;
  const yes = await call("/api/pros/usr_rosa/still-vouch", { token: ana, body: { decision: "yes", bookingId: "book_mech_ana" } });
  assert(yes.status === 200 && yes.data.decision === "yes" && yes.data.recentVouches === beforeCount + 1, `yes still vouch ${yes.status} ${yes.data.error ?? ""} ${yes.data.recentVouches}`);
  const later = await call("/api/pros/usr_diego/still-vouch", { token: ana, body: { decision: "later" } });
  assert(later.status === 200 && later.data.decision === "later", "not right now dismisses");
  const diegoCard = await call("/api/sitters/usr_diego", { token: ana });
  assert(diegoCard.data.stillVouch.decision === "later", "dismissal sticks for the homeowner");
  assert(diegoCard.data.trust.vouches.length >= 1, "passing does not remove the public vouch");
  assert(
    !diegoCard.data.trust.vouches.some((vouch: { body: string }) => /not right now/i.test(vouch.body)),
    "passing stays off the public vouch",
  );
  const diego = await login("diego@pros.example");
  const morning = await call("/api/home", { token: diego });
  assert(morning.data.morning.overnightVouches >= 1, "diego has an overnight vouch");
  assert(
    morning.data.morning.overnight.some((vouch: { name: string }) => vouch.name === "Maya Alvarez"),
    "seeded overnight vouch is Maya",
  );
  assert(typeof morning.data.morning.todayJobs === "number", "today's jobs is a count");
  if (!demoModeEnabled(process.env)) {
    const blocked = await call("/api/demo/reset", { method: "POST" });
    assert(blocked.status === 403, "reset is refused when demo mode is off");
    return;
  }
  const resetHeaders: Record<string, string> = {};
  const resetToken = process.env.DEMO_RESET_TOKEN?.trim();
  if (resetToken) resetHeaders["X-Demo-Reset-Token"] = resetToken;
  if (resetToken) {
    const denied = await call("/api/demo/reset", { method: "POST", headers: { "X-Demo-Reset-Token": "nope" } });
    assert(denied.status === 401, "a configured token rejects the wrong header");
  }
  const reset = await call("/api/demo/reset", { method: "POST", headers: resetHeaders });
  assert(reset.status === 200 && reset.data.ok === true && typeof reset.data.resetAt === "string", `demo reset ${reset.status} ${reset.data.error ?? ""}`);
  const health = await call("/api/health");
  assert(health.status === 200 && health.data.ok === true, "health after reset");
  const freshConfig = await call("/api/auth/config");
  assert(freshConfig.data.demoMode === true, "demo mode stays on after reset");
  const owenAgain = await login("owen@pros.example");
  const restored = await call("/api/bookings/book_handy_ana", { token: owenAgain });
  assert(restored.status === 200 && restored.data.booking.status === "requested" && restored.data.booking.canRespond === true, "reset restores Owen's open request");
  const diegoAgain = await login("diego@pros.example");
  const morningAgain = await call("/api/home", { token: diegoAgain });
  assert(
    morningAgain.data.morning.overnight.some((vouch: { name: string }) => vouch.name === "Maya Alvarez"),
    "reset restores the overnight vouch",
  );
}

async function raw(pathname: string, opts: { token?: string; headers?: Record<string, string> } = {}) {
  const res = await fetch(`${base}${pathname}`, {
    headers: {
      ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      ...(opts.headers ?? {}),
    },
  });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, type: res.headers.get("content-type") || "", bytes: buf };
}

const LIVE_SEARCH_HTML = `
<table>
  <tr class="no-border-row">
    <td class="text-center">Certified Plumbing Contractor</td>
    <td class="text-center">
      <form action="/portalsearches/VerifyLicensee/LicenseDetail" method="get">
        <input id="ID" name="ID" type="hidden" value="E941FBE6942475F84E3177712B2CF505" />
        <button type="submit">AARDVARK PLUMBING INC</button>
      </form>
    </td>
    <td class="text-center">DBA</td>
    <td class="text-center">CFC056678<br />Cert Plumbing</td>
    <td class="text-center">Current, Active<br />08/31/2028</td>
  </tr>
  <tr class="no-border-row">
    <td class="text-center">Certified Plumbing Contractor</td>
    <td class="text-center">
      <form action="/portalsearches/VerifyLicensee/LicenseDetail" method="get">
        <input id="ID" name="ID" type="hidden" value="E941FBE6942475F84E3177712B2CF505" />
        <button type="submit">SMITH, LAWRENCE C</button>
      </form>
    </td>
    <td class="text-center">Primary</td>
    <td class="text-center">CFC056678<br />Cert Plumbing</td>
    <td class="text-center">Current, Active<br />08/31/2028</td>
  </tr>
</table>`;

const LIVE_DETAIL_HTML = `
<label Class="col-sm-3 col-form-label fw-bold" for="FullName">Name</label>
<div class="col-sm-8 d-flex">SMITH, LAWRENCE C (Primary Name)</div>
<label Class="col-sm-3 col-form-label fw-bold" for="ProfessionName">License Type</label>
<div class="col-sm-8 d-flex">Certified Plumbing Contractor</div>
<label Class="col-sm-3 col-form-label fw-bold" for="LicenseNumber">License Number</label>
<div class="col-sm-8 d-flex">CFC056678</div>
<label Class="col-sm-3 col-form-label fw-bold" for="LicStatus">Status</label>
<div class="col-sm-8 d-flex">Current,Active</div>`;

async function assertDbprLookup() {
  assert(proDemoAccounts.map((account) => account.email).join(",") === "helen@pros.example,rita@pros.example,dale@pros.example", "pro signup lists Helen first, then the other trade demo pros");
  assert(!proDemoAccounts.some((account) => account.email === "sarah@sitters.example"), "pro signup demo list does not include the babysitter");
  assert(demoAccounts.some((account) => account.id === "usr_sarah" && account.email === "sarah@sitters.example" && account.featured !== true), "sarah stays in the full demo list without being featured");
  assert(demoAccounts.filter((account) => account.featured).map((account) => account.id).join(",") === "usr_chris,usr_helen,usr_admin", "sign-in featured demos are the parent, the plumber, and admin");
  const previousFlag = process.env.DBPR_LIVE_LOOKUP;
  const originalFetch = globalThis.fetch;
  try {
    process.env.DBPR_LIVE_LOOKUP = "false";
    assert(liveLookupEnabled() === false, "DBPR_LIVE_LOOKUP=false disables live HTTP calls");
    const demoHit = await lookupFloridaLicense("CFC1429384", "CFC");
    assert(demoHit.source === "demo" && demoHit.verified === true && demoHit.holderName === "Helen Cho", "seeded demo license resolves without live lookup");
    const demoMiss = await lookupFloridaLicense("CFC9990001", "CFC");
    assert(demoMiss.status === "not_found" && demoMiss.source === "demo" && demoMiss.verified === false, "unknown license stays not_found when live lookup is off");
    const previousDemo = process.env.DEMO_MODE;
    process.env.DEMO_MODE = "false";
    const blockedDemo = await lookupFloridaLicense("CFC1429384", "CFC");
    assert(blockedDemo.verified === false && blockedDemo.source !== "demo", "demo DBPR lookup stays off when DEMO_MODE is false");
    if (previousDemo === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = previousDemo;

    process.env.DBPR_LIVE_LOOKUP = "true";
    let fetchCalls = 0;
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      throw new Error("live DBPR should not run for seeded demo licenses");
    }) as typeof fetch;
    const demoFirst = await lookupFloridaLicense("HI481", "HI");
    assert(demoFirst.source === "demo" && demoFirst.holderName === "Dale Brennan" && demoFirst.verified === true, "seeded demo licenses resolve before any live DBPR call");
    assert(fetchCalls === 0, "demo-first lookup does not call Florida DBPR");

    globalThis.fetch = (async () => {
      throw new Error("network down");
    }) as typeof fetch;
    const fallback = await lookupFloridaLicense("CFC056678", "CFC");
    assert(fallback.status === "not_found" && fallback.verified === false, "live lookup timeout or network error falls back to not_found");

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      const html = url.includes("LicenseDetail") ? LIVE_DETAIL_HTML : LIVE_SEARCH_HTML;
      return new Response(html, { status: 200, headers: { "Content-Type": "text/html" } });
    }) as typeof fetch;
    const live = await lookupFloridaLicense("CFC056678", "CFC");
    assert(live.source === "live" && live.verified === true && live.holderName === "SMITH, LAWRENCE C" && live.status === "active", `live DBPR lookup parses search and detail HTML, saw ${live.holderName} ${live.source} ${live.status}`);

    const parsedSearch = parseLiveSearchHtml(LIVE_SEARCH_HTML, "CFC056678", "CFC");
    assert(parsedSearch?.holderName === "SMITH, LAWRENCE C" && parsedSearch.verified === true, "search HTML prefers the primary licensee");
    const parsedDetail = parseLiveDetailHtml(LIVE_DETAIL_HTML, "CFC056678", "CFC");
    assert(parsedDetail?.holderName === "SMITH, LAWRENCE C" && parsedDetail.licenseType === "CFC", "detail HTML reads the Florida license fields");
    const emptySearch = parseLiveSearchHtml("<p>There were no records found matching the search criteria.</p><h5>Search Results - 0 Records</h5>", "CFC9990001", "CFC");
    assert(emptySearch?.status === "not_found", "empty DBPR search results parse as not_found");
  } finally {
    globalThis.fetch = originalFetch;
    if (previousFlag === undefined) delete process.env.DBPR_LIVE_LOOKUP;
    else process.env.DBPR_LIVE_LOOKUP = previousFlag;
  }
}

async function assertCredentials(tokens: { chris: string; admin: string; helenLogin: string; sarahLogin: string }) {
  const { chris, admin, helenLogin, sarahLogin } = tokens;
  assert(insuredThroughLabel("2027-03-15") === "Insured through March 2027", "insured through formats month and year");
  assert(coiState("2020-01-01") === "expired", "past coi is expired");

  const helen = await call("/api/sitters/usr_helen", { token: chris });
  assert(helen.data.sitter.licenseVerified === true, "helen license is verified");
  const helenService = (helen.data.services as { profile?: { licenseNumber?: string } }[] | undefined)?.find((service) => service.profile?.licenseNumber);
  assert(!helenService || helenService.profile?.licenseNumber === helen.data.sitter.licenseNumber, `helen license numbers match ${helenService?.profile?.licenseNumber} ${helen.data.sitter.licenseNumber}`);
  assert(String(helen.data.sitter.insuredThrough || "").startsWith("Insured through "), `helen insured through ${helen.data.sitter.insuredThrough}`);
  assert(!helen.data.sitter.hasCoiDocument && !helen.data.sitter.hasLicenseDocument, "members do not see private document flags");
  const helenCard = await call("/api/search?scope=in&category=plumbing&q=Hayes", { token: chris });
  const helenHit = (helenCard.data.sitters as { id: string; licenseVerified?: boolean; insuredThrough?: string | null }[]).find((row) => row.id === "usr_helen");
  assert(helenHit?.licenseVerified === true && String(helenHit.insuredThrough || "").startsWith("Insured through "), "search card shows license and insurance badges");

  const verified = await call("/api/me/license/verify", {
    token: helenLogin,
    body: { licenseNumber: "CFC1429384", licenseType: "CFC" },
  });
  assert(verified.status === 200 && verified.data.lookup.verified === true && verified.data.user.licenseVerified === true, `dbpr verify ${verified.status} ${verified.data.error ?? ""}`);
  const unknown = await call("/api/me/license/verify", {
    token: helenLogin,
    body: { licenseNumber: "CFC9990001", licenseType: "CFC" },
  });
  assert(unknown.status === 200 && unknown.data.lookup.verified === false, "unknown license stays unverified");
  const restore = await call("/api/me/license/verify", {
    token: helenLogin,
    body: { licenseNumber: "CFC1429384", licenseType: "CFC" },
  });
  assert(restore.data.user.licenseVerified === true, "seeded license verifies again");
  const insuredPatch = await call("/api/me", { method: "PATCH", token: helenLogin, body: { insured: true } });
  const helenAfterInsured = await call("/api/me", { token: helenLogin });
  assert(insuredPatch.status === 200 && helenAfterInsured.data.user.insured === true, "seeded insured stays approved");
  const typeReset = await call("/api/me", { method: "PATCH", token: helenLogin, body: { licenseType: "CCC" } });
  assert(typeReset.status === 200 && typeReset.data.user.licenseVerified === false, `changing licenseType resets verification ${typeReset.status} ${typeReset.data.user?.licenseVerified}`);
  const typeRestore = await call("/api/me/license/verify", {
    token: helenLogin,
    body: { licenseNumber: "CFC1429384", licenseType: "CFC" },
  });
  assert(typeRestore.data.user.licenseVerified === true, "helen license verifies again after the type reset");
  const mismatchPro = await call("/api/auth/register", {
    body: { name: "Alex Other", email: "alex.other@example.com", password: "reliakin1", role: "sitter", category: "plumbing", ...adult },
  });
  assert(mismatchPro.status === 201, `mismatch pro signup ${mismatchPro.status} ${mismatchPro.data.error ?? ""}`);
  const mismatch = await call("/api/me/license/verify", {
    token: mismatchPro.data.token,
    body: { licenseNumber: "QB51220", licenseType: "QB" },
  });
  assert(mismatch.status === 400, `dbpr holder name mismatch is rejected ${mismatch.status} ${mismatch.data.error ?? ""}`);
  const spoofInsured = await call("/api/me", { method: "PATCH", token: mismatchPro.data.token, body: { insured: true } });
  const spoofMe = await call("/api/me", { token: mismatchPro.data.token });
  assert(spoofInsured.status === 200 && spoofMe.data.user.insured !== true, "PATCH /api/me ignores insured true");

  const pdf = `data:application/pdf;base64,${Buffer.from("%PDF-1.1\n1 0 obj<<>>endobj\ntrailer<>\n%%EOF\n").toString("base64")}`;
  const licenseDoc = await call("/api/me/license/document", { token: helenLogin, body: { dataUrl: pdf } });
  assert(licenseDoc.status === 200 && licenseDoc.data.user.hasLicenseDocument === true, "pro can store a license certificate");
  const coiSave = await call("/api/me/coi", {
    token: helenLogin,
    body: { carrier: "State Farm", coverageType: "General Liability", expiresOn: helen.data.sitter.coiExpiresOn || "2027-06-01", dataUrl: pdf },
  });
  assert(coiSave.status === 200 && coiSave.data.user.coiStatus === "pending" && !coiSave.data.user.insuredThrough, `coi save stays pending ${coiSave.status} ${coiSave.data.error ?? coiSave.data.user?.coiStatus}`);
  const pendingHelen = await call("/api/sitters/usr_helen", { token: chris });
  assert(!pendingHelen.data.sitter.insuredThrough, "pending coi hides the insured badge");
  const coiApproved = await call("/api/admin/pros/usr_helen/coi-review", { token: admin, body: { decision: "approved" } });
  assert(coiApproved.status === 200 && String(coiApproved.data.user.insuredThrough || "").startsWith("Insured through "), `admin coi approve ${coiApproved.status} ${coiApproved.data.error ?? ""}`);

  const ownerLicense = await raw("/api/me/license/document", { token: helenLogin });
  assert(ownerLicense.status === 200 && ownerLicense.bytes.length > 10, "owner can fetch the license file");
  const ownerCoi = await raw("/api/me/coi/document", { token: helenLogin });
  assert(ownerCoi.status === 200 && ownerCoi.bytes.toString("utf8").includes("%PDF"), "owner can fetch the coi file");
  const memberCoi = await raw("/api/pros/usr_helen/coi/document", { token: chris });
  assert(memberCoi.status === 403, `member cannot fetch coi ${memberCoi.status}`);
  const memberLicense = await raw("/api/pros/usr_helen/license/document", { token: chris });
  assert(memberLicense.status === 403, "member cannot fetch license file");
  const otherPro = await login("owen@pros.example");
  const helenAsOwen = await raw("/api/admin/pros/usr_helen/coi/document", { token: otherPro });
  assert(helenAsOwen.status === 403, "another pro cannot fetch helen coi");
  const adminCoi = await raw("/api/admin/pros/usr_helen/coi/document", { token: admin });
  assert(adminCoi.status === 200, `admin can fetch coi ${adminCoi.status}`);
  const publicGuess = await raw("/api/uploads/does-not-exist.pdf");
  assert(publicGuess.status === 404, "private docs are not on the public upload path");

  const owenHome = await call("/api/home", { token: otherPro });
  assert(owenHome.data.coiReminder?.due === true, "owen coi is inside the 30-day reminder window");
  const reminderJob = await call("/api/admin/coi-reminders", { method: "POST", token: admin, body: {} });
  assert(reminderJob.status === 200 && reminderJob.data.notified >= 1, `reminder job ${reminderJob.status} ${JSON.stringify(reminderJob.data)}`);
  const owenNotes = await call("/api/notifications", { token: otherPro });
  assert(
    (owenNotes.data.items as { message: string }[]).some((item) => /insurance|coi|expires/i.test(item.message)),
    "renewal reminder lands in the pro notification list",
  );

  const andre = await call("/api/sitters/usr_andre", { token: chris });
  assert(andre.data.sitter.insured === false && !andre.data.sitter.insuredThrough, "expired coi hides the insured badge");

  const sarahMe = await call("/api/me", { token: sarahLogin });
  assert(sarahMe.data.user.careOnly === true, "sarah is care only");
  assert(!sarahMe.data.user.licenseVerified && !sarahMe.data.user.insuredThrough && !sarahMe.data.user.inspectbidOptIn, "babysitter profile hides license coi and inspectbid");
  const sarahVerify = await call("/api/me/license/verify", { token: sarahLogin, body: { licenseNumber: "CFC1429384", licenseType: "CFC" } });
  assert(sarahVerify.status === 403, "babysitter cannot verify a trade license");
  const sarahCoi = await call("/api/me/coi", { token: sarahLogin, body: { carrier: "State Farm", coverageType: "General Liability", expiresOn: "2027-01-01", dataUrl: pdf } });
  assert(sarahCoi.status === 403, "babysitter cannot upload a coi");
  const sarahOpt = await call("/api/me/inspectbid", { method: "PATCH", token: sarahLogin, body: { optIn: true } });
  assert(sarahOpt.status === 403, "babysitter cannot opt into InspectBid");
  const sarahQuotes = await call("/api/me/repair-quotes", { token: sarahLogin });
  assert(sarahQuotes.status === 403, "babysitter has no repair quotes");
  const sarahPatch = await call("/api/me", { method: "PATCH", token: sarahLogin, body: { licenseNumber: "CFC1", inspectbidOptIn: true, insured: true } });
  assert(sarahPatch.status === 403, "babysitter profile rejects license insurance and inspectbid fields");

  const noKey = await call("/api/inspectbid/pros?category=plumbing");
  assert(noKey.status === 401, "inspectbid query needs a key");
  const opted = await call("/api/inspectbid/pros?category=plumbing", { headers: { "X-InspectBid-Key": "inspectbid-staging" } });
  assert(opted.status === 200 && opted.data.pros.some((pro: { id: string }) => pro.id === "usr_helen"), "helen is opted into inspectbid");
  assert(!opted.data.pros.some((pro: { id: string }) => pro.id === "usr_sarah"), "babysitters never appear in inspectbid matches");
  const ranked = opted.data.pros as { licenseVerified?: boolean; licensedAndInsured?: boolean }[];
  if (ranked.length >= 2) {
    const first = ranked[0];
    const laterUnverified = ranked.find((pro) => !pro.licenseVerified);
    if (laterUnverified) assert(first.licenseVerified === true, "verified pros rank ahead of unverified opted-in pros");
  }

  const helenQuotes = await call("/api/me/repair-quotes", { token: helenLogin });
  assert(helenQuotes.status === 200 && helenQuotes.data.items.some((item: { defectSummary: string; vouchedByCircle?: boolean; licensedAndInsured?: boolean }) => item.defectSummary.includes("water heater")), "helen sees the seeded repair quote");
  const helenQuote = helenQuotes.data.items.find((item: { id: string; status: string }) => item.status === "pending") ?? helenQuotes.data.items[0];
  assert(helenQuote?.vouchedByCircle === true && helenQuote?.licensedAndInsured === true, `repair quote shows circle and license badges ${JSON.stringify(helenQuote)}`);
  const submitted = await call(`/api/me/repair-quotes/${helenQuote.id}`, {
    token: helenLogin,
    body: { amountCents: 28500, message: "I can replace the T&P valve and check the shutoff." },
  });
  assert(submitted.status === 200 && submitted.data.quote.status === "quoted", `dashboard quote ${submitted.status} ${submitted.data.error ?? ""}`);

  const magic = await call("/api/inspectbid/respond/rita-inspectbid-demo");
  assert(magic.status === 200 && String(magic.data.quote.defectSummary).includes("shingles"), "magic link opens the roof request");
  const magicSend = await call("/api/inspectbid/respond/rita-inspectbid-demo", {
    body: { amountCents: 64000, message: "I can replace the missing shingles and reseal the vent flashing." },
  });
  assert(magicSend.status === 200 && magicSend.data.quote.status === "quoted", "magic link accepts a quote");

  const created = await call("/api/inspectbid/quote-requests", {
    headers: { "X-InspectBid-Key": "inspectbid-staging" },
    body: { category: "plumbing", defectSummary: "Kitchen drain backs up after the inspection.", city: "Ocala", zip: "34471", inspectbidRequestId: "IB-2001" },
  });
  assert(created.status === 201 && created.data.request.recipients.some((row: { providerId: string }) => row.providerId === "usr_helen"), "inspectbid can submit a repair request");
  const fetched = await call(`/api/inspectbid/quote-requests/${created.data.request.id}`, { headers: { "X-InspectBid-Key": "inspectbid-staging" } });
  assert(fetched.status === 200 && fetched.data.request.defectSummary.includes("Kitchen drain"), "inspectbid can read the request");
}

async function assertPermitLookup(tokens: { chris: string; sarahLogin: string; maya: string }) {
  const { chris, sarahLogin, maya } = tokens;
  const signedOut = await call("/api/home-history/permit-lookup", {
    body: { address: "731 SE 46th Court", city: "Ocala", state: "FL", zip: "34471" },
  });
  assert(signedOut.status === 403, `signed-out permit lookup ${signedOut.status}`);
  const signedOutGet = await call("/api/permits/lookup?address=731%20SE%2046th%20Court&city=Ocala&state=FL&zip=34471");
  assert(signedOutGet.status === 403, `signed-out GET permit lookup ${signedOutGet.status}`);
  const proLookup = await call("/api/home-history/permit-lookup", {
    token: sarahLogin,
    body: { address: "731 SE 46th Court", city: "Ocala", state: "FL", zip: "34471" },
  });
  assert(proLookup.status === 403, `pro permit lookup ${proLookup.status}`);
  const proSave = await call("/api/home-history/permits", {
    token: sarahLogin,
    body: { permitNumber: "OC-2024-1182", permitType: "Roof" },
  });
  assert(proSave.status === 403, `pro cannot save a permit ${proSave.status}`);
  const lookup = await call("/api/home-history/permit-lookup", {
    token: chris,
    body: { address: "731 SE 46th Court", city: "Ocala", state: "FL", zip: "34471" },
  });
  assert(lookup.status === 200, `homeowner permit lookup ${lookup.status} ${lookup.data.error ?? ""}`);
  assert(lookup.data.source === "demo" && lookup.data.sourceLabel === "Sample records", "demo lookup is labeled as sample records");
  const permits = lookup.data.permits as {
    permitNumber: string;
    permitType: string;
    contractorName: string | null;
    saved: boolean;
    contractorMatch: { id: string; name: string } | null;
    tradeSlug: string;
  }[];
  const types = new Set(permits.map((permit) => permit.permitType));
  assert(["Roof", "HVAC", "Electrical", "Plumbing", "Pool"].every((type) => types.has(type)), "demo lookup covers the main permit types");
  const roof = permits.find((permit) => permit.permitNumber === "OC-2024-1182");
  assert(roof?.permitType === "Roof" && roof.saved === true, "seeded roof permit is already saved");
  assert(roof?.contractorMatch?.id === "usr_rita", "Navarro Roofing matches Rita");
  const hvac = permits.find((permit) => permit.permitType === "HVAC");
  assert(hvac && hvac.contractorName && !hvac.contractorMatch, "an unmatched HVAC contractor stays invite-ready");
  const again = await call("/api/permits/lookup?address=731%20SE%2046th%20Court&city=Ocala&state=FL&zip=34471", { token: chris });
  assert(again.status === 200 && again.data.permits[0].permitNumber === lookup.data.permits[0].permitNumber, "GET lookup is deterministic");
  const toSave = permits.find((permit) => permit.permitNumber !== "OC-2024-1182" && !permit.saved);
  assert(toSave, "lookup returns a permit that is not yet saved");
  const saved = await call("/api/home-history/permits", { token: chris, body: toSave });
  assert(saved.status === 201 && saved.data.items[0].duplicate === false, `save permit ${saved.status} ${saved.data.error ?? ""}`);
  const dup = await call("/api/home-history/permits", { token: chris, body: toSave });
  assert(dup.status === 200 && dup.data.items[0].duplicate === true, "saving the same permit again dedupes");
  const saveAll = await call("/api/home-history/permits", { token: chris, body: { permits } });
  assert(saveAll.status === 200 || saveAll.status === 201, `save all ${saveAll.status}`);
  const after = await call("/api/home-history", { token: chris });
  assert(
    permits.every((permit) => after.data.items.some((item: { permitNumber?: string }) => item.permitNumber === permit.permitNumber)),
    "saved permits appear in the homeowner history log",
  );
  const mayaHistory = await call("/api/home-history", { token: maya });
  assert(
    !mayaHistory.data.items.some((item: { permitNumber?: string }) => permits.some((permit) => permit.permitNumber === item.permitNumber && permit.permitNumber !== "OC-2024-1182")),
    "another homeowner cannot see Chris's saved permits",
  );
  const chrisFeed = await call("/api/home", { token: chris });
  const mayaFeed = await call("/api/home", { token: maya });
  const sarahHome = await call("/api/home", { token: sarahLogin });
  for (const permit of permits) {
    assert(!JSON.stringify(chrisFeed.data.feed).includes(permit.permitNumber), "saved permits stay out of the homeowner feed");
    assert(!JSON.stringify(mayaFeed.data.feed).includes(permit.permitNumber), "saved permits stay out of another member's feed");
    assert(!JSON.stringify(sarahHome.data).includes(permit.permitNumber), "pros do not see saved permit numbers");
  }
  const mayaNotes = await call("/api/notifications", { token: maya });
  const sarahNotes = await call("/api/notifications", { token: sarahLogin });
  assert(!JSON.stringify(mayaNotes.data).includes(toSave.permitNumber), "saving a permit does not notify other members");
  assert(!JSON.stringify(sarahNotes.data).includes(toSave.permitNumber), "saving a permit does not notify pros");
  const vouch = await call("/api/vouches", {
    token: chris,
    body: { clubId: "club_east", providerId: "usr_rita", body: "Rita pulled the roof permit and finished the reroof." },
  });
  assert(vouch.status === 201, `contractor vouch from a permit ${vouch.status} ${vouch.data.error ?? ""}`);
  const invite = await call("/api/clubs/club_east/invites", {
    token: chris,
    body: { role: "sitter", name: hvac!.contractorName, service: hvac!.tradeSlug, note: `They pulled permit ${hvac!.permitNumber}.` },
  });
  assert(invite.status === 201 && String(invite.data.url || invite.data.token || "").length > 0, `invite unmatched contractor ${invite.status} ${invite.data.error ?? ""}`);
}

async function main() {
  assertInviteQr();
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
      DBPR_LIVE_LOOKUP: "false",
      INSPECTBID_API_KEY: "inspectbid-staging",
      SHOVELS_API_KEY: "",
      ATTOM_API_KEY: "",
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
    await assertMigrateAgain();
    const health = await call("/api/health");
    assert(formatPublicMemberName("Chris Ulrich", true) === "Chris U.", "short name uses first name and last initial");
    assert(formatPublicMemberName("  Chris   Ulrich  ", true) === "Chris U.", "short name trims extra whitespace");
    assert(formatPublicMemberName("Madonna", true) === "Madonna", "single-word names stay as-is");
    assert(formatPublicMemberName("Chris Ulrich", false) === "Chris Ulrich", "full name stays when the toggle is off");
    assert(health.data.name === brand.name, `name ${health.data.name}`);
    assert(health.data.tagline === "The people your friends already trust.", "tagline");
    assert(!JSON.stringify(health.data).includes("ReliaKin") && !JSON.stringify(health.data).includes("Trusted Circle"), "old name leaked");

    const bad = await call("/api/auth/login", { body: { email: "chris@ocala.example", password: "nope" } });
    assert(bad.status === 401, "bad password");

    const chris = await login("chris@ocala.example");
    const home = await call("/api/home", { token: chris });
    const me = await call("/api/me", { token: chris });
    assert(typeof me.data.user.createdAt === "string" && me.data.user.createdAt.length > 8, "me returns createdAt");
    assert(me.data.user.shortNameOnly === false, "shortNameOnly defaults to false");
    assert(me.data.user.name === "Chris Ulrich", "a member still sees their own full name");
    assert(me.data.user.firstName === "Chris" && me.data.user.lastName === "Ulrich", "me returns first and last name");
    assert(Boolean(me.data.user.phone), "seeded demo members keep a phone number");
    assert(typeof home.data.user.createdAt === "string", "home user returns createdAt");
    assert(home.data.clubs.length === 5, "chris clubs");
    assert(home.data.clubs.some((club: { id: string }) => club.id === "club_noble"), "noble club");
    assert(
      home.data.clubs.some((club: { id: string; name: string }) => club.id === "club_east" && club.name === "Ocala East Neighbors"),
      "seeded circle name",
    );
    const eastCircle = home.data.clubs.find((club: { id: string }) => club.id === "club_east");
    const horseHome = home.data.clubs.find((club: { id: string }) => club.id === "club_horse");
    const nobleHome = home.data.clubs.find((club: { id: string }) => club.id === "club_noble");
    const agentHomeClub = home.data.clubs.find((club: { id: string }) => club.id === "club_noble_agents");
    const gainesvilleHome = home.data.clubs.find((club: { id: string }) => club.id === "club_gainesville_agents");
    assert(eastCircle.color === "teal" && horseHome.color === "amber" && nobleHome.color === "indigo" && agentHomeClub.color === "plum", "seeded circle colors");
    assert(eastCircle.area === "Ocala, FL" && horseHome.area === "Marion County, FL", "seeded homeowner circles carry Area / City");
    assert(agentHomeClub.area === "Ocala, FL" && agentHomeClub.kind === "agents", "seeded agent circle is scoped to Ocala");
    assert(gainesvilleHome?.area === "Gainesville, FL" && gainesvilleHome.kind === "agents", "neighboring agent circle is scoped to Gainesville");
    assert(eastCircle.unreadCount === 2, `east starts with two new notes ${eastCircle.unreadCount}`);
    assert(horseHome.unreadCount === 1, `horse starts with one new note ${horseHome.unreadCount}`);
    assert(eastCircle.pros.some((pro: { id: string; topPro?: boolean }) => pro.id === "usr_sarah" && pro.topPro === true), "sarah's preview shows the top pro badge");
    assert(eastCircle.pros.some((pro: { id: string; topPro?: boolean }) => pro.id === "usr_dale" && pro.topPro === true), "dale's preview shows the top pro badge");
    assert(eastCircle.pros.find((pro: { id: string; topPro?: boolean }) => pro.id === "usr_diego")?.topPro === false, "diego's preview hides the badge");
    const chrisColors = home.data.clubs.map((club: { color: string }) => club.color);
    assert(new Set(chrisColors).size === chrisColors.length, "chris circle colors stay distinct");
    assert(eastCircle.pros.some((pro: { id: string; service: string }) => pro.id === "usr_sarah" && pro.service), "east preview lists sarah");
    assert(eastCircle.members.some((member: { id: string; name: string }) => member.id === "usr_chris" && member.name === "Chris Ulrich"), "east preview lists chris by full name by default");
    assert(eastCircle.members.some((member: { id: string; createdAt?: string }) => member.id === "usr_chris" && Boolean(member.createdAt)), "east preview members include createdAt");
    assert(!JSON.stringify(eastCircle.members).includes("Jonny") && !JSON.stringify(eastCircle.members).includes("child_"), "circle member list never exposes kids");
    assert(eastCircle.pros.some((pro: { id: string; companyName: string }) => pro.id === "usr_rita" && pro.companyName === "Navarro Roofing"), "east preview lists the roofing company");
    const recolor = await call("/api/clubs/club_east", { method: "PATCH", token: chris, body: { color: "rose" } });
    assert(recolor.status === 200 && recolor.data.color === "rose", `color saved ${recolor.data.error ?? ""}`);
    const homeRose = await call("/api/home", { token: chris });
    assert(homeRose.data.clubs.find((club: { id: string; color: string }) => club.id === "club_east").color === "rose", "home uses the saved color");
    assert(homeRose.data.clubs.find((club: { id: string; color: string }) => club.id === "club_horse").color === "amber", "other circles keep their color");
    const badColor = await call("/api/clubs/club_east", { method: "PATCH", token: chris, body: { color: "rainbow" } });
    assert(badColor.status === 400, "bad color");
    await call("/api/clubs/club_east", { method: "PATCH", token: chris, body: { color: "teal" } });
    const shortOn = await call("/api/me", { method: "PATCH", token: chris, body: { shortNameOnly: true } });
    assert(shortOn.status === 200 && shortOn.data.user.shortNameOnly === true, `short name toggle saves ${shortOn.status} ${shortOn.data.error ?? ""}`);
    const chrisSelf = await call("/api/me", { token: chris });
    assert(chrisSelf.data.user.name === "Chris Ulrich" && chrisSelf.data.user.shortNameOnly === true, "own profile keeps the full name");
    const mayaViewer = await login("maya@ocala.example");
    const mayaHome = await call("/api/home", { token: mayaViewer });
    const mayaEastPreview = mayaHome.data.clubs.find((club: { id: string }) => club.id === "club_east");
    assert(
      mayaEastPreview.members.some((member: { id: string; name: string }) => member.id === "usr_chris" && member.name === "Chris U."),
      `circle preview shortens chris for another member, saw ${JSON.stringify(mayaEastPreview.members)}`,
    );
    const mayaEast = await call("/api/clubs/club_east", { token: mayaViewer });
    assert(
      mayaEast.data.members.some((member: { id: string; name: string }) => member.id === "usr_chris" && member.name === "Chris U."),
      "circle member list shortens chris for another member",
    );
    const hollyForMaya = mayaEast.data.providers.find((provider: { id: string; vouches?: { name: string }[] }) => provider.id === "usr_holly");
    assert(hollyForMaya?.vouches?.some((vouch: { name: string }) => vouch.name === "Chris U."), "circle vouches shorten the member name");
    const hollyCard = await call("/api/sitters/usr_holly", { token: mayaViewer });
    assert(
      (hollyCard.data.trust?.vouches ?? []).some((vouch: { name: string }) => vouch.name === "Chris U."),
      "pro profile vouches shorten the member name",
    );
    const sarahSeesChris = await call("/api/bookings/book_sarah_chris", { token: await login("sarah@sitters.example") });
    assert(sarahSeesChris.data.booking.parent.name === "Chris Ulrich", "the booked pro still sees the member's full name");
    const sarahPatch = await call("/api/me", { method: "PATCH", token: await login("sarah@sitters.example"), body: { shortNameOnly: true } });
    assert(sarahPatch.status === 403, "pros cannot turn on the member short-name toggle");
    const sarahNameCheck = await call("/api/me", { token: await login("sarah@sitters.example") });
    assert(sarahNameCheck.data.user.name === "Sarah Bennett", "pro display names stay unchanged");
    const shortOff = await call("/api/me", { method: "PATCH", token: chris, body: { shortNameOnly: false } });
    assert(shortOff.status === 200 && shortOff.data.user.shortNameOnly === false, "short name toggle turns back off");
    const missingLast = await call("/api/auth/register", {
      body: { firstName: "Sam", email: "sam.last@example.com", password: "reliakin1", role: "parent", phone: signupPhone, ...adult },
    });
    assert(missingLast.status === 400 && missingLast.data.error === "Enter both your first and last name.", `signup without a last name is rejected ${missingLast.status} ${missingLast.data.error ?? ""}`);
    const singleName = await call("/api/auth/register", {
      body: { name: "Madonna", email: "madonna@example.com", password: "reliakin1", role: "parent", phone: signupPhone, ...adult },
    });
    assert(singleName.status === 400 && singleName.data.error === "Enter both your first and last name.", `single-word signup name is rejected ${singleName.status} ${singleName.data.error ?? ""}`);
    const missingPhone = await call("/api/auth/register", {
      body: { firstName: "Riley", lastName: "Chen", email: "riley.phone@example.com", password: "reliakin1", role: "parent", phone: "", ...adult },
    });
    assert(missingPhone.status === 400 && missingPhone.data.error === "Enter your phone number.", `signup without a phone is rejected ${missingPhone.status} ${missingPhone.data.error ?? ""}`);
    const namedSignup = await call("/api/auth/register", {
      body: { firstName: "Riley", lastName: "Chen", email: "riley.chen@example.com", password: "reliakin1", role: "parent", phone: signupPhone, ...adult },
    });
    assert(namedSignup.status === 201, `signup with first and last name ${namedSignup.status} ${namedSignup.data.error ?? ""}`);
    assert(
      namedSignup.data.user.firstName === "Riley" && namedSignup.data.user.lastName === "Chen" && namedSignup.data.user.name === "Riley Chen",
      "signup stores firstName, lastName, and name",
    );
    const namedMe = await call("/api/me", { token: namedSignup.data.token });
    assert(namedMe.data.user.firstName === "Riley" && namedMe.data.user.lastName === "Chen" && namedMe.data.user.name === "Riley Chen", "/api/me returns firstName, lastName, and name");
    const missingProfileLast = await call("/api/me", { method: "PATCH", token: namedSignup.data.token, body: { firstName: "Riley", lastName: "" } });
    assert(missingProfileLast.status === 400 && missingProfileLast.data.error === "Enter both your first and last name.", `profile save without a last name is rejected ${missingProfileLast.status} ${missingProfileLast.data.error ?? ""}`);
    const renamed = await call("/api/me", { method: "PATCH", token: namedSignup.data.token, body: { firstName: "Riley", lastName: "Chen" } });
    assert(renamed.status === 200 && renamed.data.user.name === "Riley Chen", "profile save keeps first and last name");
    const shortNamed = await call("/api/me", { method: "PATCH", token: namedSignup.data.token, body: { shortNameOnly: true } });
    assert(shortNamed.status === 200 && shortNamed.data.user.shortNameOnly === true, "short name toggle still saves with first and last name");
    const db = new DatabaseSync(dbPath);
    db.prepare("UPDATE users SET phone = NULL WHERE id = ?").run(namedSignup.data.user.id);
    db.close();
    const noPhoneCircle = await call("/api/clubs", {
      token: namedSignup.data.token,
      body: { name: "Riley's street", category: "neighborhood", area: "Ocala, FL" },
    });
    assert(noPhoneCircle.status === 400 && noPhoneCircle.data.error === "Add your phone number before creating a circle.", `circle create without a phone is rejected ${noPhoneCircle.status} ${noPhoneCircle.data.error ?? ""}`);
    const phoneCircle = await call("/api/clubs", {
      token: namedSignup.data.token,
      body: { name: "Riley's street", category: "neighborhood", area: "Ocala, FL", creatorPhone: signupPhone },
    });
    assert(phoneCircle.status === 201 && phoneCircle.data.club?.id, `circle create with a phone succeeds ${phoneCircle.status} ${phoneCircle.data.error ?? ""}`);
    const phoneSaved = await call("/api/me", { token: namedSignup.data.token });
    assert(phoneSaved.data.user.phone === signupPhone, "creating a circle saves the missing phone onto the profile");
    const mayaEastFull = await call("/api/clubs/club_east", { token: mayaViewer });
    assert(
      mayaEastFull.data.members.some((member: { id: string; name: string }) => member.id === "usr_chris" && member.name === "Chris Ulrich"),
      "turning the toggle off restores the full name",
    );
    assert(home.data.feed.some((item: { body: string }) => /amazing|irrigation|birthday/i.test(item.body)), "home feed has shout-outs");
    assert(!home.data.feed.some((item: { circle: string }) => /noble/i.test(item.circle)), "business circles stay out of the feed");
    const sharedPair = (home.data.overlaps ?? []).find((item: { clubs: string[]; pros: { name: string }[] }) => item.clubs.includes("club_east") && item.clubs.includes("club_horse"));
    assert(sharedPair?.pros.some((pro: { name: string }) => pro.name.includes("Sarah")), "home shows pros shared across circles");
    const sarahCard = await call("/api/sitters/usr_sarah", { token: chris });
    const sarahCircles = sarahCard.data.sharedClubs.map((club: { name: string }) => club.name);
    assert(sarahCircles.includes("Ocala East Neighbors") && sarahCircles.includes("Horse Country Friends"), "sarah overlaps chris's circles");
    assert(!sarahCircles.includes("Trinity Soccer Parents"), "a circle chris is not in stays unnamed");
    assert(!sarahCard.data.sitter.companyName, "a babysitter stays an individual name");
    assert(sarahCard.data.sitter.topPro === true, "sarah's profile shows the top pro badge");
    assert(sarahCard.data.otherCircleCount >= 1, "sarah is trusted in more circles");
    const diegoCard = await call("/api/sitters/usr_diego", { token: chris });
    assert(diegoCard.data.sitter.topPro === false, "diego's rating stays under the top pro line");
    assert(diegoCard.data.sharedClubs.some((club: { name: string }) => club.name === "Ocala East Neighbors"), "diego was shared into the neighborhood");
    assert(diegoCard.data.otherCircleCount >= 2, "diego's other circles are counted, not named");
    const east = await call("/api/clubs/club_east", { token: chris });
    const unreadHome = await call("/api/home", { token: chris });
    const eastOpened = unreadHome.data.clubs.find((club: { id: string; unreadCount?: number }) => club.id === "club_east");
    const horseOpened = unreadHome.data.clubs.find((club: { id: string; unreadCount?: number }) => club.id === "club_horse");
    assert(eastOpened.unreadCount === 0, "opening a circle clears its badge");
    assert(horseOpened.unreadCount === 1, "another circle keeps its badge");
    assert(east.data.members.length >= 2, "east has a members list");
    assert(east.data.providers.find((provider: { id: string; topPro?: boolean }) => provider.id === "usr_sarah")?.topPro === true, "circle list shows sarah's badge");
    const diegoInEast = east.data.providers.find((provider: { id: string; sharedFrom?: string | null; vouches?: { name: string }[] }) => provider.id === "usr_diego");
    const sarahInEast = east.data.providers.find((provider: { id: string; vouches?: { name: string }[] }) => provider.id === "usr_sarah");
    assert(diegoInEast?.sharedFrom === "another circle", "a circle chris is not in is not named on the card");
    assert(sarahInEast?.vouches?.some((vouch: { name: string }) => vouch.name === "Bob Smith"), "sarah is vouched by a neighbor");
    const hollyInEast = east.data.providers.find((provider: { id: string; vouches?: { name: string }[]; recentRating?: number; wouldHireAgainPct?: number; services?: { name: string }[] }) => provider.id === "usr_holly");
    assert(hollyInEast?.services?.some((service: { name: string }) => service.name === "Dog watcher / sitter"), "holly is the dog sitter");
    assert(hollyInEast?.vouches?.some((vouch: { name: string }) => vouch.name === "Chris Ulrich"), "holly is vouched in the neighborhood");
    assert(hollyInEast?.recentRating === 5 && hollyInEast?.wouldHireAgainPct === 100, "holly's recent rating is strong");
    const horse = await call("/api/clubs/club_horse", { token: chris });
    const hollyInHorse = horse.data.providers.find((provider: { id: string; sharedFrom?: string | null }) => provider.id === "usr_holly");
    assert(hollyInHorse?.sharedFrom === "Ocala East Neighbors", "holly was shared into horse country");
    const wesInEast = east.data.providers.find((provider: { id: string; vouches?: { name: string }[]; recentRating?: number; wouldHireAgainPct?: number; services?: { name: string }[] }) => provider.id === "usr_wes");
    const ritaInEast = east.data.providers.find((provider: { id: string; vouches?: { name: string }[]; recentRating?: number; sharedFrom?: string | null; services?: { name: string }[] }) => provider.id === "usr_rita");
    assert(wesInEast?.services?.some((service: { name: string }) => service.name === "Well service"), "wes is the well tech");
    assert(wesInEast?.vouches?.some((vouch: { name: string }) => vouch.name === "Chris Ulrich"), "wes is vouched in the neighborhood");
    assert(wesInEast?.recentRating === 5 && wesInEast?.wouldHireAgainPct === 100, "wes has a strong recent rating");
    assert(ritaInEast?.services?.some((service: { name: string }) => service.name === "Roofing"), "rita is the roofer");
    assert(ritaInEast?.sharedFrom === "Horse Country Friends", "rita was shared into the neighborhood");
    assert(ritaInEast?.recentRating === 5 && ritaInEast?.wouldHireAgainPct === 100, "rita has a strong recent rating");
    const ritaInHorse = horse.data.providers.find((provider: { id: string; vouches?: { name: string }[] }) => provider.id === "usr_rita");
    assert(ritaInHorse?.vouches?.some((vouch: { name: string }) => vouch.name === "Priya Patel"), "rita is vouched in horse country");
    const nobleTrades = await call("/api/clubs/club_noble", { token: chris });
    assert(nobleTrades.data.providers.some((provider: { id: string }) => provider.id === "usr_wes"), "noble lists the well tech");
    assert(nobleTrades.data.providers.some((provider: { id: string }) => provider.id === "usr_rita"), "noble lists the roofer");
    assert(east.data.club.name === "Ocala East Neighbors" && east.data.club.kind !== "business", "east stays a neighborhood circle");
    const aidenBring = east.data.importable.find((pro: { id: string; sourceId: string; serviceLabel?: string; services?: { slug: string; name: string }[] }) => pro.id === "usr_aiden" && pro.sourceId === "club_horse");
    assert(aidenBring, "aiden can be brought over from horse country");
    assert(aidenBring?.serviceLabel === "Babysitting", `aiden's trade on the import list: ${aidenBring?.serviceLabel}`);
    assert(aidenBring?.services?.some((service: { slug: string; name: string }) => service.slug === "babysitting" && service.name === "Babysitting"), "import API includes the category");
    const helenBring = east.data.importable.find((pro: { id: string; serviceLabel?: string; companyName?: string }) => pro.id === "usr_helen");
    assert(helenBring?.serviceLabel === "Plumbing", `helen's trade on the import list: ${helenBring?.serviceLabel}`);
    assert(helenBring?.companyName === "Hayes Plumbing", "import list includes the company");
    assert(
      east.data.importable.every((pro: { name: string; serviceLabel?: string; services?: unknown[] }) => Boolean(pro.serviceLabel) && (pro.services?.length ?? 0) > 0),
      "every importable pro names a service",
    );
    assert(home.data.children.length === 3, "chris kids");
    const jonny = home.data.children.find((kid: { name: string; age: number | null; gender: string | null }) => kid.name === "Jonny");
    const caroline = home.data.children.find((kid: { name: string; age: number | null; gender: string | null }) => kid.name === "Caroline");
    const mikey = home.data.children.find((kid: { name: string; age: number | null; gender: string | null }) => kid.name === "Mikey");
    assert(jonny?.age === 8 && jonny?.gender === "boy", "jonny is 8 and a boy");
    assert(caroline?.age === 12 && caroline?.gender === "girl", "caroline is 12 and a girl");
    assert(mikey?.age === 6 && mikey?.gender === "boy", "mikey is 6 and a boy");
    const leo = await call("/api/children", { token: chris, body: { name: "Leo", age: 4, gender: "boy" } });
    assert(leo.status === 201 && leo.data.child.age === 4 && leo.data.child.gender === "boy", `add leo ${leo.status} ${leo.data.error ?? ""}`);
    const cleared = await call(`/api/children/${leo.data.child.id}`, { method: "PATCH", token: chris, body: { name: "Leo", age: 4, gender: "" } });
    assert(cleared.status === 200 && cleared.data.child.gender === null, `clear gender ${cleared.status} ${cleared.data.child?.gender}`);
    const badGender = await call(`/api/children/${leo.data.child.id}`, { method: "PATCH", token: chris, body: { name: "Leo", age: 4, gender: "other" } });
    assert(badGender.status === 400, "gender must be boy, girl, or blank");
    const removedLeo = await call(`/api/children/${leo.data.child.id}`, { method: "DELETE", token: chris });
    assert(removedLeo.status === 200, "leo removed");
    const sheet = await call("/api/bookings/book_sarah_chris", { token: chris });
    assert(sheet.data.booking.instructions.includes("Outback"), "job sheet notes");
    assert(sheet.data.booking.kids.some((kid: { allergies: string }) => kid.allergies === "Peanuts"), "allergy");
    assert(sheet.data.booking.kids.some((kid: { name: string; age: number; gender: string }) => kid.name === "Jonny" && kid.age === 8 && kid.gender === "boy"), "job sheet shows Jonny (8, boy)");
    assert(sheet.data.booking.kids.some((kid: { name: string; age: number; gender: string }) => kid.name === "Caroline" && kid.age === 12 && kid.gender === "girl"), "job sheet shows Caroline (12, girl)");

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
        neighborhood: "Oak Run",
        city: "Ocala",
        zip: "34471",
      },
    });
    assert(posted.status === 201, `post job ${posted.data.error}`);
    assert(posted.data.booking.totalCents === 7200, `total ${posted.data.booking.totalCents}`);
    assert(posted.data.booking.neighborhood === "Oak Run" && posted.data.booking.city === "Ocala" && posted.data.booking.zip === "34471", "posted job keeps the area");
    assert(String(posted.data.booking.address).includes("46th"), "the parent still sees the street");
    assert(posted.data.booking.kids.some((kid: { name: string; age: number; gender: string }) => kid.name === "Jonny" && kid.age === 8 && kid.gender === "boy"), "new booking keeps Jonny's age and boy");
    assert(posted.data.booking.kids.some((kid: { name: string; age: number; gender: string }) => kid.name === "Mikey" && kid.age === 6 && kid.gender === "boy"), "new booking keeps Mikey as a boy");
    const jobId = posted.data.booking.id as string;

    const sarah = await login("sarah@sitters.example");
    const sarahHome = await call("/api/home", { token: sarah });
    assert(sarahHome.data.reach.circles >= 3 && sarahHome.data.reach.sharedIn >= 1, "sarah sees her circle reach");
    const offerings = await call("/api/offerings", { token: sarah });
    assert(offerings.data.offerings.some((job: { id: string }) => job.id === jobId), "sarah sees the offer");
    const mayaOpen = offerings.data.offerings.find((job: { id: string }) => job.id === "book_open_maya");
    assert(mayaOpen.address === null, "open job hides the street");
    assert(mayaOpen.neighborhood === "Historic District" && mayaOpen.city === "Ocala" && mayaOpen.zip === "34470", "open job shows neighborhood, city, and ZIP");
    assert(!JSON.stringify(mayaOpen).includes("8th Avenue"), "the street number stays off the open job");
    const postedOffer = offerings.data.offerings.find((job: { id: string }) => job.id === jobId);
    assert(postedOffer.address === null && postedOffer.neighborhood === "Oak Run" && postedOffer.zip === "34471", "a new open job shows the area only");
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
      body: { name: "Sam Outsider", email: "sam@example.com", password: "reliakin", role: "parent", ...adult },
    });
    const blocked = await call(`/api/bookings/${jobId}/review`, {
      token: outsider.data.token,
      body: { stars: 5, body: "I did not book this." },
    });
    assert(blocked.status === 403, "only the booking parent can review");
    const secret = await call("/api/clubs/club_east", { token: outsider.data.token });
    assert(secret.status === 403, "club is private");

    const byCompany = await call(`/api/search?scope=in&category=all&q=${encodeURIComponent("Hayes Plumbing")}`, { token: chris });
    assert(byCompany.data.sitters.some((sitter: { id: string; companyName: string }) => sitter.id === "usr_helen" && sitter.companyName === "Hayes Plumbing"), "search finds the company");
    const byBrennan = await call(`/api/search?scope=in&category=all&q=${encodeURIComponent("Brennan")}`, { token: chris });
    assert(byBrennan.data.sitters.some((sitter: { id: string }) => sitter.id === "usr_dale"), "search finds Brennan Inspections");
    const helenToken = await login("helen@pros.example");
    const badSite = await call("/api/me", { method: "PATCH", token: helenToken, body: { website: "javascript:alert(1)" } });
    assert(badSite.status === 400, "bad website");
    const goodSite = await call("/api/me", { method: "PATCH", token: helenToken, body: { website: "hayesplumbing.example", companyName: "Hayes Plumbing" } });
    assert(goodSite.status === 200 && String(goodSite.data.user.website).startsWith("https://hayesplumbing.example"), `website saved ${goodSite.data.error ?? ""}`);
    assert(goodSite.data.user.companyName === "Hayes Plumbing" && goodSite.data.user.businessName === "Hayes Plumbing", "company name is stored with the business name");
    const helenCard = await call("/api/sitters/usr_helen", { token: chris });
    assert(helenCard.data.sitter.companyName === "Hayes Plumbing", "profile shows the company");
    assert(String(helenCard.data.sitter.website).startsWith("https://"), "profile website is a web link");
    assert(typeof helenCard.data.sitter.createdAt === "string", "pro detail returns createdAt");
    const sarahDetail = await call("/api/sitters/usr_sarah", { token: chris });
    assert(typeof sarahDetail.data.sitter.createdAt === "string", "sitter detail returns createdAt");
    const eastRoster = await call("/api/clubs/club_east", { token: chris });
    assert(eastRoster.data.members.some((member: { id: string; createdAt?: string }) => member.id === "usr_chris" && Boolean(member.createdAt)), "circle roster includes createdAt");
    assert(!JSON.stringify(eastRoster.data.members).includes("Jonny") && !JSON.stringify(eastRoster.data).includes("child_jonny"), "circle detail never exposes a member's children");
    const plumbingBook = await call("/api/book", {
      token: chris,
      body: {
        providerId: "usr_helen",
        category: "plumbing",
        clubId: "club_noble",
        date: "2027-01-16",
        startTime: "09:00",
        endTime: "10:00",
        childIds: ["child_jonny", "child_mikey"],
        kidsCount: 3,
        hourlyRateCents: helenCard.data.sitter.hourlyRateCents || 9500,
        requirements: "Kitchen faucet drip.",
        details: { issue: "Leak" },
      },
    });
    assert(plumbingBook.status === 201, `plumbing book ${plumbingBook.status} ${plumbingBook.data.error ?? ""}`);
    assert(plumbingBook.data.booking.kidsCount === 0, "non-babysitting booking stores no kid count");
    assert(plumbingBook.data.booking.kids == null, "non-babysitting booking returns no kid details");
    assert(!JSON.stringify(plumbingBook.data.booking).includes("Jonny") && !JSON.stringify(plumbingBook.data.booking).includes("Peanuts"), "plumbing booking payload has no kid names");
    const helenSeesPlumbing = await call(`/api/bookings/${plumbingBook.data.booking.id}`, { token: helenToken });
    assert(helenSeesPlumbing.status === 200, "plumber can open the plumbing job");
    assert(helenSeesPlumbing.data.booking.kids == null, "pro never receives kid details on a non-babysitting booking");
    assert(helenSeesPlumbing.data.booking.kidsCount === 0, "pro sees zero kids on a plumbing job");
    assert(!JSON.stringify(helenSeesPlumbing.data.booking).includes("Jonny"), "plumber payload has no kid names");
    const mayaSeesPlumbing = await call(`/api/bookings/${plumbingBook.data.booking.id}`, { token: await login("maya@ocala.example") });
    assert(mayaSeesPlumbing.data.booking.kids == null && mayaSeesPlumbing.data.booking.kidsCount === 0, "other members never see kid details on a plumbing job");
    const plumbingPost = await call("/api/clubs/club_east/jobs", {
      token: chris,
      body: {
        date: "2027-01-17",
        startTime: "09:00",
        endTime: "11:00",
        homeBy: "11:00",
        category: "plumbing",
        childIds: ["child_caroline"],
        kidsCount: 1,
        hourlyRateCents: 9500,
        requirements: "Replace a shutoff valve.",
        details: { issue: "Fixture" },
      },
    });
    assert(plumbingPost.status === 201, `plumbing post ${plumbingPost.status} ${plumbingPost.data.error ?? ""}`);
    assert(plumbingPost.data.booking.kidsCount === 0 && plumbingPost.data.booking.kids == null, "posted plumbing job drops kid fields");
    assert(!JSON.stringify(plumbingPost.data.booking).includes("Caroline"), "posted plumbing job has no kid names");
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
    assert(String(invite.data.sampleMessage).includes(brand.name), "invite uses the product name");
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
    assert(demoGoogleSignInStatus({ DEMO_MODE: "false" }) === 403, "demo google helper returns 403 when DEMO_MODE is false");
    assert(demoGoogleSignInStatus({ DEMO_MODE: "true" }) === null, "demo google stays available when DEMO_MODE is true");
    const apple = await call("/api/auth/apple", { method: "POST" });
    assert(apple.status === 400 && apple.data.configured === false, "apple stays off without keys");

    const admin = await login(demoAccounts.find((account) => account.role === "admin")!.email);
    const summary = await call("/api/admin/summary", { token: admin });
    assert(summary.data.counts.clubs === 13, "admin clubs");
    const made = await call("/api/clubs", { token: chris, body: { name: "Pickup line", category: "school", description: "Parents from afternoon pickup.", area: "Ocala, FL" } });
    assert(made.status === 201 && made.data.club?.id && made.data.club.category === "school" && made.data.club.name === "Pickup line", `social circle ${made.status} ${made.data.error ?? made.data.club?.category}`);
    assert(made.data.club.area === "Ocala, FL", "created circle stores Area / City");
    const opened = await call(`/api/clubs/${made.data.club.id}`, { token: chris });
    assert(opened.status === 200 && opened.data.club.name === "Pickup line" && opened.data.club.area === "Ocala, FL", "created circle opens");
    const listed = await call("/api/home", { token: chris });
    assert(listed.data.clubs.some((club: { id: string }) => club.id === made.data.club.id), "created circle stays on home");
    const dale = await login("dale@pros.example");
    const daleBlocked = await call("/api/clubs", { token: dale, body: { name: "Dale's block", category: "neighborhood", description: "People on Dale's street." } });
    assert(
      daleBlocked.status === 403 && daleBlocked.data.error === "Only members can create circles. Pros join circles by invitation.",
      `pro cannot start a circle ${daleBlocked.status} ${daleBlocked.data.error ?? ""}`,
    );
    const hostCircle = await call("/api/clubs", { token: chris, body: { name: "Dale's block", category: "neighborhood", description: "People on Dale's street.", area: "Ocala, FL" } });
    assert(hostCircle.status === 201, `member starts the circle a pro cannot ${hostCircle.status} ${hostCircle.data.error ?? ""}`);
    const daleInvite = await call(`/api/clubs/${hostCircle.data.club.id}/invites`, { token: chris, body: { role: "parent", name: "Holly Grant" } });
    assert(daleInvite.status === 201, `member invites a pro ${daleInvite.status} ${daleInvite.data.error ?? ""}`);
    const holly = await login("holly@pros.example");
    const hollyJoin = await call(`/api/invites/${daleInvite.data.token}/accept`, { method: "POST", token: holly });
    assert(hollyJoin.status === 200 && hollyJoin.data.clubId === hostCircle.data.club.id, `pro joins as a member ${hollyJoin.status} ${hollyJoin.data.error ?? ""}`);
    const mayaLogin = await login("maya@ocala.example");
    const mayaCircle = await call("/api/clubs", { token: mayaLogin, body: { name: "Maya's street", category: "neighborhood", area: "Ocala, FL" } });
    assert(mayaCircle.status === 201, `customer starts a circle ${mayaCircle.status} ${mayaCircle.data.error ?? ""}`);
    const badGroup = await call("/api/clubs", { token: chris, body: { name: "Not a trade", category: "babysitting" } });
    assert(badGroup.status === 400, "a service is not a kind of circle");
    const agentMade = await call("/api/clubs", {
      token: chris,
      body: { name: "Marion Agent Circle", context: "agents", category: "agents", area: "Marion County, FL", description: "Agents covering Marion County." },
    });
    assert(agentMade.status === 201 && agentMade.data.club.kind === "agents" && agentMade.data.club.area === "Marion County, FL", `agent circle ${agentMade.status} ${agentMade.data.error ?? ""}`);
    const agentOpened = await call(`/api/clubs/${agentMade.data.club.id}`, { token: chris });
    assert(agentOpened.data.club.kind === "agents" && agentOpened.data.club.area === "Marion County, FL", "agent circle opens with its Area / City");
    const areaSaved = await call(`/api/clubs/${made.data.club.id}`, { method: "PATCH", token: chris, body: { area: "Belleview, FL" } });
    assert(areaSaved.status === 200 && areaSaved.data.area === "Belleview, FL", `area update ${areaSaved.data.error ?? ""}`);
    const areaRead = await call(`/api/clubs/${made.data.club.id}`, { token: chris });
    assert(areaRead.data.club.area === "Belleview, FL", "circle read returns the saved Area / City");
    const blankArea = await call(`/api/clubs/${made.data.club.id}`, { method: "PATCH", token: chris, body: { area: " " } });
    assert(blankArea.status === 400, "blank Area / City is rejected");
    await call(`/api/clubs/${made.data.club.id}`, { method: "PATCH", token: chris, body: { area: "Ocala, FL" } });
    const eastInvite = await call("/api/clubs/club_east/invites", { token: chris, body: { role: "parent", name: "Area Guest" } });
    const eastPreview = await call(`/api/invites/${eastInvite.data.token}`);
    assert(eastPreview.data.area === "Ocala, FL", "invite preview includes the circle Area / City");
    const gainesvilleInvite = await call("/api/clubs/club_gainesville_agents/invites", { token: chris, body: { role: "parent", name: "Gainesville Guest" } });
    const gainesvillePreview = await call(`/api/invites/${gainesvilleInvite.data.token}`);
    assert(gainesvillePreview.data.area === "Gainesville, FL" && gainesvillePreview.data.kind === "agents", "agent invite preview keeps the market");
    const eastScoped = await call("/api/search?scope=in&category=all&clubId=club_east", { token: chris });
    assert(eastScoped.data.area === "Ocala, FL", "search scopes to the active circle Area / City");
    const eastProIds = new Set((await call("/api/clubs/club_east", { token: chris })).data.providers.map((pro: { id: string }) => pro.id));
    assert(eastScoped.data.sitters.every((sitter: { id: string }) => eastProIds.has(sitter.id)), "east search stays inside that circle");
    const gainesvilleScoped = await call("/api/search?scope=in&category=babysitting&clubId=club_gainesville_agents", { token: chris });
    assert(gainesvilleScoped.data.area === "Gainesville, FL", "switching circles changes the Area / City scope");
    const jessGainesville = gainesvilleScoped.data.sitters.find((sitter: { id: string; coverage: string }) => sitter.id === "usr_jess");
    assert(jessGainesville?.coverage === "in", "jess serves the Gainesville agent circle");
    const eastClub = await call("/api/clubs/club_east", { token: chris });
    const daleEast = eastClub.data.providers.find((pro: { id: string; coverage?: string }) => pro.id === "usr_dale");
    assert(daleEast?.coverage === "in", "dale serves the Ocala East circle");
    assert(placeFromCircleArea("Marion County, FL").county === "Marion", "county Area / City parses");
    assert(placeFromCircleArea("Ocala, FL").city === "Ocala" && placeFromCircleArea("Ocala, FL").county === "Marion", "city Area / City maps to its county");
    assert(coverageForCircleArea({ places: [{ kind: "county", name: "Alachua" }], zips: [], radiusMiles: null, baseZip: null, note: null }, "Gainesville, FL") === "in", "gainesville circle matches alachua coverage");
    assert(parseCircleArea("  The Villages, FL  ") === "The Villages, FL", "Area / City trims");
    const proInvite = await call("/api/clubs/club_east/invites", {
      token: chris,
      body: { role: "sitter", name: "Tim Wood", service: "handyman", note: "He hung our shelves and left the place clean." },
    });
    assert(proInvite.status === 201 && String(proInvite.data.url).includes("/invite/"), `pro invite ${proInvite.status} ${proInvite.data.error ?? ""}`);
    assert(String(proInvite.data.sampleMessage).includes("trusted pro") && String(proInvite.data.sampleMessage).includes("Tim Wood"), "pro invite reads like a personal ask");
    const proPreview = await call(`/api/invites/${proInvite.data.token}`);
    assert(proPreview.data.role === "sitter" && proPreview.data.inviterName === "Chris Ulrich", "pro invite names the inviter");
    assert(proPreview.data.clubName === "Ocala East Neighbors" && proPreview.data.serviceName === "Handyman", "pro invite names the circle and trade");
    assert(String(proPreview.data.note).includes("shelves"), "pro invite keeps the note");
    const invitePage = await fetch(`${base}/invite/${proInvite.data.token}`, { headers: { accept: "text/html" } });
    const inviteHtml = await invitePage.text();
    assert(invitePage.status === 200 && (invitePage.headers.get("content-type") || "").includes("text/html"), "invite page is html");
    assert(/property="og:image" content="[^"]*\/og-invite\.png"/.test(inviteHtml), "invite card points at the logo");
    const title = inviteHtml.match(/property="og:title" content="([^"]*)"/)?.[1] ?? "";
    assert(title.includes("Chris Ulrich") && title.includes("Ocala East Neighbors") && title.includes("trusted pro"), `invite title ${title}`);
    const tunneled = await fetch(`${base}/invite/${proInvite.data.token}`, {
      headers: { accept: "text/html", "x-forwarded-host": "demo.circleworthy.com", "x-forwarded-proto": "https" },
    });
    const tunneledHtml = await tunneled.text();
    assert(tunneledHtml.includes("https://demo.circleworthy.com/og-invite.png"), "preview image follows the public host");
    const card = await fetch(`${base}/og-invite.png`);
    const cardBytes = new Uint8Array(await card.arrayBuffer());
    assert(card.status === 200 && (card.headers.get("content-type") || "").includes("image/png"), `preview image ${card.status} ${card.headers.get("content-type")}`);
    assert(cardBytes[0] === 0x89 && cardBytes[1] === 0x50 && cardBytes[2] === 0x4e && cardBytes[3] === 0x47, "preview image is a png");
    const texted = await call("/api/clubs/club_east/invites", {
      token: chris,
      body: { role: "parent", name: "Text Friend", phone: "(352) 555-0199" },
    });
    assert(texted.status === 201 && texted.data.phone === "3525550199", `optional phone stored ${texted.status} ${texted.data.phone ?? texted.data.error}`);
    const withPhone = await call("/api/clubs/club_east", { token: chris });
    assert(withPhone.data.invites.some((invite: { phone?: string | null }) => invite.phone === "3525550199"), "the circle keeps the optional phone");
    const tim = await call("/api/auth/register", {
      body: { name: "Tim Wood", email: "tim.wood@example.com", password: "reliakin1", role: "sitter", category: "handyman", ...adult },
    });
    assert(tim.status === 201, `pro signup ${tim.status} ${tim.data.error ?? ""}`);
    const timJoin = await call(`/api/invites/${proInvite.data.token}/accept`, { method: "POST", token: tim.data.token });
    assert(timJoin.status === 200 && timJoin.data.clubId === "club_east", `pro joined ${timJoin.status} ${timJoin.data.error ?? ""}`);
    const withTim = await call("/api/clubs/club_east", { token: chris });
    assert(withTim.data.providers.some((pro: { name: string }) => pro.name === "Tim Wood"), "accepted pro is in the circle");
    const brought = await call("/api/clubs/club_east/providers", {
      token: chris,
      body: { providerId: "usr_aiden", fromClubId: "club_horse", note: "Priya's person for big cousin nights." },
    });
    assert(brought.status === 201, `add pro from another circle ${brought.status} ${brought.data.error ?? ""}`);
    const sharedNicole = await call("/api/clubs/club_horse/providers", {
      token: chris,
      body: { providerId: "usr_nicole", fromClubId: "club_east", note: "Great for a short Saturday." },
    });
    assert(sharedNicole.status === 201, `share across circles ${sharedNicole.status} ${sharedNicole.data.error ?? ""}`);
    const live = [
      "babysitting", "lawn", "plumbing", "painting", "pool", "handyman", "mechanic", "dog-sitting", "well-service", "roofing",
      "hvac", "electrician", "septic", "irrigation", "garage-door", "appliance-repair",
      "pest-control", "tree-service", "pressure-washing", "fencing", "gutters", "landscaping",
      "house-cleaning", "carpet-tile-cleaning", "flooring", "remodel-drywall", "locksmith",
      "house-farm-sitter", "tutor", "mobile-detailing", "moving-junk-removal", "home-inspection",
      "real-estate-agent", "loan-officer", "land-surveyor", "insurance-agent", "title-closing",
    ];
    assert(live.length === 37, "catalog covers 37 trades");
    assert(
      live.every((slug) => summary.data.categories.some((c: { slug: string; active: boolean }) => c.slug === slug && c.active)),
      "every category is live",
    );
    assert(summary.data.categories.filter((c: { active: boolean }) => c.active).length === 37, "admin lists 37 live categories");
    assert(summary.data.categories.find((c: { slug: string; feePercent: number }) => c.slug === "plumbing")?.feePercent === 12, "plumbing fee");
    const adminBooking = await call(`/api/bookings/${jobId}`, { token: admin });
    assert(adminBooking.data.booking.platformFeeCents === 720, "admin sees fee");
    const publicCategories = await call("/api/categories");
    assertNoFee(publicCategories.data, "public categories");
    assert(!publicCategories.data.categories.some((item: { slug: string }) => item.slug === "neighborhood" || item.slug === "agents"), "group labels are not services");
    assert(
      publicCategories.data.categories.find((item: { slug: string; summary: string }) => item.slug === "babysitting")?.summary ===
        "Sitters the people in your circles already love.",
      "category copy says circle",
    );
    const dogCategory = publicCategories.data.categories.find((item: { slug: string }) => item.slug === "dog-sitting");
    assert(dogCategory?.name === "Dog watcher / sitter", "dog sitting name");
    assert(dogCategory?.providerNoun === "Dog sitter" && dogCategory?.clientNoun === "Pet owner", "dog sitting nouns");
    assert(dogCategory?.rateLabel === "day", "dog sitting is priced per day");
    assert(
      dogCategory?.summary === "Trusted dog sitters and walkers your circles already leave their pups with.",
      "dog sitting summary",
    );
    const dogKeys = (dogCategory?.fields ?? []).map((field: { key: string }) => field.key);
    assert(
      ["overnightBoarding", "dropInVisits", "fencedYard", "givesMeds", "maxDogs", "dogCount", "careType", "notes"].every((key) => dogKeys.includes(key)),
      "dog sitting fields",
    );
    assert(summary.data.categories.find((item: { slug: string; feePercent: number }) => item.slug === "dog-sitting")?.feePercent === 10, "dog sitting fee");
    const wellCategory = publicCategories.data.categories.find((item: { slug: string }) => item.slug === "well-service");
    const roofCategory = publicCategories.data.categories.find((item: { slug: string }) => item.slug === "roofing");
    assert(wellCategory?.name === "Well service" && wellCategory?.providerNoun === "Well tech" && wellCategory?.clientNoun === "Homeowner", "well service copy");
    assert(wellCategory?.rateLabel === "visit", "well service is priced per visit");
    assert(wellCategory?.summary === "Well pumps, pressure tanks, water testing, and filtration from techs your circles trust.", "well service summary");
    const wellKeys = (wellCategory?.fields ?? []).map((field: { key: string }) => field.key);
    assert(["licensed", "emergency", "waterTesting", "pumpRepair", "issue", "emergencyJob", "notes"].every((key) => wellKeys.includes(key)), "well service fields");
    const wellIssue = (wellCategory?.fields ?? []).find((field: { key: string }) => field.key === "issue");
    assert(
      ["No water / low pressure", "Pump or pressure tank", "Water quality / filtration", "Routine service", "Other"].every((option) => wellIssue?.options?.includes(option)),
      "well service issues",
    );
    assert(roofCategory?.name === "Roofing" && roofCategory?.providerNoun === "Roofer" && roofCategory?.clientNoun === "Homeowner", "roofing copy");
    assert(roofCategory?.rateLabel === "visit", "roofing is priced per visit");
    assert(roofCategory?.summary === "Leak repairs, inspections, and full roof replacements from roofers your circles vouch for.", "roofing summary");
    const roofKeys = (roofCategory?.fields ?? []).map((field: { key: string }) => field.key);
    assert(["licensed", "insured", "freeEstimates", "stormWork", "serviceType", "roofType", "notes"].every((key) => roofKeys.includes(key)), "roofing fields");
    assert(summary.data.categories.find((item: { slug: string; feePercent: number }) => item.slug === "well-service")?.feePercent === 10, "well service fee");
    assert(summary.data.categories.find((item: { slug: string; feePercent: number }) => item.slug === "roofing")?.feePercent === 10, "roofing fee");
    const added: [string, string, string, string][] = [
      ["hvac", "HVAC / AC repair", "HVAC tech", "visit"],
      ["electrician", "Electrician", "Electrician", "hour"],
      ["septic", "Septic service", "Septic tech", "visit"],
      ["irrigation", "Irrigation / sprinklers", "Irrigation tech", "visit"],
      ["garage-door", "Garage door repair", "Garage door tech", "visit"],
      ["appliance-repair", "Appliance repair", "Appliance tech", "visit"],
      ["pest-control", "Pest control", "Pest tech", "visit"],
      ["tree-service", "Tree service", "Tree crew", "visit"],
      ["pressure-washing", "Pressure washing", "Pressure washer", "visit"],
      ["fencing", "Fencing", "Fence pro", "visit"],
      ["gutters", "Gutters", "Gutter pro", "visit"],
      ["landscaping", "Landscaping", "Landscaper", "visit"],
      ["house-cleaning", "House cleaning", "Cleaner", "visit"],
      ["carpet-tile-cleaning", "Carpet / tile cleaning", "Floor cleaner", "visit"],
      ["flooring", "Flooring", "Flooring pro", "visit"],
      ["remodel-drywall", "Drywall / remodel contractor", "Contractor", "visit"],
      ["locksmith", "Locksmith", "Locksmith", "visit"],
      ["house-farm-sitter", "House / farm sitter", "House / farm sitter", "day"],
      ["tutor", "Tutor", "Tutor", "hour"],
      ["mobile-detailing", "Mobile detailing", "Detailer", "visit"],
      ["moving-junk-removal", "Moving / junk removal", "Mover / hauler", "visit"],
      ["home-inspection", "Home inspection", "Home inspector", "visit"],
    ];
    assert(publicCategories.data.categories.length === 37, "public catalog has 37 services");
    for (const [slug, name, noun, rate] of added) {
      const item = publicCategories.data.categories.find((row: { slug: string }) => row.slug === slug) as {
        name?: string;
        providerNoun?: string;
        rateLabel?: string;
        summary?: string;
        fields?: { profile?: boolean; job?: boolean }[];
      } | undefined;
      assert(item?.name === name && item?.providerNoun === noun && item?.rateLabel === rate, `${slug} copy`);
      const profileCount = (item?.fields ?? []).filter((field) => field.profile).length;
      const jobCount = (item?.fields ?? []).filter((field) => field.job).length;
      assert(Boolean(item?.summary) && profileCount >= 2 && profileCount <= 4 && jobCount >= 1 && jobCount <= 3, `${slug} fields`);
      assert(summary.data.categories.find((row: { slug: string; feePercent: number }) => row.slug === slug)?.feePercent === 10, `${slug} fee`);
    }
    assertNoFee(publicCategories.data, "new categories hide the fee");
    const inspection = publicCategories.data.categories.find((row: { slug: string }) => row.slug === "home-inspection");
    assert(inspection?.clientNoun === "Homeowner", "home inspection is for homeowners");
    assert(
      inspection?.summary === "Full home inspections, 4-point, wind mitigation, and pre-listing checks from inspectors your circles trust.",
      "home inspection summary",
    );
    const inspectionKeys = (inspection?.fields ?? []).map((field: { key: string }) => field.key);
    assert(
      ["licensed", "insured", "fourPointWindMit", "sameDayReport", "inspectionType", "sqft", "notes"].every((key) => inspectionKeys.includes(key)),
      "home inspection fields",
    );
    const inspectionType = (inspection?.fields ?? []).find((field: { key: string }) => field.key === "inspectionType");
    assert(
      ["Full home inspection", "4-point & wind mitigation", "Pre-listing inspection", "New construction / phase", "Other"].every((option) => inspectionType?.options?.includes(option)),
      "home inspection types",
    );
    assert(
      publicCategories.data.categories.every((row: { subServices?: string[] }) => (row.subServices?.length ?? 0) >= 5 && (row.subServices?.length ?? 0) <= 9),
      "every trade lists 5 to 9 specialties",
    );
    const inspectionSpecialties = [
      "Full home inspection", "4-point inspection", "Wind mitigation", "Mold testing", "Radon testing",
      "Water quality testing", "Sewer scope", "Thermal imaging", "Pre-listing inspection",
    ];
    assert(inspectionSpecialties.every((name) => inspection?.subServices?.includes(name)), "home inspection specialties");
    const realtorCircle: {
      slug: string;
      name: string;
      providerNoun: string;
      clientNoun: string;
      rateLabel: string;
      feePercent: number;
      subServices: string[];
      fields: string[];
      select: { key: string; options: string[] };
    }[] = [
      {
        slug: "real-estate-agent",
        name: "Real estate agent",
        providerNoun: "Agent",
        clientNoun: "Client",
        rateLabel: "consultation",
        feePercent: 0,
        subServices: ["Buyer representation", "Listing / selling", "Market valuation (CMA)", "Relocation / out-of-area referral", "Investment properties", "New construction"],
        fields: ["brokerage", "licenseNumber", "serviceAreas", "transactionType"],
        select: { key: "transactionType", options: ["Buying", "Selling", "Both", "Referral"] },
      },
      {
        slug: "loan-officer",
        name: "Loan officer / mortgage broker",
        providerNoun: "Loan officer",
        clientNoun: "Client",
        rateLabel: "consultation",
        feePercent: 0,
        subServices: ["Pre-approval", "Conventional loan", "FHA / VA loan", "Jumbo loan", "Refinance", "Construction / rehab loan", "HELOC"],
        fields: ["nmlsId", "lenderName", "loanType", "timeline"],
        select: { key: "loanType", options: ["Pre-approval", "Conventional loan", "FHA / VA loan", "Jumbo loan", "Refinance", "Construction / rehab loan", "HELOC"] },
      },
      {
        slug: "land-surveyor",
        name: "Land surveyor",
        providerNoun: "Surveyor",
        clientNoun: "Client",
        rateLabel: "survey",
        feePercent: 10,
        subServices: ["Boundary survey", "Elevation certificate", "ALTA / NSPS survey", "Lot stakeout", "New construction survey", "Fence line survey"],
        fields: ["licensed", "rushAvailable", "parcelAddress", "surveyType"],
        select: { key: "surveyType", options: ["Boundary survey", "Elevation certificate", "ALTA / NSPS survey", "Lot stakeout", "New construction survey", "Fence line survey"] },
      },
      {
        slug: "insurance-agent",
        name: "Insurance agent",
        providerNoun: "Insurance agent",
        clientNoun: "Client",
        rateLabel: "quote",
        feePercent: 0,
        subServices: ["Homeowners policy", "Wind / hurricane coverage", "Flood insurance", "4-point & wind-mit binder", "Landlord / investment policy", "Auto + home bundle"],
        fields: ["agencyName", "independentBroker", "coverageNeeded", "closingDate"],
        select: { key: "coverageNeeded", options: ["Homeowners policy", "Wind / hurricane coverage", "Flood insurance", "4-point & wind-mit binder", "Landlord / investment policy", "Auto + home bundle"] },
      },
      {
        slug: "title-closing",
        name: "Title & closing professional",
        providerNoun: "Title pro",
        clientNoun: "Client",
        rateLabel: "closing",
        feePercent: 0,
        subServices: ["Title search & insurance", "Escrow coordination", "Residential closing", "Refinance closing", "Mobile notary / mail-away", "FSBO closing"],
        fields: ["titleCompany", "mobileClosing", "closingType", "targetClosingDate"],
        select: { key: "closingType", options: ["Title search & insurance", "Escrow coordination", "Residential closing", "Refinance closing", "Mobile notary / mail-away", "FSBO closing"] },
      },
    ];
    assert(realtorCircle.length === 5, "realtor circle adds 5 categories");
    for (const expected of realtorCircle) {
      const item = publicCategories.data.categories.find((row: { slug: string }) => row.slug === expected.slug) as {
        name?: string;
        providerNoun?: string;
        clientNoun?: string;
        rateLabel?: string;
        ageGate?: boolean;
        summary?: string;
        active?: boolean;
        subServices?: string[];
        fields?: { key: string; type?: string; profile?: boolean; job?: boolean; options?: string[] }[];
      } | undefined;
      assert(live.includes(expected.slug), `${expected.slug} is in the live catalog`);
      assert(item?.active === true, `${expected.slug} is active on /api/categories`);
      assert(
        item?.name === expected.name &&
          item?.providerNoun === expected.providerNoun &&
          item?.clientNoun === expected.clientNoun &&
          item?.rateLabel === expected.rateLabel,
        `${expected.slug} copy`,
      );
      assert(item?.ageGate === false && Boolean(item?.summary), `${expected.slug} is an adult-optional trade with a summary`);
      assert(!/deposit|down[- ]payment|card[- ]hold|upfront/i.test(`${item?.name} ${item?.summary}`), `${expected.slug} copy stays off payment collection`);
      const keys = (item?.fields ?? []).map((field) => field.key);
      assert(expected.fields.every((key) => keys.includes(key)), `${expected.slug} fields`);
      const profileCount = (item?.fields ?? []).filter((field) => field.profile).length;
      const jobCount = (item?.fields ?? []).filter((field) => field.job).length;
      assert(profileCount >= 2 && profileCount <= 4 && jobCount >= 1 && jobCount <= 3, `${expected.slug} field counts`);
      const select = (item?.fields ?? []).find((field) => field.key === expected.select.key);
      assert(
        select?.type === "select" &&
          select.job === true &&
          select.options?.length === expected.select.options.length &&
          expected.select.options.every((option) => select.options?.includes(option)),
        `${expected.slug} ${expected.select.key} choices`,
      );
      assert(
        item?.subServices?.length === expected.subServices.length &&
          expected.subServices.every((name) => item.subServices?.includes(name)),
        `${expected.slug} specialties`,
      );
      assert(
        summary.data.categories.find((row: { slug: string; feePercent: number; active: boolean }) => row.slug === expected.slug)?.feePercent === expected.feePercent &&
          summary.data.categories.find((row: { slug: string; active: boolean }) => row.slug === expected.slug)?.active === true,
        `${expected.slug} fee`,
      );
    }
    const agentPro = await call("/api/auth/register", {
      body: {
        name: "Riley Agent",
        email: "riley.agent@example.com",
        password: "reliakin1",
        role: "sitter",
        category: "real-estate-agent",
        subServices: ["Buyer representation", "Listing / selling"],
        ...adult,
      },
    });
    assert(agentPro.status === 201, `realtor signup uses the same register path ${agentPro.status} ${agentPro.data.error ?? ""}`);
    const agentSaved = await call("/api/me/services", {
      method: "PUT",
      token: agentPro.data.token,
      body: {
        category: "real-estate-agent",
        rateCents: 15000,
        profile: { brokerage: "Harbor Realty", licenseNumber: "SL123", serviceAreas: "Ocala" },
        subServices: ["Buyer representation"],
      },
    });
    assert(agentSaved.status === 200, `realtor profile save ${agentSaved.status} ${agentSaved.data.error ?? ""}`);
    assert(
      agentSaved.data.services[0]?.category === "real-estate-agent" &&
        agentSaved.data.services[0]?.rateLabel === "consultation" &&
        agentSaved.data.services[0]?.profile?.brokerage === "Harbor Realty",
      "realtor profile uses the shared service desk",
    );
    const agentSearch = await call("/api/search?scope=out&category=real-estate-agent", { token: chris });
    assert(agentSearch.data.rateLabel === "consultation", "search rate label follows the catalog");
    assert(
      (agentSearch.data.sitters as { id: string }[]).some((row) => row.id === agentPro.data.user.id),
      "the same search lists a realtor",
    );
    const agentJob = await call("/api/clubs/club_east/jobs", {
      token: chris,
      body: {
        date: "2027-02-02",
        startTime: "10:00",
        endTime: "11:00",
        hourlyRateCents: 15000,
        category: "real-estate-agent",
        details: { transactionType: "Buying" },
        specialties: ["Buyer representation"],
      },
    });
    assert(agentJob.status === 201 && agentJob.data.booking.category === "real-estate-agent", `realtor job ${agentJob.status} ${agentJob.data.error ?? ""}`);
    assert(agentJob.data.booking.details.transactionType === "Buying", "realtor job keeps the transaction type");
    const badTransaction = await call("/api/clubs/club_east/jobs", {
      token: chris,
      body: {
        date: "2027-02-03",
        startTime: "10:00",
        endTime: "11:00",
        hourlyRateCents: 15000,
        category: "real-estate-agent",
        details: { transactionType: "Renting" },
      },
    });
    assert(badTransaction.status === 400, "realtor jobs use the same field checks");
    const sitterPost = await call("/api/clubs/club_east/jobs", { token: sarah, body: {} });
    assert(sitterPost.status === 403, "sitter cannot post a job");
    assert(sitterPost.data.error === "Only clients in this circle can post a job.", "job error says circle");

    const ana = await login("ana@ocala.example");
    const diego = await login("diego@pros.example");
    const lawnJob = await call("/api/clubs/club_lawn/jobs", {
      token: ana,
      body: {
        date: "2026-12-28",
        startTime: "09:00",
        endTime: "10:00",
        hourlyRateCents: 4500,
        category: "lawn",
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
        category: "lawn",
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
    const bookedCategories = (analytics.data.byCategory ?? []).map((row: { category: string }) => row.category);
    assert(
      analytics.data.openDisputes >= 1 &&
        bookedCategories.includes("babysitting") &&
        bookedCategories.includes("home-inspection") &&
        bookedCategories.includes("lawn") &&
        bookedCategories.includes("roofing"),
      `analytics ${bookedCategories.join(",")}`,
    );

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
    assert(booked.status === 201 && booked.data.held === false, `book ${booked.data.error ?? booked.status}`);
    assert(booked.data.booking.status === "confirmed" && booked.data.booking.paymentStatus === "unpaid", "a booking confirms without collecting a card");
    assertNoFee(booked.data, "book flow");
    assert(booked.data.cardLast4 == null, "booking does not store a card");

    const preview = await call("/api/invites/noble-customers");
    assert(preview.status === 200 && preview.data.memberCount >= 2 && preview.data.providerCount >= 1, "invite preview counts");
    assert(preview.data.inviterName && preview.data.clubName, "invite preview names");
    await call("/api/clubs/club_east", { method: "PATCH", token: chris, body: { joinPolicy: "approval" } });
    const gated = await call("/api/clubs/club_east/invites", { token: chris, body: { role: "parent", name: "Casey Wait" } });
    const casey = await call("/api/auth/register", {
      body: { name: "Casey Wait", email: "casey@example.com", password: "reliakin", role: "parent", ...adult },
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
    const mayaPro = await call("/api/clubs/club_noble/invites", { token: maya, body: { role: "sitter", name: "Nope", service: "plumbing" } });
    assert(mayaPro.status === 403, "customers cannot invite a pro");
    const ownerPro = await call("/api/clubs/club_noble/invites", { token: chris, body: { role: "sitter", name: "Pat Painter", service: "painting", note: "She matches the report." } });
    assert(ownerPro.status === 201 && ownerPro.data.role === "sitter", `owner invites a pro ${ownerPro.status} ${ownerPro.data.error ?? ""}`);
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
      body: { name: "Ava Agent", email: "ava.agent@example.com", password: "reliakin", role: "parent", ...adult },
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
      body: { name: "Pat Client", email: "client.pat@example.com", password: "reliakin", role: "parent", ...adult },
    });
    const patJoin = await call(`/api/invites/${referred.data.token}/accept`, { method: "POST", token: pat.data.token });
    assert(patJoin.status === 200 && patJoin.data.pending === false, "referred client joins");
    const referrals = await call("/api/clubs/club_noble", { token: chris });
    assert(referrals.data.referrals.some((row: { agentId: string; count: number }) => row.agentId === laurenMe.data.user.id && row.count >= 1), "owner sees the agent count");
    assert(referrals.data.members.some((member: { name: string; referredBy?: { id: string } | null }) => member.name === "Pat Client" && member.referredBy?.id === laurenMe.data.user.id), "owner sees who referred the customer");
    const patView = await call("/api/clubs/club_noble", { token: pat.data.token });
    assert(patView.data.members.length === 0 && !JSON.stringify(patView.data.members).includes("Maya"), "new customer cannot list members");
    assertNoFee(patView.data, "business club");

    const ocala = zipByCode("34470");
    const belleview = zipByCode("34420");
    const gainesville = zipByCode("32601");
    const origin = zipByCode("34471");
    assert(ocala?.city === "Ocala" && ocala.county === "Marion", "ocala centroid");
    assert(origin && belleview && milesBetween(origin, belleview) <= 25, "belleview inside 25 miles");
    assert(origin && gainesville && milesBetween(origin, gainesville) > 25, "gainesville beyond 25 miles");
    const diegoArea: ServiceArea = {
      places: [{ kind: "county", name: "Marion" }],
      zips: [],
      radiusMiles: 25,
      baseZip: "34471",
      note: "Travel fee outside Marion County",
    };
    const alachua: ServiceArea = { places: [{ kind: "county", name: "Alachua" }], zips: [], radiusMiles: null, baseZip: null, note: null };
    const mayaPlace = { city: "Ocala", zip: "34470" };
    assert(coverageFor(diegoArea, mayaPlace) === "in", "marion county covers ocala");
    assert(coverageFor({ places: [], zips: [], radiusMiles: 25, baseZip: "34471", note: null }, mayaPlace) === "in", "radius covers ocala");
    assert(coverageFor({ places: [], zips: [], radiusMiles: 25, baseZip: "34471", note: null }, { city: "Gainesville", zip: "32601" }) === "out", "radius misses gainesville");
    assert(coverageFor({ places: [{ kind: "city", name: "Ocala" }], zips: [], radiusMiles: null, baseZip: null, note: null }, { city: "ocala", zip: null }) === "in", "city match ignores case");
    assert(coverageFor(alachua, mayaPlace) === "out", "alachua misses ocala");
    assert(coverageFor({ places: [], zips: ["34470"], radiusMiles: null, baseZip: null, note: null }, mayaPlace) === "in", "zip list hit");
    assert(coverageFor(null, mayaPlace) === "unknown", "blank area is unknown");
    assert(areaLine(diegoArea) === "Within 25 mi of 34471", "radius line");
    assert(areaLine({
      places: [
        { kind: "city", name: "Ocala" },
        { kind: "city", name: "Belleview" },
        { kind: "city", name: "The Villages" },
      ],
      zips: [],
      radiusMiles: null,
      baseZip: null,
      note: null,
    }) === "Serves Ocala, Belleview, The Villages", "city line");

    const areaSearch = await call("/api/search?scope=in&category=babysitting", { token: maya });
    const ranked = areaSearch.data.sitters as { id: string; coverage: string; areaLine: string | null }[];
    const rankOf = (id: string) => ranked.findIndex((row) => row.id === id);
    const sarahRow = ranked.find((row) => row.id === "usr_sarah");
    const jessRow = ranked.find((row) => row.id === "usr_jess");
    const nicoleRow = ranked.find((row) => row.id === "usr_nicole");
    assert(sarahRow?.coverage === "in" && sarahRow.areaLine === "Serves Ocala, Belleview, The Villages", "sarah serves maya");
    assert(jessRow?.coverage === "out" && jessRow.areaLine === "Serves Alachua County", "jess is outside");
    assert(nicoleRow?.coverage === "unknown" && !nicoleRow.areaLine, "unset area has no warning");
    assert(rankOf("usr_sarah") < rankOf("usr_nicole") && rankOf("usr_nicole") < rankOf("usr_jess"), "in, then unknown, then outside");
    assert(!ranked.some((row) => row.id === "usr_holly" || row.id === "usr_wes" || row.id === "usr_rita" || row.id === "usr_dale"), "other trades stay out of babysitting search");
    const dogSearch = await call("/api/search?scope=in&category=dog-sitting", { token: maya });
    const dogSitters = dogSearch.data.sitters as { id: string; coverage: string }[];
    assert(dogSearch.data.rateLabel === "day", "search reports the day rate");
    assert(dogSitters.some((row) => row.id === "usr_holly" && row.coverage === "in"), "holly covers maya's area");
    assert(!dogSitters.some((row) => row.id === "usr_sarah" || row.id === "usr_diego"), "other trades stay out of dog sitting");
    const wellSearch = await call("/api/search?scope=in&category=well-service", { token: maya });
    const wellSitters = wellSearch.data.sitters as { id: string; coverage: string }[];
    assert(wellSitters.some((row) => row.id === "usr_wes" && row.coverage === "in"), "wes covers maya's area");
    assert(!wellSitters.some((row) => row.id === "usr_rita" || row.id === "usr_holly"), "well search is only well techs");
    const roofSearch = await call("/api/search?scope=in&category=roofing", { token: maya });
    const roofSitters = roofSearch.data.sitters as { id: string; coverage: string }[];
    assert(roofSitters.some((row) => row.id === "usr_rita" && row.coverage === "in"), "rita covers maya's area");
    assert(!roofSitters.some((row) => row.id === "usr_wes" || row.id === "usr_sarah"), "roofing search is only roofers");
    const moldSearch = await call("/api/search?scope=in&category=babysitting&q=mold", { token: maya });
    const moldSitters = moldSearch.data.sitters as { id: string }[];
    assert(moldSitters.some((row) => row.id === "usr_dale") && !moldSitters.some((row) => row.id === "usr_sarah"), "mold matches the inspector from any trade");
    const radonSearch = await call("/api/search?scope=in&category=all&q=radon", { token: maya });
    assert((radonSearch.data.sitters as { id: string }[]).some((row) => row.id === "usr_dale"), "any service still finds radon");
    const specialtySearch = await call("/api/search?scope=in&category=home-inspection&specialty=Radon%20testing", { token: maya });
    const radonPros = specialtySearch.data.sitters as { id: string; coverage: string; specialties: string[] }[];
    assert(radonPros.some((row) => row.id === "usr_dale" && row.coverage === "in" && row.specialties.includes("Radon testing")), "the radon chip finds Dale");
    assert(!radonPros.some((row) => row.id === "usr_sarah"), "the radon chip skips sitters");
    const eastDale = await call("/api/clubs/club_east", { token: chris });
    const daleCard = eastDale.data.providers.find((pro: { id: string; services?: { subServices?: string[] }[] }) => pro.id === "usr_dale");
    assert(
      ["Full home inspection", "4-point inspection", "Wind mitigation", "Mold testing", "Radon testing", "Water quality testing"].every((name) => daleCard?.services?.some((service: { subServices?: string[] }) => service.subServices?.includes(name))),
      "Dale's circle card lists his specialties",
    );
    const nia = await call("/api/auth/register", {
      body: {
        name: "Nia Cole",
        email: "nia.cole@example.com",
        password: "reliakin1",
        role: "sitter",
        category: "home-inspection",
        subServices: ["Mold testing", "Radon testing", "Sewer scope"],
        ...adult,
      },
    });
    assert(nia.status === 201, `specialty signup ${nia.status} ${nia.data.error ?? ""}`);
    const niaServices = await call("/api/me/services", { token: nia.data.token });
    assert(
      ["Mold testing", "Radon testing", "Sewer scope"].every((name) => niaServices.data.services[0]?.subServices?.includes(name)),
      "signup stores specialties",
    );
    const niaSaved = await call("/api/me/services", {
      method: "PUT",
      token: nia.data.token,
      body: {
        category: "home-inspection",
        rateCents: 30000,
        profile: { licensed: true },
        subServices: ["Mold testing", "Radon testing", "Sewer scope", "Pool cages"],
      },
    });
    assert(niaSaved.data.services[0]?.subServices?.includes("Pool cages"), "a custom specialty sticks");
    const poolCage = await call("/api/search?scope=out&q=Pool%20cages", { token: maya });
    const cagePros = poolCage.data.sitters as { id: string }[];
    assert(cagePros.some((row) => row.id === nia.data.user.id) && !cagePros.some((row) => row.id === "usr_dale"), "outside search finds the custom specialty");
    const inspectionJob = await call("/api/clubs/club_east/jobs", {
      token: chris,
      body: {
        date: "2026-12-29",
        startTime: "09:00",
        endTime: "12:00",
        hourlyRateCents: 35000,
        category: "home-inspection",
        details: { inspectionType: "Full home inspection", sqft: 1800 },
        specialties: ["Mold testing", "Radon testing"],
      },
    });
    assert(inspectionJob.status === 201, `inspection job ${inspectionJob.status} ${inspectionJob.data.error ?? ""}`);
    assert(String(inspectionJob.data.booking.details.specialties).includes("Mold testing"), "the job keeps the specialties");
    const noblePros = await call("/api/clubs/club_noble", { token: maya });
    const helen = noblePros.data.providers.find((row: { id: string }) => row.id === "usr_helen");
    assert(String(helen?.areaLine).includes("34470"), "club list shows zip area");
    const diegoToken = await login("diego@pros.example");
    const diegoMe = await call("/api/me", { token: diegoToken });
    assert(diegoMe.data.user.serviceArea.radiusMiles === 25 && diegoMe.data.user.serviceArea.baseZip === "34471", "diego radius");
    assert(diegoMe.data.user.areaNote === "Travel fee outside Marion County", "diego note");
    const blockedArea = await call("/api/me/service-area", {
      method: "PUT",
      token: maya,
      body: { places: [], zips: ["34470"], radiusMiles: null, baseZip: null, note: null },
    });
    assert(blockedArea.status === 403, "customers cannot set a service area");
    const savedArea = await call("/api/me/service-area", {
      method: "PUT",
      token: sarah,
      body: { places: [{ kind: "city", name: "Williston" }], zips: ["32696"], radiusMiles: 10, baseZip: "34471", note: "Weekends only" },
    });
    assert(savedArea.status === 200 && savedArea.data.serviceArea.zips[0] === "32696", "provider saves an area");
    assert(savedArea.data.serviceArea.places.some((place: { name: string }) => place.name === "Williston"), "free-text city");
    const badRadius = await call("/api/me/service-area", { method: "PUT", token: sarah, body: { radiusMiles: 500, baseZip: "34471" } });
    assert(badRadius.status === 400, "radius is bounded");

    const timId = tim.data.user.id as string;
    const sharedTim = await call("/api/clubs/club_horse/providers", {
      token: chris,
      body: { providerId: timId, fromClubId: "club_east", note: "He hung shelves for the neighbors." },
    });
    assert(sharedTim.status === 201, `share tim ${sharedTim.status} ${sharedTim.data.error ?? ""}`);
    const ownerCard = await call("/api/clubs/club_east", { token: chris });
    assert(ownerCard.data.providers.find((pro: { id: string; actions: { remove: boolean } }) => pro.id === "usr_sarah")?.actions.remove === true, "the owner can remove a pro");
    const ownerRemove = await call(`/api/clubs/club_east/providers/${timId}`, { method: "DELETE", token: chris });
    assert(ownerRemove.status === 200 && ownerRemove.data.removed === true, `owner remove ${ownerRemove.status} ${ownerRemove.data.error ?? ""}`);
    const eastWithout = await call("/api/clubs/club_east", { token: chris });
    assert(!eastWithout.data.providers.some((pro: { id: string }) => pro.id === timId), "tim left this circle only");
    const horseWith = await call("/api/clubs/club_horse", { token: chris });
    assert(horseWith.data.providers.some((pro: { id: string }) => pro.id === timId), "tim stays in the other circle");
    const timProfile = await call(`/api/sitters/${timId}`, { token: chris });
    assert(timProfile.status === 200 && timProfile.data.sitter.name === "Tim Wood", "removing a pro keeps the profile");
    const bobRemove = await call("/api/clubs/club_east/providers/usr_sarah", { method: "DELETE", token: bob });
    assert(bobRemove.status === 403, "a member cannot remove a pro");
    const addedBy = await call("/api/clubs/club_east/providers/usr_jess", { method: "DELETE", token: maya });
    assert(addedBy.status === 403, "adding a pro does not let you remove them");
    assert(eastWithout.data.providers.some((pro: { id: string }) => pro.id === "usr_jess"), "jess stays in the circle");
    const mayaNobleRemove = await call("/api/clubs/club_noble/providers/usr_helen", { method: "DELETE", token: maya });
    assert(mayaNobleRemove.status === 403, "a business member cannot remove a pro");
    const mayaNobleVouch = await call("/api/clubs/club_noble/providers/usr_helen/vouch", { method: "DELETE", token: maya });
    assert(mayaNobleVouch.status === 403, "a business member cannot take a pro off the list");
    const nobleAdd = await call("/api/clubs/club_noble/providers", { token: chris, body: { providerId: "usr_aiden" } });
    assert(nobleAdd.status === 201, `owner adds a business pro ${nobleAdd.status} ${nobleAdd.data.error ?? ""}`);
    const mayaStill = await call("/api/clubs/club_noble/providers/usr_aiden", { method: "DELETE", token: maya });
    assert(mayaStill.status === 403, "a business member still cannot remove a new pro");
    const nobleDrop = await call("/api/clubs/club_noble/providers/usr_aiden", { method: "DELETE", token: chris });
    assert(nobleDrop.status === 200, "the business owner can remove a pro");
    const nobleNow = await call("/api/clubs/club_noble", { token: chris });
    assert(!nobleNow.data.providers.some((pro: { id: string }) => pro.id === "usr_aiden"), "aiden left the business circle");
    const horseAiden = await call("/api/clubs/club_horse", { token: chris });
    assert(horseAiden.data.providers.some((pro: { id: string }) => pro.id === "usr_aiden"), "aiden stays in horse country");
    const chrisVouch = await call("/api/vouches", {
      token: chris,
      body: { clubId: "club_east", providerId: "usr_sarah", body: "The kids still ask for her." },
    });
    assert(chrisVouch.status === 201, "the owner can vouch too");
    const bobCard = await call("/api/clubs/club_east", { token: bob });
    const sarahForBob = bobCard.data.providers.find((pro: { id: string; actions: { unvouch: boolean; remove: boolean } }) => pro.id === "usr_sarah");
    assert(sarahForBob?.actions.unvouch === true && sarahForBob.actions.remove === false, "the voucher can take back their own vouch");
    const pulled = await call("/api/clubs/club_east/providers/usr_sarah/vouch", { method: "DELETE", token: bob });
    assert(pulled.status === 200 && pulled.data.removed === false, `vouch withdrawn, pro stays ${pulled.data.error ?? pulled.data.removed}`);
    const afterPull = await call("/api/clubs/club_east", { token: chris });
    const sarahAfter = afterPull.data.providers.find((pro: { id: string; vouches?: { name: string }[] }) => pro.id === "usr_sarah");
    assert(Boolean(sarahAfter), "sarah stays when someone else has vouched");
    assert(!sarahAfter.vouches?.some((vouch: { name: string }) => vouch.name === "Bob Smith"), "bob's vouch is gone");
    assert(sarahAfter.vouches?.some((vouch: { name: string }) => vouch.name === "Chris Ulrich"), "chris's vouch remains");
    const circleId = made.data.club.id as string;
    const bobInvite = await call(`/api/clubs/${circleId}/invites`, { token: chris, body: { role: "parent", name: "Bob Smith" } });
    assert(bobInvite.status === 201, `invite bob ${bobInvite.status} ${bobInvite.data.error ?? ""}`);
    const bobJoin = await call(`/api/invites/${bobInvite.data.token}/accept`, { method: "POST", token: bob });
    assert(bobJoin.status === 200 && bobJoin.data.pending === false, "bob joins the new circle");
    const parked = await call(`/api/clubs/${circleId}/providers`, { token: chris, body: { providerId: "usr_aiden" } });
    assert(parked.status === 201, `add aiden ${parked.status} ${parked.data.error ?? ""}`);
    const lone = await call("/api/vouches", {
      token: bob,
      body: { clubId: circleId, providerId: "usr_aiden", body: "Good when the cousins are over." },
    });
    assert(lone.status === 201, "one vouch");
    const dropped = await call(`/api/clubs/${circleId}/providers/usr_aiden/vouch`, { method: "DELETE", token: bob });
    assert(dropped.status === 200 && dropped.data.removed === true, `last vouch drops the pro ${dropped.status} ${dropped.data.error ?? ""}`);
    const pickupNow = await call(`/api/clubs/${circleId}`, { token: chris });
    assert(!pickupNow.data.providers.some((pro: { id: string }) => pro.id === "usr_aiden"), "aiden left the circle with no vouch left");
    const stillHorse = await call("/api/clubs/club_horse", { token: chris });
    assert(stillHorse.data.providers.some((pro: { id: string }) => pro.id === "usr_aiden"), "the last vouch does not touch other circles");
    const aidenProfile = await call("/api/sitters/usr_aiden", { token: chris });
    assert(aidenProfile.status === 200 && String(aidenProfile.data.sitter.name).includes("Aiden"), "the profile stays");
    const priya = await login("priya@ocala.example");
    const priyaCard = await call("/api/clubs/club_east", { token: priya });
    const sarahForPriya = priyaCard.data.providers.find((pro: { id: string; actions: { hide: boolean; flag: boolean; remove: boolean; unvouch: boolean } }) => pro.id === "usr_sarah");
    assert(sarahForPriya?.actions.hide === true && sarahForPriya.actions.flag === true && sarahForPriya.actions.remove === false && sarahForPriya.actions.unvouch === false, "a member can hide or flag");
    const hide = await call("/api/clubs/club_east/providers/usr_sarah/hide", { method: "POST", token: priya });
    assert(hide.status === 200, "hide");
    const priyaHidden = await call("/api/clubs/club_east", { token: priya });
    assert(!priyaHidden.data.providers.some((pro: { id: string }) => pro.id === "usr_sarah"), "sarah is off priya's list");
    assert(priyaHidden.data.hidden.some((pro: { id: string }) => pro.id === "usr_sarah"), "the hide is personal");
    const chrisSees = await call("/api/clubs/club_east", { token: chris });
    assert(chrisSees.data.providers.some((pro: { id: string }) => pro.id === "usr_sarah"), "everyone else still sees sarah");
    const showAgain = await call("/api/clubs/club_east/providers/usr_sarah/hide", { method: "DELETE", token: priya });
    assert(showAgain.status === 200, "show again");
    const priyaSees = await call("/api/clubs/club_east", { token: priya });
    assert(priyaSees.data.providers.some((pro: { id: string }) => pro.id === "usr_sarah"), "sarah is back on priya's list");
    const blank = await call("/api/clubs/club_east/providers/usr_nicole/flag", { method: "POST", token: priya, body: { note: "  " } });
    assert(blank.status === 400, "a flag needs a note");
    const flag = await call("/api/clubs/club_east/providers/usr_nicole/flag", { method: "POST", token: priya, body: { note: "The Saturday visit ran long." } });
    assert(flag.status === 200, "flag");
    const ownerFlags = await call("/api/clubs/club_east", { token: chris });
    const nicole = ownerFlags.data.providers.find((pro: { id: string; flags?: { name: string; note: string }[] }) => pro.id === "usr_nicole");
    assert(nicole?.flags?.some((item: { name: string; note: string }) => item.name === "Priya Patel" && item.note.includes("Saturday")), "the owner sees the flag");
    const priyaFlags = await call("/api/clubs/club_east", { token: priya });
    const nicolePriya = priyaFlags.data.providers.find((pro: { id: string; flags?: unknown; flaggedByMe?: boolean }) => pro.id === "usr_nicole");
    assert(nicolePriya?.flaggedByMe === true && !nicolePriya.flags, "the flag stays with the owner");
    const mayaFlags = await call("/api/clubs/club_east", { token: maya });
    const nicoleMaya = mayaFlags.data.providers.find((pro: { id: string; flags?: unknown }) => pro.id === "usr_nicole");
    assert(!nicoleMaya?.flags, "another member does not see the flag");
    const sitterHide = await call("/api/clubs/club_east/providers/usr_nicole/hide", { method: "POST", token: sarah });
    assert(sitterHide.status === 403, "a pro cannot change the circle list");

    const privateLine = "prefers texts after 5pm";
    const memberNotes = await call("/api/clubs/club_east/notes", { token: chris });
    assert(memberNotes.status === 200, `member notes ${memberNotes.status} ${memberNotes.data.error ?? ""}`);
    assert(memberNotes.data.notes.some((note: { body: string; pro?: { name: string } | null; author: { name: string } }) => note.body.includes(privateLine) && note.pro?.name.includes("Diego") && note.author.name === "Maya Alvarez"), "east has a private note about Diego");
    const bobNotes = await call("/api/clubs/club_east/notes", { token: bob });
    assert(bobNotes.status === 200 && bobNotes.data.notes.some((note: { body: string }) => note.body.includes("ride home after 9")), "another member can read the notes");
    const written = await call("/api/clubs/club_east/notes", {
      token: bob,
      body: { body: "The side gate sticks.", providerId: "usr_sarah" },
    });
    assert(written.status === 201 && written.data.id, `note created ${written.status} ${written.data.error ?? ""}`);
    const edited = await call(`/api/clubs/club_east/notes/${written.data.id}`, {
      method: "PATCH",
      token: bob,
      body: { body: "The side gate sticks after rain.", providerId: "usr_sarah" },
    });
    assert(edited.status === 200, `note edited ${edited.status} ${edited.data.error ?? ""}`);
    const afterEdit = await call("/api/clubs/club_east/notes", { token: chris });
    assert(afterEdit.data.notes.some((note: { body: string }) => note.body.includes("after rain")), "the edited note is saved");
    const mayaDelete = await call(`/api/clubs/club_east/notes/${written.data.id}`, { method: "DELETE", token: maya });
    assert(mayaDelete.status === 403, "another member cannot delete the note");
    const bobDelete = await call(`/api/clubs/club_east/notes/${written.data.id}`, { method: "DELETE", token: bob });
    assert(bobDelete.status === 200, "the author can delete their note");
    const afterDelete = await call("/api/clubs/club_east/notes", { token: chris });
    assert(!afterDelete.data.notes.some((note: { body: string }) => note.body.includes("after rain")), "the deleted note is gone");
    const mayaNote = await call("/api/clubs/club_east/notes", { token: maya, body: { body: "Leave the hose out." } });
    assert(mayaNote.status === 201, "maya can leave a note");
    const ownerDelete = await call(`/api/clubs/club_east/notes/${mayaNote.data.id}`, { method: "DELETE", token: chris });
    assert(ownerDelete.status === 200, "the owner can delete any note");
    const sarahRead = await call("/api/clubs/club_east/notes", { token: sarah });
    assert(sarahRead.status === 403, "a pro in the circle cannot read private notes");
    const sarahWrite = await call("/api/clubs/club_east/notes", { token: sarah, body: { body: "I can see this." } });
    assert(sarahWrite.status === 403, "a pro in the circle cannot post private notes");
    const outsideNotes = await call("/api/clubs/club_east/notes", { token: ana });
    assert(outsideNotes.status === 403, "a non-member cannot read private notes");
    const outsiderWrite = await call("/api/clubs/club_east/notes", { token: ana, body: { body: "I am not in this circle." } });
    assert(outsiderWrite.status === 403, "a non-member cannot post private notes");
    const sarahClub = await call("/api/clubs/club_east", { token: sarah });
    const sarahPrivateHome = await call("/api/home", { token: sarah });
    const sarahDiego = await call("/api/sitters/usr_diego", { token: sarah });
    assert(sarahDiego.status === 403, `a pro cannot open another pro ${sarahDiego.status} ${sarahDiego.data.error ?? ""}`);
    assert(Array.isArray(sarahClub.data.members) && sarahClub.data.members.length === 0, "a pro receives an empty member list");
    assert(sarahClub.data.memberCount >= 2, "a pro still sees how many members are in the circle");
    assert((sarahClub.data.providers ?? []).length === 0, "a pro sees no other pros in the circle");
    assert((sarahPrivateHome.data.overlaps ?? []).length === 0, "a pro sees no overlapping pros");
    assert(
      (sarahPrivateHome.data.clubs ?? []).every((club: { pros?: unknown[] }) => (club.pros ?? []).length === 0),
      "a pro's circles list no other pros",
    );
    const leaked = `${JSON.stringify(sarahClub.data)} ${JSON.stringify(sarahPrivateHome.data)} ${JSON.stringify(sarahDiego.data)}`;
    assert(!leaked.includes(privateLine) && !leaked.includes("ride home after 9") && !leaked.includes("Leave the hose"), "pro responses contain no private notes");
    const chrisHome = await call("/api/home", { token: chris });
    assert(!JSON.stringify(chrisHome.data.feed).includes(privateLine), "private notes stay off the circle feed");
    const mayaNobleNotes = await call("/api/clubs/club_noble/notes", { token: maya });
    assert(mayaNobleNotes.status === 403, "a business customer cannot read internal notes");
    const mayaNobleWrite = await call("/api/clubs/club_noble/notes", { token: maya, body: { body: "Customers should not see this." } });
    assert(mayaNobleWrite.status === 403, "a business customer cannot write internal notes");
    const ownerNote = await call("/api/clubs/club_noble/notes", { token: chris, body: { body: "Customer names stay off the shared list." } });
    assert(ownerNote.status === 201, "the business owner can keep an internal note");
    const mayaNoblePage = await call("/api/clubs/club_noble", { token: maya });
    assert(!JSON.stringify(mayaNoblePage.data).includes("Customer names stay off"), "a customer payload hides the owner's notes");
    const agentNotes = await call("/api/clubs/club_noble_agents/notes", { token: agent });
    assert(agentNotes.status === 403, "an agent cannot read the owner notes");

    const scoredAt = Date.parse("2026-06-15T12:00:00.000Z");
    const daysAgo = (days: number) => new Date(scoredAt - days * 86400000).toISOString();
    const dipped = rateScore([
      { stars: 5, at: daysAgo(200), hireAgain: true },
      { stars: 5, at: daysAgo(140), hireAgain: true },
      { stars: 4, at: daysAgo(8), hireAgain: true },
      { stars: 3, at: daysAgo(2), hireAgain: false },
    ], scoredAt);
    assert(dipped.recentCount === 2 && dipped.recentRating === 3.5, `recent dip math ${dipped.recentRating} ${dipped.recentCount}`);
    assert(dipped.overallCount === 4 && dipped.overallRating === 4.3, `overall dip math ${dipped.overallRating}`);
    assert(dipped.wouldHireAgainPct === 75, `hire again ${dipped.wouldHireAgainPct}`);
    assert(dipped.trend === "dip" && dipped.lastRatedStars === 3, `dip trend ${dipped.trend}`);
    const exactDip = rateScore([
      { stars: 5, at: daysAgo(200), hireAgain: true },
      { stars: 5, at: daysAgo(180), hireAgain: true },
      { stars: 5, at: daysAgo(160), hireAgain: true },
      { stars: 4, at: daysAgo(10), hireAgain: true },
      { stars: 4, at: daysAgo(2), hireAgain: true },
    ], scoredAt);
    assert(exactDip.overallRating === 4.6 && exactDip.recentRating === 4 && exactDip.trend === "dip", "a 0.6 drop is a dip");
    const near = rateScore([
      { stars: 5, at: daysAgo(200), hireAgain: true },
      { stars: 5, at: daysAgo(150), hireAgain: true },
      { stars: 5, at: daysAgo(8), hireAgain: true },
      { stars: 4, at: daysAgo(2), hireAgain: true },
    ], scoredAt);
    assert(near.overallRating === 4.8 && near.recentRating === 4.5 && near.trend === "steady", `near miss stays steady ${near.trend}`);
    const low = rateScore([
      { stars: 3, at: daysAgo(4), hireAgain: false },
      { stars: 4, at: daysAgo(1), hireAgain: true },
    ], scoredAt);
    assert(low.trend === "dip" && low.recentRating === 3.5 && low.wouldHireAgainPct === 50, "a recent average under 3.8 dips");
    const rising = rateScore([
      { stars: 3, at: daysAgo(200), hireAgain: false },
      { stars: 3, at: daysAgo(120), hireAgain: true },
      { stars: 5, at: daysAgo(6), hireAgain: true },
      { stars: 5, at: daysAgo(1), hireAgain: true },
    ], scoredAt);
    assert(rising.trend === "rising" && rising.recentRating === 5 && rising.overallRating === 4 && rising.wouldHireAgainPct === 75, `rising ${rising.trend} ${rising.recentRating}`);
    const oneRating = rateScore([{ stars: 2, at: daysAgo(1), hireAgain: false }], scoredAt);
    assert(oneRating.trend === "steady" && oneRating.recentCount === 1 && oneRating.wouldHireAgainPct === 0, "one rating is not a trend");
    const windowed = rateScore([
      { stars: 1, at: daysAgo(91), hireAgain: true },
      { stars: 5, at: daysAgo(90), hireAgain: true },
      { stars: 5, at: daysAgo(0), hireAgain: false },
    ], scoredAt);
    assert(windowed.recentCount === 2 && windowed.recentRating === 5 && windowed.overallCount === 3 && windowed.overallRating === 3.7, `90 day window ${JSON.stringify(windowed)}`);
    assert(windowed.wouldHireAgainPct === 67 && windowed.trend === "rising" && windowed.lastRatedStars === 5, "the 90th day still counts");
    assert(freshnessLabel({ lastRatedAt: daysAgo(3), lastRatedStars: 5 }, scoredAt) === "Last rated 5★ 3 days ago", "freshness stamp");
    assert(freshnessLabel({ lastRatedAt: daysAgo(1), lastRatedStars: 4 }, scoredAt) === "Last rated 4★ 1 day ago", "one day stamp");
    assert(freshnessLabel({ lastRatedAt: new Date(scoredAt - 3 * 3600000).toISOString(), lastRatedStars: 5 }, scoredAt) === "Last rated 5★ today", "today stamp");
    const tone = (recent: number | null, overall: number | null = recent, recentCount = recent == null ? 0 : 2, overallCount = overall == null ? 0 : 2) =>
      ratingTier({ recentRating: recent, recentCount, overallRating: overall, overallCount });
    assert(tone(5).label === "Rock-solid" && tone(5).color === "#0F9D58" && tone(5).soft === "#E8F8F0", "5.0 is emerald");
    assert(tone(4.8).id === "emerald" && tone(4.7).label === "Reliable" && tone(4.7).color === "#0284C7", "4.8 stays rock-solid and 4.7 is reliable");
    assert(tone(4.3).label === "Reliable" && tone(4.3).soft === "#E8F4FD" && tone(4.2).label === "Mixed", "4.3 is sky and 4.2 is amber");
    assert(tone(3.5).label === "Mixed" && tone(3.5).color === "#D97706" && tone(3.5).soft === "#FEF3C7", "3.5 is mixed");
    assert(tone(3.4).label === "Heads up" && tone(3.4).color === "#DC2626" && tone(3.4).soft === "#FEE2E2", "under 3.5 is a heads up");
    assert(tone(null, null, 0, 0).label === "New to circle" && tone(null, null, 0, 0).color === "#64748B" && tone(null, null, 0, 0).soft === "#F1F5F9", "no ratings stay neutral");
    const older = tone(null, 4.9, 0, 3);
    assert(older.label === "Rock-solid" && older.source === "overall", "color falls back to the overall rating");
    const slipped = tone(3.2, 4.9, 2, 8);
    assert(slipped.label === "Heads up" && slipped.source === "recent", "a recent slip beats an old high score");
    assert(ratingLegend() === "Color reflects recent 90-day ratings", "rating legend");

    const sarahScore = await call("/api/sitters/usr_sarah", { token: chris });
    assert(sarahScore.data.sitter.recentRating === 5 && sarahScore.data.sitter.overallRating === 5, `sarah score ${sarahScore.data.sitter.recentRating}`);
    assert(sarahScore.data.sitter.recentCount === 5 && sarahScore.data.sitter.overallCount === 5, `sarah counts ${sarahScore.data.sitter.recentCount}`);
    assert(sarahScore.data.sitter.wouldHireAgainPct === 100 && sarahScore.data.sitter.trend === "steady" && sarahScore.data.sitter.lastRatedStars === 5, "sarah stays fresh");
    assert(sarahScore.data.checkIns.some((row: { body: string; hireAgain: boolean }) => row.body.includes("come back Saturday") && row.hireAgain), "sarah check-ins are on her profile");
    const eastScores = await call("/api/clubs/club_east", { token: chris });
    const sarahOnCard = eastScores.data.providers.find((pro: { id: string; recentRating?: number; wouldHireAgainPct?: number }) => pro.id === "usr_sarah");
    assert(sarahOnCard?.recentRating === 5 && sarahOnCard?.wouldHireAgainPct === 100, "the circle card carries the active score");
    const diegoScore = await call("/api/sitters/usr_diego", { token: chris });
    assert(diegoScore.data.sitter.wouldHireAgainPct === 75, `diego hire again ${diegoScore.data.sitter.wouldHireAgainPct}`);
    assert(diegoScore.data.checkIns.some((row: { hireAgain: boolean; body: string }) => row.hireAgain === false && row.body.includes("clippings")), "a no still counts");

    const timIdCheck = tim.data.user.id as string;
    const badStars = await call(`/api/clubs/club_horse/providers/${timIdCheck}/check-ins`, { token: chris, body: { stars: 6, hireAgain: true } });
    assert(badStars.status === 400, "stars stay between 1 and 5");
    const missingHire = await call(`/api/clubs/club_horse/providers/${timIdCheck}/check-ins`, { token: chris, body: { stars: 5 } });
    assert(missingHire.status === 400, "hire again is required");
    const tooLong = await call(`/api/clubs/club_horse/providers/${timIdCheck}/check-ins`, { token: chris, body: { stars: 5, hireAgain: true, body: "x".repeat(281) } });
    assert(tooLong.status === 400, "a check-in comment stays short");
    const proCheck = await call(`/api/clubs/club_horse/providers/${timIdCheck}/check-ins`, { token: sarah, body: { stars: 5, hireAgain: true } });
    assert(proCheck.status === 403, "a pro cannot check in");
    const selfCheck = await call(`/api/clubs/club_horse/providers/${timIdCheck}/check-ins`, { token: tim.data.token, body: { stars: 5, hireAgain: true } });
    assert(selfCheck.status === 403, "a pro cannot check in on themselves");
    const outsiderCheck = await call(`/api/clubs/club_horse/providers/${timIdCheck}/check-ins`, { token: ana, body: { stars: 5, hireAgain: true } });
    assert(outsiderCheck.status === 403, "a check-in has to come from a shared circle");
    const firstCheck = await call(`/api/clubs/club_horse/providers/${timIdCheck}/check-ins`, {
      token: chris,
      body: { stars: 5, hireAgain: true, body: "Hung the shelves and swept up." },
    });
    assert(firstCheck.status === 201 && firstCheck.data.score.recentRating === 5 && firstCheck.data.score.wouldHireAgainPct === 100 && firstCheck.data.score.trend === "steady", `first check-in ${firstCheck.status} ${firstCheck.data.error ?? ""}`);
    assertNoFee(firstCheck.data, "check-in");
    const secondCheck = await call(`/api/clubs/club_horse/providers/${timIdCheck}/check-ins`, {
      token: chris,
      body: { stars: 4, hireAgain: true, body: "Came back to fix a bracket." },
    });
    assert(secondCheck.status === 201, `second check-in ${secondCheck.status} ${secondCheck.data.error ?? ""}`);
    assert(secondCheck.data.score.recentCount === 2 && secondCheck.data.score.recentRating === 4.5, `rolling score ${secondCheck.data.score.recentRating}`);
    assert(secondCheck.data.score.overallRating === 4.5 && secondCheck.data.score.overallCount === 2, "overall matches when everything is recent");
    assert(secondCheck.data.score.wouldHireAgainPct === 100 && secondCheck.data.score.trend === "steady" && secondCheck.data.score.lastRatedStars === 4, "the newer check-in is the freshness stamp");
    const timSeen = await call(`/api/sitters/${timIdCheck}`, { token: chris });
    assert(timSeen.data.sitter.recentRating === 4.5 && timSeen.data.checkIns.length === 2, "the profile shows both check-ins");
    assert(timSeen.data.checkInClubs.some((club: { id: string }) => club.id === "club_horse"), "the profile offers the shared circle");
    const horseScore = await call("/api/clubs/club_horse", { token: chris });
    const timCard = horseScore.data.providers.find((pro: { id: string; recentRating?: number; wouldHireAgainPct?: number }) => pro.id === timIdCheck);
    assert(timCard?.recentRating === 4.5 && timCard?.wouldHireAgainPct === 100, "the circle card updates after a check-in");
    const feedAfter = await call("/api/home", { token: chris });
    assert(!JSON.stringify(feedAfter.data.feed ?? []).includes("Hung the shelves"), "check-in comments stay off the home feed");

    const mayaHelen = await call("/api/clubs/club_noble/providers/usr_helen/check-ins", {
      token: maya,
      body: { stars: 5, hireAgain: true, body: "Helen was on time." },
    });
    assert(mayaHelen.status === 201, `customer check-in ${mayaHelen.status} ${mayaHelen.data.error ?? ""}`);
    const patHelen = await call("/api/sitters/usr_helen", { token: pat.data.token });
    const hiddenAuthor = (patHelen.data.checkIns ?? []).find((row: { body: string; authorName: string }) => row.body === "Helen was on time.");
    assert(hiddenAuthor?.authorName === "A customer" && !JSON.stringify(patHelen.data.checkIns).includes("Maya"), "another customer does not see who checked in");
    const ownerHelen = await call("/api/sitters/usr_helen", { token: chris });
    assert(ownerHelen.data.checkIns.some((row: { body: string; authorName: string }) => row.body === "Helen was on time." && row.authorName === "Maya Alvarez"), "the owner can see who checked in");
    const agentCheck = await call("/api/clubs/club_noble_agents/providers/usr_helen/check-ins", {
      token: agent,
      body: { stars: 4, hireAgain: true, body: "A client used Helen for the inspection." },
    });
    assert(agentCheck.status === 201, `agent check-in ${agentCheck.status} ${agentCheck.data.error ?? ""}`);

    const tooYoung = await call("/api/auth/register", {
      body: { name: "Young Member", email: "young.member@example.com", password: "reliakin1", role: "parent", dateOfBirth: dobYearsAgo(17), ageConfirmed: true },
    });
    assert(tooYoung.status === 400 && tooYoung.data.error === AGE_RULE, `under-18 member blocked ${tooYoung.data.error}`);
    const childPro = await call("/api/auth/register", {
      body: { name: "Child Pro", email: "child.pro@example.com", password: "reliakin1", role: "sitter", category: "lawn", dateOfBirth: dobYearsAgo(13), guardianName: "Pat Guardian", guardianEmail: "pat.guardian@example.com", guardianConsent: true },
    });
    assert(childPro.status === 400 && childPro.data.error === AGE_RULE, `under-14 pro blocked ${childPro.data.error}`);
    const ageDb = new DatabaseSync(dbPath);
    const childRow = ageDb.prepare("SELECT id FROM users WHERE email = ?").get("child.pro@example.com") as { id: string } | undefined;
    ageDb.close();
    assert(!childRow, "under-14 signup leaves zero user rows");
    const teenSelfGuardian = await call("/api/auth/register", {
      body: {
        name: "Self Teen",
        email: "self.teen@example.com",
        password: "reliakin1",
        role: "sitter",
        category: "lawn",
        dateOfBirth: dobYearsAgo(16),
        guardianName: "Self Teen",
        guardianEmail: " Self.Teen@example.com ",
        guardianConsent: true,
      },
    });
    assert(teenSelfGuardian.status === 400, `teen cannot list their own email as guardian ${teenSelfGuardian.status} ${teenSelfGuardian.data.error ?? ""}`);
    const teen = await call("/api/auth/register", {
      body: {
        name: "Quinn Teen",
        email: "quinn.teen@example.com",
        password: "reliakin1",
        role: "sitter",
        category: "lawn",
        dateOfBirth: dobYearsAgo(16),
        guardianName: "Pat Guardian",
        guardianEmail: "pat.guardian@example.com",
        guardianConsent: true,
      },
    });
    assert(teen.status === 201 && teen.data.user.accountStatus === "pending_parent_consent" && !teen.data.consentUrl && !teen.data.user.consentUrl, `teen waits for a parent ${teen.status} ${teen.data.error ?? teen.data.user?.accountStatus}`);
    const teenProfile = await call("/api/me", { token: teen.data.token });
    assert(!teenProfile.data.user.consentUrl, "GET /api/me never returns a consent url");
    const consentDb = new DatabaseSync(dbPath);
    const teenTokenRow = consentDb.prepare("SELECT consent_token FROM users WHERE email = ?").get("quinn.teen@example.com") as { consent_token: string } | undefined;
    consentDb.close();
    const teenToken = String(teenTokenRow?.consent_token ?? "");
    assert(teenToken.length > 10, "guardian consent token stays server-side");
    const before = await call("/api/search?scope=out&category=lawn&q=Quinn%20Teen", { token: mayaLogin });
    assert(!before.data.sitters.some((row: { name: string }) => row.name === "Quinn Teen"), "a pending teen is hidden from search");
    const consent = await call(`/api/consent/${teenToken}`);
    assert(consent.status === 200 && consent.data.name === "Quinn Teen" && consent.data.age === 16 && consent.data.status === "pending", `consent page ${consent.status} ${consent.data.age}`);
    const parentApproved = await call(`/api/consent/${teenToken}`, { method: "POST", body: { confirmed: true } });
    assert(parentApproved.status === 200 && parentApproved.data.status === "approved", "parent approves");
    const addedTeen = await call(`/api/clubs/${mayaCircle.data.club.id}/providers`, { token: mayaLogin, body: { providerId: teen.data.user.id } });
    assert(addedTeen.status === 201, `teen joins a circle ${addedTeen.status} ${addedTeen.data.error ?? ""}`);
    const inside = await call("/api/search?scope=in&category=lawn&q=Quinn%20Teen", { token: mayaLogin });
    const quinn = inside.data.sitters.find((row: { name: string; teenPro?: boolean; circleCount?: number }) => row.name === "Quinn Teen");
    assert(quinn?.teenPro === true && (quinn.circleCount ?? 0) >= 1, "an approved teen pro can be found inside a circle");
    const outsideTeen = await call("/api/search?scope=out&category=lawn&q=Quinn%20Teen", { token: mayaLogin });
    assert(!outsideTeen.data.sitters.some((row: { name: string }) => row.name === "Quinn Teen"), "a teen pro stays out of outside-circle search");
    const teenToggle = await call("/api/me", { method: "PATCH", token: teen.data.token, body: { discoverableOutsideCircles: true } });
    assert(teenToggle.status === 200 && teenToggle.data.user.discoverableOutsideCircles === false && teenToggle.data.user.minorPro === true, "a teen cannot turn on outside discovery");
    const teenAge = teenProfile.data.user.age;
    const teenAgePatch = await call("/api/me", { method: "PATCH", token: teen.data.token, body: { age: 21 } });
    assert(teenAgePatch.status === 200 && teenAgePatch.data.user.age === teenAge, `PATCH /api/me cannot overwrite age ${teenAgePatch.data.user?.age}`);
    const vera = await call("/api/auth/register", {
      body: { name: "Vera Lane", email: "vera.lane@example.com", password: "reliakin1", role: "sitter", category: "lawn", ...adult },
    });
    assert(vera.status === 201 && vera.data.user.discoverableOutsideCircles === true, `adult pro starts discoverable ${vera.status} ${vera.data.error ?? ""}`);
    const listedVera = await call(`/api/clubs/${mayaCircle.data.club.id}/providers`, { token: mayaLogin, body: { providerId: vera.data.user.id } });
    assert(listedVera.status === 201, `list the adult pro ${listedVera.status} ${listedVera.data.error ?? ""}`);
    const seenOut = await call("/api/search?scope=out&category=lawn&q=Vera%20Lane", { token: chris });
    const veraCard = seenOut.data.sitters.find((row: { name: string; circleCount?: number }) => row.name === "Vera Lane");
    assert(veraCard && (veraCard.circleCount ?? 0) >= 1, "an 18+ pro shows up outside their circles");
    const hidden = await call("/api/me", { method: "PATCH", token: vera.data.token, body: { discoverableOutsideCircles: false } });
    assert(hidden.status === 200 && hidden.data.user.discoverableOutsideCircles === false, "the pro can opt out");
    const gone = await call("/api/search?scope=out&category=lawn&q=Vera%20Lane", { token: chris });
    assert(!gone.data.sitters.some((row: { name: string }) => row.name === "Vera Lane"), "opting out hides the pro outside their circles");
    const stillIn = await call("/api/search?scope=in&category=lawn&q=Vera%20Lane", { token: mayaLogin });
    assert(stillIn.data.sitters.some((row: { name: string }) => row.name === "Vera Lane"), "opting out keeps the pro inside their circle");

    const reset = await call("/api/auth/forgot", { body: { email: "ana@ocala.example" } });
    assert(reset.status === 200 && reset.data.ok === true && !reset.data.previewUrl && !JSON.stringify(reset.data).includes("/reset?token="), "password reset never returns a preview url");
    const resetDb = new DatabaseSync(dbPath);
    const resetMail = resetDb.prepare("SELECT body FROM mail_log WHERE recipient = ? AND body LIKE ? ORDER BY created_at DESC LIMIT 1").get("ana@ocala.example", "%/reset?token=%") as { body: string } | undefined;
    resetDb.close();
    const resetToken = String(resetMail?.body ?? "").match(/token=([a-f0-9]+)/)?.[1];
    assert(resetToken, "password reset email is delivered server-side");
    const resetDone = await call("/api/auth/reset", { body: { token: resetToken, password: "reliakin" } });
    assert(resetDone.status === 200, `reset ${resetDone.data.error}`);

    const config = await call("/api/auth/config");
    assert(config.data.paymentsMode === "mock", "mock mode");
    assert(config.data.apple === "off", "apple config");
    assert(config.data.demoMode === demoModeEnabled(process.env), "config reports this process's demo mode");
    assert(config.data.demoResetOpen === demoResetOpen(process.env), "client reset is open only when demo mode has no token");
    assert(demoResetStatus({ NODE_ENV: "production" }, undefined) === 403, "reset stays off outside demo mode");
    assert(demoResetStatus({ NODE_ENV: "production", DEMO_MODE: "true", DEMO_RESET_TOKEN: "secret" }, undefined) === 401, "missing reset token");
    assert(demoResetStatus({ NODE_ENV: "production", DEMO_MODE: "true", DEMO_RESET_TOKEN: "secret" }, "nope") === 401, "wrong reset token");
    assert(demoResetStatus({ NODE_ENV: "production", DEMO_MODE: "true", DEMO_RESET_TOKEN: "secret" }, "secret") === null, "matching reset token");
    assert(demoResetStatus({ DEMO_MODE: "true" }, undefined) === null, "open reset when no token is set");
    assert(typeof config.data.demoMode === "boolean", "demo mode is a boolean");
    assert(demoModeEnabled({ NODE_ENV: "development" }) === true, "development shows demo accounts");
    assert(demoModeEnabled({}) === true, "an unset environment shows demo accounts");
    assert(demoModeEnabled({ NODE_ENV: "production" }) === false, "production hides demo accounts");
    assert(demoModeEnabled({ NODE_ENV: "production", DEMO_MODE: "true" }) === true, "production can turn demo accounts on");
    assert(demoModeEnabled({ NODE_ENV: "production", DEMO_MODE: "false" }) === false, "production stays off when demo mode is false");
    assert(demoModeEnabled({ NODE_ENV: "development", DEMO_MODE: "false" }) === false, "demo mode false hides the accounts locally");
    assert(demoModeEnabled({ NODE_ENV: "development", DEMO_MODE: " true " }) === true, "demo mode true ignores surrounding space");
    assert(demoResetOpen({ NODE_ENV: "production" }) === false, "production hides demo reset");
    assert(demoResetOpen({ NODE_ENV: "production", DEMO_MODE: "false" }) === false, "production stays closed when demo mode is false");
    assert(demoResetOpen({ NODE_ENV: "production", DEMO_MODE: "true", DEMO_RESET_TOKEN: "secret" }) === false, "a reset token keeps the in-app reset closed");
    assert(timeGreeting(new Date(2026, 0, 1, 10, 30)) === "Good morning", "late morning stays good morning");
    assert(timeGreeting(new Date(2026, 0, 1, 12, 0)) === "Good afternoon", "noon starts good afternoon");
    assert(timeGreeting(new Date(2026, 0, 1, 16, 59)) === "Good afternoon", "4:59 stays good afternoon");
    assert(timeGreeting(new Date(2026, 0, 1, 17, 0)) === "Good evening", "5pm starts good evening");
    assert(timeGreeting(new Date(2026, 0, 1, 22, 30)) === "Good evening", "10:30pm is good evening");
    assert(canUseRepairQuotes({ role: "sitter", careOnly: true }) === false, "babysitters cannot use repair quotes");
    assert(canUseRepairQuotes({ role: "sitter", careOnly: false }) === true, "trade pros can use repair quotes");
    assert(canUseRepairQuotes({ role: "parent" }) === false, "members cannot use repair quotes");
    const quotePros = [
      { id: "rita", name: "Rita Navarro", categories: ["roofing"] },
      { id: "diego", name: "Diego Ramos", categories: ["lawn"] },
      { id: "helen", name: "Helen Cho", categories: ["plumbing"] },
    ];
    assert(prosMatchingTrade(quotePros, "roofing").map((pro) => pro.id).join(",") === "rita", "quote trade filter keeps only roofing pros");
    assert(prosMatchingTrade(quotePros, "roofing", true).length === 3, "broaden shows every trusted pro");
    assert(prosMatchingTrade(quotePros, "hvac").length === 0, "a trade with no matching pro is empty");
    assertNoFee(config.data, "auth config");

    const trustChris = await login("chris@ocala.example");
    const badSocial = await call("/api/me", { token: trustChris, method: "PATCH", body: { facebookUrl: "javascript:alert(1)" } });
    assert(badSocial.status === 400, `bad facebook ${badSocial.status} ${badSocial.data.error ?? ""}`);
    const evilSocial = await call("/api/me", { token: trustChris, method: "PATCH", body: { instagramUrl: "https://evil.example/instagram" } });
    assert(evilSocial.status === 400, "instagram host blocked");
    const httpSocial = await call("/api/me", { token: trustChris, method: "PATCH", body: { facebookUrl: "http://www.facebook.com/chris.ulrich" } });
    assert(httpSocial.status === 400, "http profile blocked");
    const goodSocial = await call("/api/me", { token: trustChris, method: "PATCH", body: { facebookUrl: "https://facebook.com/chris.ulrich", instagramUrl: "@chris.ocala" } });
    assert(
      goodSocial.status === 200 &&
        goodSocial.data.user.facebookUrl === "https://www.facebook.com/chris.ulrich" &&
        goodSocial.data.user.instagramUrl === "https://www.instagram.com/chris.ocala",
      `normalized social ${goodSocial.data.user?.facebookUrl} ${goodSocial.data.user?.instagramUrl}`,
    );
    const quinnLogin = await call("/api/auth/login", { body: { email: "quinn.teen@example.com", password: "reliakin1" } });
    assert(quinnLogin.status === 200, `teen signs in ${quinnLogin.status}`);
    const teenSocial = await call("/api/me", { token: quinnLogin.data.token, method: "PATCH", body: { facebookUrl: "https://facebook.com/quinn" } });
    assert(teenSocial.status === 403, `teen social blocked ${teenSocial.status} ${teenSocial.data.error ?? ""}`);
    const teenMe = await call("/api/me", { token: quinnLogin.data.token });
    assert(!teenMe.data.user.facebookUrl, "teen social is not saved");

    const daleProfile = await call("/api/sitters/usr_dale", { token: trustChris });
    assert(daleProfile.status === 200 && daleProfile.data.sitter.licensed === true && daleProfile.data.sitter.insured === true && daleProfile.data.sitter.licenseNumber === "HI481", `dale badge ${daleProfile.status} ${daleProfile.data.sitter?.licenseNumber}`);
    assert(daleProfile.data.sitter.pricingMode === "per_job", "dale prices by the job");
    assert(String(daleProfile.data.sitter.priceLabel).includes("$375") && String(daleProfile.data.sitter.priceLabel).includes("$550") && String(daleProfile.data.sitter.priceLabel).includes("/job"), `dale price ${daleProfile.data.sitter.priceLabel}`);
    assert(!String(daleProfile.data.sitter.priceLabel).includes("$0") && !String(daleProfile.data.sitter.priceLabel).includes("NaN"), "dale price is a real amount");
    const ritaProfile = await call("/api/sitters/usr_rita", { token: trustChris });
    assert(ritaProfile.status === 200 && ritaProfile.data.sitter.pricingMode === "estimate" && ritaProfile.data.sitter.priceLabel === "Estimate needed", `rita estimate ${ritaProfile.data.sitter?.priceLabel}`);
    assert(ritaProfile.data.sitter.hourlyRateCents == null, "an estimate pro does not keep a fake hourly rate");
    const sarahPrice = await call("/api/sitters/usr_sarah", { token: trustChris });
    assert(sarahPrice.data.sitter.pricingMode === "hourly" && sarahPrice.data.sitter.priceLabel === "$18/hr", `sarah hourly ${sarahPrice.data.sitter?.priceLabel}`);
    const owenPrice = await call("/api/sitters/usr_owen", { token: trustChris });
    assert(String(owenPrice.data.sitter.priceLabel).includes("$65") && String(owenPrice.data.sitter.priceLabel).includes("$95") && String(owenPrice.data.sitter.priceLabel).includes("/hr"), `owen range ${owenPrice.data.sitter?.priceLabel}`);
    const ninaPrice = await call("/api/sitters/usr_nina", { token: trustChris });
    assert(ninaPrice.data.sitter.pricingMode === "per_job" && ninaPrice.data.sitter.priceLabel === "$425/job", `nina job ${ninaPrice.data.sitter?.priceLabel}`);
    const evanPrice = await call("/api/sitters/usr_evan", { token: trustChris });
    assert(evanPrice.data.sitter.pricingMode === "hourly" && evanPrice.data.sitter.priceLabel === "$40/hr", `evan hourly ${evanPrice.data.sitter?.priceLabel}`);
    const roofs = await call("/api/search?scope=in&category=roofing", { token: trustChris });
    assert(roofs.data.sitters.some((row: { id: string; priceLabel?: string }) => row.id === "usr_rita" && row.priceLabel === "Estimate needed"), "estimate pros stay in search");
    const roofsCapped = await call("/api/search?scope=in&category=roofing&maxRateCents=5000", { token: trustChris });
    assert(!roofsCapped.data.sitters.some((row: { id: string }) => row.id === "usr_rita"), "a max price hides estimate pros");
    const daleOpen = await call("/api/search?scope=in&category=home-inspection", { token: trustChris });
    assert(daleOpen.data.sitters.some((row: { id: string }) => row.id === "usr_dale"), "dale stays listed without a max price");
    const daleCapped = await call("/api/search?scope=in&category=home-inspection&maxRateCents=40000", { token: trustChris });
    assert(!daleCapped.data.sitters.some((row: { id: string }) => row.id === "usr_dale"), "a max price uses the high end of a job range");
    const jobVisit = await call("/api/book", {
      token: trustChris,
      body: {
        providerId: "usr_dale",
        category: "home-inspection",
        clubId: "club_east",
        date: "2026-12-22",
        startTime: "09:00",
        endTime: "13:00",
        hourlyRateCents: 100,
        details: { inspectionType: "Full home inspection" },
        cardNumber: "4242424242424242",
        exp: "12/34",
        cvc: "123",
      },
    });
    assert(jobVisit.status === 201 && jobVisit.data.booking.pricingMode === "per_job" && jobVisit.data.booking.totalCents === 37500, `job price hold ${jobVisit.status} ${jobVisit.data.booking?.totalCents} ${jobVisit.data.error ?? ""}`);
    const estimateVisit = await call("/api/book", {
      token: trustChris,
      body: {
        providerId: "usr_rita",
        category: "roofing",
        clubId: "club_east",
        date: "2026-12-23",
        startTime: "09:00",
        endTime: "11:00",
        hourlyRateCents: 1800,
        details: { serviceType: "Leak repair" },
      },
    });
    assert(estimateVisit.status === 201 && estimateVisit.data.held === false && estimateVisit.data.booking.pricingMode === "estimate" && estimateVisit.data.booking.totalCents === 0, `estimate booking ${estimateVisit.status} ${estimateVisit.data.error ?? ""} ${estimateVisit.data.booking?.totalCents}`);
    const daleToken = await login("dale@pros.example");
    const toHourly = await call("/api/me", { token: daleToken, method: "PATCH", body: { pricingMode: "hourly", hourlyRateCents: 2400, priceMinCents: null, priceMaxCents: null } });
    assert(toHourly.status === 200 && toHourly.data.user.pricingMode === "hourly" && toHourly.data.user.priceLabel === "$24/hr", `hourly save ${toHourly.status} ${toHourly.data.user?.priceLabel} ${toHourly.data.error ?? ""}`);
    const hourlyAgain = await call("/api/me", { token: daleToken });
    assert(hourlyAgain.data.user.pricingMode === "hourly" && hourlyAgain.data.user.priceLabel === "$24/hr", "hourly price survives a reload");
    const toJob = await call("/api/me", { token: daleToken, method: "PATCH", body: { pricingMode: "per_job", hourlyRateCents: 42500, priceMinCents: 37500, priceMaxCents: 55000 } });
    assert(toJob.status === 200 && String(toJob.data.user.priceLabel).includes("$375") && String(toJob.data.user.priceLabel).includes("/job"), `job save ${toJob.data.user?.priceLabel}`);
    const toEstimate = await call("/api/me", { token: daleToken, method: "PATCH", body: { pricingMode: "estimate", estimateNote: "Free on-site or photo estimate" } });
    assert(toEstimate.status === 200 && toEstimate.data.user.pricingMode === "estimate" && toEstimate.data.user.priceLabel === "Estimate needed" && toEstimate.data.user.estimateNote === "Free on-site or photo estimate", `estimate save ${toEstimate.data.user?.priceLabel}`);
    const estimateAgain = await call("/api/me", { token: daleToken });
    assert(estimateAgain.data.user.pricingMode === "estimate" && estimateAgain.data.user.priceLabel === "Estimate needed", "estimate mode survives a reload");
    const badRange = await call("/api/me", { token: daleToken, method: "PATCH", body: { pricingMode: "hourly", hourlyRateCents: 5000, priceMinCents: 9000, priceMaxCents: 1000 } });
    assert(badRange.status === 400, "a backwards range is rejected");
    const restored = await call("/api/me", { token: daleToken, method: "PATCH", body: { pricingMode: "per_job", hourlyRateCents: 42500, priceMinCents: 37500, priceMaxCents: 55000, estimateNote: "" } });
    assert(restored.status === 200 && restored.data.user.pricingMode === "per_job", "dale pricing restored");
    assert((daleProfile.data.gallery ?? []).some((photo: { kind: string }) => photo.kind === "before"), "dale gallery");
    assert(String(daleProfile.data.sitter.facebookUrl).startsWith("https://www.facebook.com/"), "dale facebook");
    const daleSearch = await call("/api/search?scope=in&category=home-inspection&q=Dale", { token: trustChris });
    const daleTrustCard = daleSearch.data.sitters.find((row: { name: string; licensed?: boolean; insured?: boolean; licenseNumber?: string }) => row.name === "Dale Brennan");
    assert(daleTrustCard?.licensed === true && daleTrustCard?.insured === true && !daleTrustCard.licenseNumber, "search card shows the badge without the license number");

    const tiny = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const galleryPro = await call("/api/auth/register", {
      body: { name: "Gallery Pro", email: "gallery.pro@example.com", password: "reliakin1", role: "sitter", category: "handyman", ...adult },
    });
    assert(galleryPro.status === 201, `gallery pro ${galleryPro.status} ${galleryPro.data.error ?? ""}`);
    const galleryToken = galleryPro.data.token as string;
    for (let index = 0; index < 6; index += 1) {
      const added = await call("/api/me/gallery", { token: galleryToken, body: { photoUrl: tiny, caption: `Shot ${index}`, kind: index % 2 ? "after" : "before" } });
      assert(added.status === 201, `gallery ${index} ${added.status} ${added.data.error ?? ""}`);
    }
    const seventh = await call("/api/me/gallery", { token: galleryToken, body: { photoUrl: tiny, caption: "too many", kind: "work" } });
    assert(seventh.status === 400, "gallery stops at 6");
    const galleryListed = await call("/api/me/gallery", { token: galleryToken });
    const removed = await call(`/api/me/gallery/${galleryListed.data.photos[0].id}`, { token: galleryToken, method: "DELETE" });
    assert(removed.status === 200 && removed.data.photos.length === 5, "gallery delete");

    const photoQuote = await call("/api/quote-requests", {
      token: trustChris,
      body: { description: "The side gate sags and the latch does not catch.", category: "handyman", providerIds: ["usr_dale", "usr_diego"], photos: [tiny] },
    });
    assert(photoQuote.status === 201 && photoQuote.data.recipients.length === 2, `quote ${photoQuote.status} ${photoQuote.data.error ?? ""}`);
    const tooMany = await call("/api/quote-requests", {
      token: trustChris,
      body: { description: "Need four people on this.", category: "handyman", providerIds: ["usr_dale", "usr_diego", "usr_owen", "usr_helen"] },
    });
    assert(tooMany.status === 400, "quotes stay at 1 to 3");
    const stranger = await call("/api/auth/register", {
      body: { name: "Outside Pro", email: "outside.pro@example.com", password: "reliakin1", role: "sitter", category: "handyman", ...adult },
    });
    const blasted = await call("/api/quote-requests", {
      token: trustChris,
      body: { description: "Random blast should not send.", category: "handyman", providerIds: [stranger.data.user.id] },
    });
    assert(blasted.status === 400, `quotes stay inside trusted circles ${blasted.status} ${blasted.data.error ?? ""}`);
    const daleLogin = await login("dale@pros.example");
    const daleInbox = await call("/api/inbox", { token: daleLogin });
    assert(daleInbox.data.threads.some((row: { lastBody: string | null }) => String(row.lastBody).includes("side gate")), "quote lands in the pro inbox");
    const daleQuotes = await call("/api/quote-requests", { token: daleLogin });
    assert(daleQuotes.data.received.some((row: { description: string }) => row.description.includes("side gate")), "quote shows for the pro");
    const daleThread = photoQuote.data.recipients.find((row: { providerId: string; threadId: string }) => row.providerId === "usr_dale").threadId;
    const reply = await call("/api/threads", { token: daleLogin, body: { threadId: daleThread, body: "I can look Thursday. About $180." } });
    assert(reply.status === 201, `quote reply ${reply.status} ${reply.data.error ?? ""}`);
    const teenQuote = await call("/api/quote-requests", {
      token: mayaLogin,
      body: { description: "Please mow the side yard this week.", category: "lawn", providerIds: [teen.data.user.id], clubId: mayaCircle.data.club.id },
    });
    assert(teenQuote.status === 400, `teen quote blocked ${teenQuote.status} ${teenQuote.data.error ?? ""}`);

    const ask = await call("/api/clubs/club_east/posts", { token: trustChris, body: { body: "Anyone have a great pool guy?", kind: "ask", category: "pool" } });
    assert(ask.status === 201, `ask ${ask.status} ${ask.data.error ?? ""}`);
    const known = await call(`/api/clubs/club_east/posts/${ask.data.id}/recommendations`, { token: trustChris, body: { providerId: "usr_diego" } });
    assert(known.status === 201, `recommend existing ${known.status} ${known.data.error ?? ""}`);
    const named = await call(`/api/clubs/club_east/posts/${ask.data.id}/recommendations`, { token: trustChris, body: { name: "Rosa Pool", phone: "352-555-0198" } });
    assert(named.status === 201 && named.data.name === "Rosa Pool", `recommend new ${named.status} ${named.data.error ?? ""}`);
    const eastHome = await call("/api/clubs/club_east", { token: trustChris });
    const asked = eastHome.data.posts.find((row: { id: string }) => row.id === ask.data.id);
    const names = (asked?.recommendations ?? []).map((row: { name: string }) => row.name);
    assert(names.includes("Diego Ramos") && names.includes("Rosa Pool"), `recommendations ${names.join(", ")}`);
    assert(topProEligible({ circleCount: 2, overallRating: 4.8, overallCount: 1 }), "4.8 across two circles earns the badge");
    assert(!topProEligible({ circleCount: 1, overallRating: 5, overallCount: 4 }), "one circle stays short of the badge");
    assert(!topProEligible({ circleCount: 3, overallRating: 4.7, overallCount: 4 }), "4.7 stays short of the badge");
    assert(!topProEligible({ circleCount: 3, overallRating: null, overallCount: 0 }), "no reviews stay short of the badge");
    const sarahLogin = await login("sarah@sitters.example");
    const sarahMe = await call("/api/me", { token: sarahLogin });
    assert(sarahMe.data.user.topProEligible === true && sarahMe.data.user.showTopProBadge === true && sarahMe.data.user.topPro === true, "sarah can show the badge");
    const hiddenBadge = await call("/api/me", { method: "PATCH", token: sarahLogin, body: { showTopProBadge: false } });
    assert(hiddenBadge.status === 200 && hiddenBadge.data.user.topPro === false && hiddenBadge.data.user.topProEligible === true, "the toggle hides the badge");
    const hiddenCard = await call("/api/sitters/usr_sarah", { token: chris });
    assert(hiddenCard.data.sitter.topPro === false, "the profile hides the badge");
    const hiddenHome = await call("/api/home", { token: chris });
    assert(
      hiddenHome.data.clubs.find((club: { id: string }) => club.id === "club_east").pros.find((pro: { id: string; topPro?: boolean }) => pro.id === "usr_sarah").topPro === false,
      "the preview hides the badge",
    );
    const hiddenEast = await call("/api/clubs/club_east", { token: chris });
    assert(hiddenEast.data.providers.find((pro: { id: string; topPro?: boolean }) => pro.id === "usr_sarah").topPro === false, "the circle list hides the badge");
    const hiddenSearch = await call("/api/search?category=babysitting&scope=in&q=Bennett", { token: chris });
    const sarahHit = (hiddenSearch.data.sitters ?? []).find((pro: { id: string; topPro?: boolean }) => pro.id === "usr_sarah");
    assert(sarahHit && sarahHit.topPro === false, `search hides the badge ${hiddenSearch.status}`);
    const badgeOn = await call("/api/me", { method: "PATCH", token: sarahLogin, body: { showTopProBadge: true } });
    assert(badgeOn.data.user.topPro === true, "the toggle shows the badge again");
    const helenLogin = await login("helen@pros.example");
    const helenMe = await call("/api/me", { token: helenLogin });
    assert(helenMe.data.user.topProEligible === false && helenMe.data.user.topPro === false, "one circle does not earn the badge");
    const daleBadge = await call("/api/sitters/usr_dale", { token: chris });
    assert(daleBadge.data.sitter.topPro === true, "dale keeps the top pro badge");

    const sarahRita = await call("/api/sitters/usr_rita", { token: sarahLogin });
    assert(sarahRita.status === 403, `sarah cannot open rita ${sarahRita.status}`);
    const sarahHelen = await call("/api/sitters/usr_helen", { token: sarahLogin });
    assert(sarahHelen.status === 403, `sarah cannot open helen ${sarahHelen.status}`);
    const sarahSearch = await call("/api/search?category=babysitting&scope=in", { token: sarahLogin });
    assert(sarahSearch.status === 403, "a pro cannot search other pros");
    const sarahCreate = await call("/api/clubs", { token: sarahLogin, body: { name: "Sarah's circle", category: "friends" } });
    assert(
      sarahCreate.status === 403 && sarahCreate.data.error === "Only members can create circles. Pros join circles by invitation.",
      `sarah cannot create a circle ${sarahCreate.status} ${sarahCreate.data.error ?? ""}`,
    );
    const sarahNow = await call("/api/home", { token: sarahLogin });
    const sarahEast = (sarahNow.data.clubs ?? []).find((club: { id: string; customersServedCount?: number }) => club.id === "club_east");
    assert(typeof sarahEast?.customersServedCount === "number" && sarahEast.customersServedCount >= 2, `east customers ${sarahEast?.customersServedCount}`);
    assert(
      (sarahNow.data.clubs ?? []).every((club: { customersServedCount?: number }) => typeof club.customersServedCount === "number"),
      "every pro circle includes a customer count",
    );
    const sarahEastPage = await call("/api/clubs/club_east", { token: sarahLogin });
    assert(sarahEastPage.data.members.length === 0, "pro circle page has no member directory");
    assert(sarahEastPage.data.invitedBy?.name === "Chris Ulrich", `sarah sees who invited her ${sarahEastPage.data.invitedBy?.name}`);
    assert(
      (sarahEastPage.data.myVouches ?? []).some((vouch: { name: string; body: string }) => vouch.name === "Chris Ulrich" && vouch.body.includes("ask for her")),
      `sarah sees who vouched for her ${JSON.stringify(sarahEastPage.data.myVouches)}`,
    );
    assert(
      (sarahEastPage.data.completed ?? []).every((job: { providerName: string }) => job.providerName === "Sarah Bennett"),
      "a pro does not see other pros' finished jobs",
    );
    const chrisMembers = await call("/api/clubs/club_east", { token: chris });
    assert(
      chrisMembers.data.members.length >= 2 && chrisMembers.data.members.some((member: { id: string }) => member.id === "usr_chris"),
      "members still see the circle directory",
    );
    const showcase = (chrisMembers.data.completed ?? []) as {
      id: string;
      summary?: string;
      photos?: { photoUrl: string }[];
      memberFirstName?: string;
      providerName?: string;
      companyName?: string | null;
    }[];
    const daleShow = showcase.find((job) => job.id === "book_done_dale");
    assert(Boolean(daleShow?.summary?.includes("attic")) && (daleShow?.photos?.length ?? 0) >= 1, "east showcase includes dale's finished work");
    assert(daleShow?.memberFirstName === "Chris" && daleShow?.companyName === "Brennan Inspections", "showcase uses a first name and the company");
    const shown = JSON.stringify(showcase);
    assert(!shown.includes("totalCents") && !shown.includes("1204") && !shown.includes("8th Avenue") && !shown.includes("Silver Springs"), "showcase hides price and street");
    const horseShow = await call("/api/clubs/club_horse", { token: chris });
    assert(
      (horseShow.data.completed ?? []).some((job: { id: string }) => job.id === "book_done_rita"),
      "horse country shows the shared roof job",
    );
    const daleJob = await call("/api/bookings/book_done_dale", { token: chris });
    assert(daleJob.data.booking.completionSummary.includes("attic") && daleJob.data.booking.sharedToCircle === true, "the job sheet keeps the summary");
    const carePhoto = await call(`/api/bookings/${jobId}/completion`, {
      token: sarahLogin,
      body: { completionPhoto: "/gallery/dale-after.svg" },
    });
    assert(carePhoto.status === 400, `care jobs reject a photo ${carePhoto.status} ${carePhoto.data.error ?? ""}`);
    const careNote = await call(`/api/bookings/${jobId}/completion`, {
      token: sarahLogin,
      body: { completionSummary: "Read stories and left the kitchen tidy.", sharedToCircle: true },
    });
    assert(careNote.status === 200 && String(careNote.data.booking.completionSummary).includes("stories"), "a care job can keep a summary");
    assert(!careNote.data.booking.completionPhoto && careNote.data.booking.sharedToCircle === false, "a pro cannot attach a photo or share a care job");
    const sarahProfile = await call("/api/me", { token: sarahLogin });
    assert(sarahProfile.data.user.careOnly === true && !sarahProfile.data.user.companyName && sarahProfile.data.user.pricingMode !== "estimate", "a babysitter profile stays care-only");
    const sarahGallery = await call("/api/me/gallery", { token: sarahLogin, body: { photoUrl: "/gallery/dale-after.svg", caption: "nope" } });
    assert(sarahGallery.status === 403, "a care pro cannot upload work photos");

    const scaleSummary = await call("/api/admin/summary", { token: admin });
    assert(scaleSummary.status === 200, "admin summary");
    const seededParents = (scaleSummary.data.users as { role: string }[]).filter((user) => user.role === "parent").length;
    const seededPros = (scaleSummary.data.users as { role: string }[]).filter((user) => user.role === "sitter").length;
    assert(seededParents >= 120, `seeded members ${seededParents}`);
    assert(seededPros >= 50, `seeded pros ${seededPros}`);
    const diegoGap = await call("/api/sitters/usr_diego", { token: chris });
    assert(diegoGap.data.priceGap === true, "diego shows a price-gap flag");
    assert(!JSON.stringify(diegoGap.data).toLowerCase().includes("what others paid"), "price gap hides other amounts");
    const helenAttrs = await call("/api/sitters/usr_helen", { token: chris });
    assert(helenAttrs.data.sitter.careOnly !== true, "helen is a trade pro");
    assert(helenAttrs.data.sitter.cpr === false && helenAttrs.data.sitter.firstAid === false && helenAttrs.data.sitter.transportation === false, "trade pros hide babysitter attributes");
    const sarahAttrs = await call("/api/sitters/usr_sarah", { token: chris });
    assert(sarahAttrs.data.sitter.careOnly === true && sarahAttrs.data.sitter.cpr === true, "babysitter attributes stay on babysitters");
    const sentiment = await call("/api/vouches", {
      token: chris,
      body: { clubId: "club_east", providerId: "usr_diego", body: "Still the lawn person I trust.", priceSentiment: "fair" },
    });
    assert(sentiment.status === 201, `vouch sentiment ${sentiment.status} ${sentiment.data.error ?? ""}`);
    const diegoTrust = await call("/api/sitters/usr_diego", { token: chris });
    assert(
      (diegoTrust.data.trust.vouches ?? []).some((vouch: { priceSentiment?: string }) => vouch.priceSentiment === "fair"),
      "vouch stores Fair sentiment",
    );
    const badSentiment = await call("/api/vouches", {
      token: chris,
      body: { clubId: "club_east", providerId: "usr_diego", body: "Nope", priceSentiment: "cheap" },
    });
    assert(badSentiment.status === 400, "unknown sentiment is rejected");
    const tagged = await call("/api/vouches", {
      token: chris,
      body: {
        clubId: "club_east",
        providerId: "usr_diego",
        body: "Always on time and the yard looked clean.",
        priceSentiment: "fair",
        tags: ["always_on_time", "clean_work", "not_a_real_tag", "always_on_time"],
      },
    });
    assert(tagged.status === 201, `vouch tags ${tagged.status} ${tagged.data.error ?? ""}`);
    const diegoTagged = await call("/api/sitters/usr_diego", { token: chris });
    const diegoVouch = (diegoTagged.data.trust.vouches ?? []).find((vouch: { body?: string; tags?: string[] }) =>
      String(vouch.body || "").includes("yard looked clean"),
    );
    assert(diegoVouch, "tagged vouch is on diego's profile");
    assert(
      JSON.stringify(diegoVouch.tags) === JSON.stringify(["always_on_time", "clean_work"]),
      `invalid vouch tags are stripped: ${JSON.stringify(diegoVouch.tags)}`,
    );
    const diegoRollup = (diegoTagged.data.vouchTags ?? diegoTagged.data.sitter?.vouchTags ?? diegoTagged.data.trust?.vouchTags ?? []) as {
      tag: string;
      label: string;
      count: number;
    }[];
    assert(
      diegoRollup.some((item) => item.tag === "always_on_time" && item.label === "Always on time" && item.count >= 1),
      `diego profile rolls up Always on time: ${JSON.stringify(diegoRollup)}`,
    );
    assert(
      diegoRollup.some((item) => item.tag === "clean_work" && item.count >= 1),
      "diego profile rolls up Clean work",
    );
    const eastTagged = await call("/api/clubs/club_east", { token: chris });
    const diegoTaggedInEast = (eastTagged.data.providers as { id: string; vouches?: { tags?: string[]; body?: string }[]; vouchTags?: { tag: string; count: number }[] }[]).find(
      (pro) => pro.id === "usr_diego",
    );
    assert(
      (diegoTaggedInEast?.vouches ?? []).some((vouch) => (vouch.tags ?? []).includes("always_on_time") && (vouch.tags ?? []).includes("clean_work")),
      "circle listing returns vouch tags",
    );
    assert(
      (diegoTaggedInEast?.vouchTags ?? []).some((item) => item.tag === "always_on_time" && item.count >= 1),
      `circle listing rolls up Always on time: ${JSON.stringify(diegoTaggedInEast?.vouchTags)}`,
    );
    const helenTagged = await call("/api/sitters/usr_helen", { token: chris });
    const helenRollup = (helenTagged.data.vouchTags ?? helenTagged.data.sitter?.vouchTags ?? []) as { tag: string; label: string }[];
    assert(
      helenRollup.some((item) => item.tag === "always_on_time" && item.label === "Always on time"),
      `seeded helen profile shows Always on time: ${JSON.stringify(helenRollup)}`,
    );
    const post = await call("/api/clubs/club_east/posts/post_unread_east", { token: chris });
    assert(post.status === 200 && String(post.data.post.body).includes("painter"), "post detail opens");
    const postReply = await call("/api/clubs/club_east/posts/post_unread_east/comments", { token: chris, body: { body: "I can share a painter." } });
    assert(postReply.status === 201, `post reply ${postReply.status} ${postReply.data.error ?? ""}`);
    const history = await call("/api/home-history", { token: chris });
    assert(history.status === 200 && history.data.items.some((item: { kind: string; permitNumber?: string }) => item.kind === "permit" && item.permitNumber), "home history keeps permits private to the owner");
    const historyFeed = await call("/api/home", { token: chris });
    assert(!JSON.stringify(historyFeed.data.feed).includes("OC-2024-1182"), "permits stay out of the circle feed");
    await assertPermitLookup({ chris, sarahLogin, maya });
    const notes = await call("/api/notifications", { token: chris });
    assert(notes.status === 200 && Array.isArray(notes.data.items), "notification center loads");
    const recent = await call("/api/search?scope=in&category=all&sort=recent", { token: chris });
    assert(recent.status === 200 && recent.data.sitters.length > 0, "recently active sort returns pros");
    const lawnPros = await call("/api/search?scope=in&category=lawn", { token: chris });
    const lawnIds = (lawnPros.data.sitters as { id: string }[]).map((sitter) => sitter.id).slice(0, 2);
    assert(lawnIds.length === 2, "two lawn pros for a multi-pro quote");
    const multiQuote = await call("/api/quote-requests", {
      token: chris,
      body: { description: "Need two quotes on the side yard.", category: "lawn", providerIds: lawnIds },
    });
    assert(multiQuote.status === 201, `multi-pro quote ${multiQuote.status} ${multiQuote.data.error ?? ""}`);
    const scaledSearch = await call("/api/search?scope=in&category=all", { token: chris });
    const scaledOut = await call("/api/search?scope=out&category=all", { token: chris });
    assert(scaledSearch.data.sitters.length + scaledOut.data.sitters.length >= 45, "seed has about 50 pros");
    const ritaSearchCard = scaledSearch.data.sitters.find((row: { id: string; categories?: string[] }) => row.id === "usr_rita");
    assert(ritaSearchCard?.categories?.includes("roofing"), "search cards list the pro's trades for quote filtering");
    const horseClub = await call("/api/clubs/club_horse", { token: chris });
    assert(horseClub.status === 200, "chris can open horse country");
    const horseNames = (horseClub.data.members as { id: string; name: string }[]).map((member) => member.name);
    assert(new Set(horseNames).size === horseNames.length, `horse country member names stay unique: ${horseNames.filter((name, index) => horseNames.indexOf(name) !== index).join(", ")}`);
    assert(horseNames.filter((name) => name === "Vera Reed").length <= 1, "horse country does not list Vera Reed twice");
    const horseIds = (horseClub.data.members as { id: string }[]).map((member) => member.id);
    assert(new Set(horseIds).size === horseIds.length, "horse country has no duplicate member rows");
    const eastAfterScale = await call("/api/clubs/club_east", { token: chris });
    const eastNames = (eastAfterScale.data.members as { name: string }[]).map((member) => member.name);
    assert(new Set(eastNames).size === eastNames.length, "ocala east member names stay unique");
    const eastRoofers = (eastAfterScale.data.providers as { id: string; name: string; services?: { slug?: string }[] }[])
      .filter((pro) => (pro.services ?? []).some((service) => service.slug === "roofing"));
    assert(eastRoofers.some((pro) => pro.id === "usr_rita"), "east circle lists rita as a roofer");
    assert(eastRoofers.every((pro) => (pro.services ?? []).some((service) => service.slug === "roofing")), "roofing quote options can be filtered by trade slug");
    const sarahHistory = await call("/api/home-history", { token: sarahLogin });
    assert(sarahHistory.status === 403, "a pro cannot open home history");
    const sarahSeesDiego = await call("/api/sitters/usr_diego", { token: sarahLogin });
    assert(sarahSeesDiego.status === 403, "a pro cannot open another pro's profile");
    const laurenOutside = await login("lauren@sitters.example");
    const laurenHorse = await call("/api/clubs/club_horse", { token: laurenOutside });
    assert(laurenHorse.status === 403, "a pro outside the circle cannot open it");
    const outsiderMember = await call("/api/auth/register", {
      body: { name: "Outsider Member", email: "outsider.member@example.com", password: "reliakin1", role: "parent", ...adult },
    });
    assert(outsiderMember.status === 201, `outsider ${outsiderMember.status} ${outsiderMember.data.error ?? ""}`);
    const outsiderHorse = await call("/api/clubs/club_horse", { token: outsiderMember.data.token });
    assert(outsiderHorse.status === 403, "a non-member cannot open a private circle");
    const helenTrade = await call("/api/me", { token: helenLogin });
    assert(helenTrade.data.user.careOnly !== true && helenTrade.data.user.companyName === "Hayes Plumbing", "a plumber keeps the company");
    await assertDbprLookup();
    await assertCredentials({ chris, admin, helenLogin, sarahLogin });
    await assertCircleClusterUi(base);
    await assertOnMyWayUi(base);
    await assertProDemo();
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
