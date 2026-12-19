import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import puppeteer, { type Browser, type Page } from "puppeteer-core";
import { overlapBadgeCopy } from "../shared/overlap-badge.ts";

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}

function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/local/bin/google-chrome",
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
  ].filter((value): value is string => Boolean(value));
  return candidates.find((file) => existsSync(file)) ?? null;
}

async function waitFor(url: string) {
  const started = Date.now();
  while (Date.now() - started < 20000) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* still booting */
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`UI did not start at ${url}`);
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const overflow = await page.evaluate(`({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
    body: document.body.scrollWidth,
  })`) as { scroll: number; client: number; body: number };
  assert(overflow.scroll <= overflow.client + 1, `${label}: page has horizontal overflow (${overflow.scroll} > ${overflow.client})`);
  assert(overflow.body <= overflow.client + 1, `${label}: body has horizontal overflow (${overflow.body} > ${overflow.client})`);
}

async function assertPermitLookupUi(page: Page, uiBase: string) {
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(`${uiBase}/profile`, { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-testid='permit-lookup']");
  const privacy = await page.$eval("[data-testid='permit-privacy']", (node) => node.textContent || "");
  assert(privacy.includes("Private to you"), "profile permit card includes the privacy line");
  await assertNoHorizontalOverflow(page, "desktop profile permits");
  await page.click("[data-testid='permit-lookup-submit']");
  await page.waitForSelector("[data-testid='permit-card']");
  const cards = await page.$$("[data-testid='permit-card']");
  assert(cards.length >= 5, "desktop lookup returns the home permits");
  const source = await page.$eval("[data-testid='permit-source']", (node) => node.textContent || "");
  assert(source.includes("Sample records") || source.includes("County records"), "lookup shows a clean source badge");
  const saveButtons = await page.$$("[data-testid='permit-save']");
  const unsaved = [];
  for (const button of saveButtons) {
    const label = await button.evaluate((node) => node.textContent || "");
    if (label.includes("Save to Home History")) unsaved.push(button);
  }
  if (unsaved[0]) {
    await unsaved[0].click();
    await page.waitForFunction(
      `[...document.querySelectorAll("[data-testid='permit-save']")].some((node) => (node.textContent || "").includes("Saved"))`,
    );
  }
  const roofVouch = await page.$$("[data-testid='permit-vouch']");
  assert(roofVouch.length > 0, "permit cards offer a contractor vouch action");
  await roofVouch[0].click();
  await page.waitForSelector("[data-testid='permit-vouch-panel'], [data-testid='invite-pro']");
  const vouchOpen = await page.$("[data-testid='permit-vouch-panel']");
  const inviteOpen = await page.$("[data-testid='invite-pro']");
  assert(vouchOpen || inviteOpen, "vouch action opens a vouch or invite flow");
  if (inviteOpen) {
    const close = await page.$("[data-testid='invite-pro'] button");
    if (close) await close.click();
  }

  await page.goto(`${uiBase}/history`, { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-testid='home-history'] [data-testid='permit-lookup']");
  await page.waitForSelector("[data-testid='history-permit']");
  await assertNoHorizontalOverflow(page, "desktop history permits");

  await page.setViewport({ width: 390, height: 844 });
  await page.goto(`${uiBase}/profile`, { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-testid='permit-lookup']");
  await assertNoHorizontalOverflow(page, "mobile profile permits");
  await page.click("[data-testid='permit-lookup-submit']");
  await page.waitForSelector("[data-testid='permit-card']");
  await assertNoHorizontalOverflow(page, "mobile profile permit results");
  await page.goto(`${uiBase}/history`, { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-testid='permit-lookup']");
  await assertNoHorizontalOverflow(page, "mobile history permits");
}

async function assertOverlapBadges(page: Page, root: string, viewport: string) {
  const badges = await page.$$eval(`${root} [data-testid='overlap-node']`, (nodes) =>
    nodes.map((node) => {
      const label = node.querySelector(".overlap-count-label");
      const num = node.querySelector(".overlap-count-num");
      const box = node.getBoundingClientRect();
      const labelBox = label?.getBoundingClientRect();
      const numBox = num?.getBoundingClientRect();
      const inset = 3;
      return {
        aria: node.getAttribute("aria-label") || "",
        kind: node.getAttribute("data-kind") || "",
        count: node.getAttribute("data-count") || "",
        label: label?.textContent || "",
        number: num?.textContent || "",
        width: box.width,
        height: box.height,
        labelFits: Boolean(
          label &&
            labelBox &&
            label.scrollWidth <= label.clientWidth + 1 &&
            labelBox.left >= box.left + inset &&
            labelBox.right <= box.right - inset &&
            labelBox.top >= box.top + inset &&
            labelBox.bottom <= box.bottom - inset,
        ),
        numberFits: Boolean(
          num &&
            numBox &&
            num.scrollWidth <= num.clientWidth + 1 &&
            numBox.left >= box.left + inset &&
            numBox.right <= box.right - inset &&
            numBox.top >= box.top + inset &&
            numBox.bottom <= box.bottom - inset,
        ),
      };
    }),
  );
  assert(badges.length > 0, `${viewport}: overlap badges are visible`);
  for (const badge of badges) {
    assert(/^\d+ shared (pro|pros|member|members)$/.test(badge.aria), `${viewport}: overlap aria-label names what is shared (${badge.aria})`);
    assert(badge.aria === `${badge.count} ${badge.label}`, `${viewport}: overlap aria-label matches the badge copy`);
    assert(badge.number === badge.count, `${viewport}: overlap badge shows the count on its own line`);
    assert(
      badge.kind === "pros"
        ? badge.label === (badge.count === "1" ? "shared pro" : "shared pros")
        : badge.label === (badge.count === "1" ? "shared member" : "shared members"),
      `${viewport}: overlap badge uses a singular or plural shared label`,
    );
    assert(badge.width >= 70 && badge.height >= 70, `${viewport}: overlap badge stays large enough to read`);
    assert(badge.labelFits && badge.numberFits, `${viewport}: overlap badge text fits inside the white circle (${badge.aria})`);
  }
}

export async function assertCircleClusterUi(apiBase: string) {
  assert(overlapBadgeCopy({ pros: [{ id: "a" }] }).aria === "1 shared pro", "one shared pro uses the singular badge");
  assert(overlapBadgeCopy({ pros: [{ id: "a" }, { id: "b" }] }).aria === "2 shared pros", "shared pros stay plural");
  assert(overlapBadgeCopy({ pros: [], members: [{ id: "a" }] }).aria === "1 shared member", "a members-only overlap falls back to one shared member");
  assert(overlapBadgeCopy({ pros: [], members: [{ id: "a" }, { id: "b" }] }).aria === "2 shared members", "a members-only overlap falls back to shared members");
  assert(
    overlapBadgeCopy({ pros: [{ id: "a" }], members: [{ id: "b" }, { id: "c" }] }).aria === "1 shared pro",
    "shared pros stay on the badge even when members are also shared",
  );
  const chrome = chromePath();
  assert(chrome, "Chrome is required for the CircleCluster click test");
  const uiPort = 5199;
  const uiBase = `http://127.0.0.1:${uiPort}`;
  const vite: ChildProcess = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", String(uiPort), "--strictPort"], {
    cwd: process.cwd(),
    env: { ...process.env, VITE_API_PROXY: apiBase },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let browser: Browser | null = null;
  try {
    await waitFor(uiBase);
    browser = await puppeteer.launch({
      executablePath: chrome,
      headless: true,
      args: ["--no-sandbox", "--disable-gpu", "--window-size=1280,900"],
    });
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(uiBase, { waitUntil: "networkidle0" });
    await page.waitForSelector("[data-testid='welcome']");
    await page.click("[data-testid='open-signin']");
    await page.waitForSelector("input[type='email']");
    await page.type("input[type='email']", "chris@ocala.example");
    await page.type("input[type='password']", "reliakin");
    await page.click("form button.btn-primary");
    await page.waitForSelector("[data-testid='circle-cluster']");
    const skip = await page.$("[data-testid='walkthrough'] button");
    if (skip) await skip.click();
    await page.waitForSelector("[data-testid='circle-ring']");
    await page.evaluate("document.fonts.ready");
    await assertOverlapBadges(page, "[data-testid='circle-cluster']", "desktop home");

    const pills = await page.$$("[data-testid='overlap-pill']");
    assert(pills.length === 0, "member home has no overlap pill buttons under the circles graphic");
    const clusterHtml = await page.$eval("[data-testid='circle-cluster']", (node) => node.innerHTML);
    assert(!clusterHtml.includes("overlap-pill"), "circles graphic markup has no pill buttons underneath");

    await page.click("[data-testid='circle-ring'][data-circle='club_east']");
    await page.waitForSelector("[data-testid='circle-preview'][data-circle='club_east']");
    const preview = await page.$eval("[data-testid='circle-preview']", (node) => node.textContent || "");
    assert(preview.includes("Pros") && preview.includes("Members"), "clicking a circle shows Pros and Members");
    const pros = await page.$$("[data-testid='circle-preview'] [data-testid='preview-pro']");
    const members = await page.$$("[data-testid='circle-preview'] [data-testid='preview-member']");
    assert(pros.length > 0, "expanded circle lists pros");
    assert(members.length > 0, "expanded circle lists members");
    const badges = await page.$$eval("[data-testid='circle-preview'] [data-testid='role-badge']", (nodes) =>
      nodes.map((node) => node.textContent || ""),
    );
    assert(badges.includes("Pro") && badges.includes("Member"), "expanded circle labels Pros and Members");

    const overlap = await page.$("[data-testid='circle-cluster'] [data-testid='overlap-node']");
    assert(overlap, "shared overlap badge stays tappable");
    await overlap!.click();
    await page.waitForSelector("[data-testid='overlap-panel']");
    const overlapText = await page.$eval("[data-testid='overlap-panel']", (node) => node.textContent || "");
    assert(overlapText.includes("Shared pros") && overlapText.includes("Shared members"), "shared overlap badge opens shared pros and members");

    await page.setViewport({ width: 390, height: 844 });
    await page.goto(uiBase, { waitUntil: "networkidle0" });
    await page.waitForSelector("[data-testid='circle-cluster'] [data-testid='overlap-node']");
    await page.evaluate("document.fonts.ready");
    await assertOverlapBadges(page, "[data-testid='circle-cluster']", "mobile home");
    const mobilePills = await page.$$("[data-testid='overlap-pill']");
    assert(mobilePills.length === 0, "mobile home has no overlap pill buttons under the circles graphic");
    await page.click("[data-testid='circle-cluster'] [data-testid='overlap-node']");
    await page.waitForSelector("[data-testid='overlap-panel']");
    const mobileOverlap = await page.$eval("[data-testid='overlap-panel']", (node) => node.textContent || "");
    assert(mobileOverlap.includes("Shared pros") && mobileOverlap.includes("Shared members"), "mobile overlap badge opens shared pros and members");

    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(`${uiBase}/profile`, { waitUntil: "networkidle0" });
    await page.waitForSelector("[data-testid='profile-circles'] [data-testid='circle-cluster']");
    await page.evaluate("document.fonts.ready");
    await assertOverlapBadges(page, "[data-testid='profile-circles']", "desktop profile");
    const profilePills = await page.$$("[data-testid='profile-circles'] [data-testid='overlap-pill']");
    assert(profilePills.length === 0, "profile circles graphic has no pill buttons underneath");
    await page.click("[data-testid='profile-circles'] [data-testid='circle-ring'][data-circle='club_east']");
    await page.waitForSelector("[data-testid='profile-circles'] [data-testid='circle-preview']");
    const profilePros = await page.$$("[data-testid='profile-circles'] [data-testid='preview-pro']");
    const profileMembers = await page.$$("[data-testid='profile-circles'] [data-testid='preview-member']");
    assert(profilePros.length > 0 && profileMembers.length > 0, "profile circle click shows pros and members");

    await page.setViewport({ width: 390, height: 844 });
    await page.goto(`${uiBase}/profile`, { waitUntil: "networkidle0" });
    await page.waitForSelector("[data-testid='profile-circles'] [data-testid='overlap-node']");
    await page.evaluate("document.fonts.ready");
    await assertOverlapBadges(page, "[data-testid='profile-circles']", "mobile profile");
    await assertPermitLookupUi(page, uiBase);

    await page.setViewport({ width: 390, height: 844 });
    await page.goto(`${uiBase}/profile`, { waitUntil: "networkidle0" });
    await page.waitForSelector("[data-testid='profile-circles'] [data-testid='overlap-node']");
    await page.click("[data-testid='profile-circles'] [data-testid='circle-ring'][data-circle='club_east']");
    await page.waitForSelector("[data-testid='profile-circles'] [data-testid='circle-preview']");
    const mobileMemberCount = await page.$$eval("[data-testid='profile-circles'] [data-testid='preview-member']", (nodes) => nodes.length);
    const membersMore = await page.$("[data-testid='profile-circles'] [data-testid='preview-members-more']");
    if (membersMore) {
      assert(mobileMemberCount === 5, `mobile circle preview folds members after 5, saw ${mobileMemberCount}`);
      const moreLabel = await membersMore.evaluate((node) => node.textContent || "");
      assert(/^Show all \(\d+\)$/.test(moreLabel), `mobile members fold uses Show all (N), saw ${moreLabel}`);
      await membersMore.click();
      const expandedMembers = await page.$$eval("[data-testid='profile-circles'] [data-testid='preview-member']", (nodes) => nodes.length);
      assert(expandedMembers > 5, "Show all reveals the rest of the member list");
    }
    const mobileProCount = await page.$$eval("[data-testid='profile-circles'] [data-testid='preview-pro']", (nodes) => nodes.length);
    const prosMore = await page.$("[data-testid='profile-circles'] [data-testid='preview-pros-more']");
    if (prosMore) {
      assert(mobileProCount === 5, `mobile circle preview folds pros after 5, saw ${mobileProCount}`);
    }

    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(`${uiBase}/clubs/club_east`, { waitUntil: "networkidle0" });
    await page.waitForSelector("[data-testid='quote-request']");
    const startQuote = await page.$("[data-testid='quote-request'] button.btn-ghost");
    assert(startQuote, "circle page has a quote request");
    await startQuote!.click();
    await page.waitForSelector("[data-testid='quote-trade']");
    const tradeReady = Date.now();
    while (Date.now() - tradeReady < 8000) {
      const hasRoofing = await page.$eval("[data-testid='quote-trade']", (node) =>
        [...(node as { options: { value: string }[] }).options].some((option) => option.value === "roofing"),
      );
      if (hasRoofing) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    await page.select("[data-testid='quote-trade']", "roofing");
    await page.waitForSelector("[data-testid='quote-pros']");
    const roofingNames = await page.$$eval("[data-testid='quote-pros'] label.check", (nodes) => nodes.map((node) => (node.textContent || "").trim()));
    assert(roofingNames.length > 0, "roofing quote lists matching pros");
    assert(roofingNames.every((name) => !/diego ramos|helen cho|sarah bennett/i.test(name)), `roofing quote stays on roofers, saw ${roofingNames.join(", ")}`);
    assert(roofingNames.some((name) => /rita/i.test(name)), `roofing quote includes Rita, saw ${roofingNames.join(", ")}`);

    await page.evaluate(() => localStorage.removeItem("reliakin.token"));
    await page.goto(uiBase, { waitUntil: "networkidle0" });
    await page.waitForSelector("[data-testid='welcome']");
    await page.click("[data-testid='open-signin']");
    await page.waitForSelector("input[type='email']");
    await page.type("input[type='email']", "sarah@sitters.example");
    await page.type("input[type='password']", "reliakin");
    await page.click("form button.btn-primary");
    await page.waitForSelector("[data-testid='circle-cluster'], .tabbar");
    const skipSitter = await page.$("[data-testid='walkthrough'] button");
    if (skipSitter) await skipSitter.click();
    const repairCalls: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/api/me/repair-quotes")) repairCalls.push(request.url());
    });
    await page.goto(`${uiBase}/repair-quotes`, { waitUntil: "networkidle0" });
    await page.waitForSelector("[data-testid='repair-quotes-unavailable']");
    const unavailable = await page.$eval("[data-testid='repair-quotes-unavailable']", (node) => node.textContent || "");
    assert(unavailable.includes("Back to Jobs"), "babysitter repair quotes page offers Jobs");
    assert(!unavailable.includes("InspectBid repair requests matched to your trade"), "babysitter does not see the trade repair quotes shell");
    assert(repairCalls.length === 0, "babysitter repair quotes page never calls the InspectBid quotes endpoint");
    await page.goto(`${uiBase}/history`, { waitUntil: "networkidle0" });
    await page.waitForSelector("[data-testid='history-blocked']");
    const proHistoryLookup = await page.$("[data-testid='permit-lookup']");
    assert(!proHistoryLookup, "pro history page does not show permit lookup");
    await page.goto(`${uiBase}/profile`, { waitUntil: "networkidle0" });
    await page.waitForSelector("h1");
    const proLookup = await page.$("[data-testid='permit-lookup']");
    assert(!proLookup, "pro profile does not show permit lookup");
    await page.goto(`${uiBase}/sitters/usr_diego`, { waitUntil: "networkidle0" });
    await page.waitForSelector("[data-testid='pro-profile-blocked']");
  } catch (error) {
    if (browser) {
      const pages = await browser.pages();
      const html = pages[0] ? await pages[0].content() : "";
      console.error(html.slice(0, 1500));
    }
    throw error;
  } finally {
    if (browser) await browser.close();
    if (vite.pid) {
      try {
        process.kill(vite.pid, "SIGKILL");
      } catch {
        /* already stopped */
      }
    }
  }
}
