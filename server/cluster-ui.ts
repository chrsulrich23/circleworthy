import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import puppeteer, { type Browser, type Page } from "puppeteer-core";
import { sharedCirclesLabel, sharedProsAcrossCircles, sharedProsCountLabel } from "../shared/shared-pros.ts";
import { proDemoAccounts } from "../shared/demo.ts";
import { assertProfilePrivacyUi } from "./profile-ui.ts";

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

async function pageText(page: Page, selector = "body") {
  return page.$eval(selector, (node) => node.textContent || "");
}

async function signInAs(page: Page, uiBase: string, email: string) {
  await page.evaluate(() => localStorage.removeItem("reliakin.token"));
  await page.goto(uiBase, { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-testid='welcome']");
  await page.click("[data-testid='open-signin']");
  await page.waitForSelector("input[type='email']");
  await page.$eval("input[type='email']", (node) => {
    (node as { value: string }).value = "";
  });
  await page.$eval("input[type='password']", (node) => {
    (node as { value: string }).value = "";
  });
  await page.type("input[type='email']", email);
  await page.type("input[type='password']", "reliakin");
  await page.click("form button.btn-primary");
  await page.waitForSelector("[data-testid='circle-cluster'], .tabbar");
  const skip = await page.$("[data-testid='walkthrough'] button");
  if (skip) await skip.click();
}

async function assertProCircleHidesHomeownerBooking(page: Page, uiBase: string, label: string) {
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(`${uiBase}/clubs/club_east`, { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-testid='pro-circle-summary']");
  const text = await pageText(page, "[data-testid='club-home']");
  assert(!text.includes("Book or request a quote"), `${label} visiting /clubs/club_east does not see Book or request a quote`);
  assert(!text.includes("Book a time, or ask 2–3 trusted pros for a quote."), `${label} circle page hides the homeowner quote prompt`);
  assert(!text.includes("Ask the circle"), `${label} circle page hides Ask the circle`);
  assert(!text.includes("Book a pro"), `${label} circle page hides Book a pro`);
  assert(!text.includes("Invite someone to my circle"), `${label} circle page hides the member invite CTA`);
  assert(!(await page.$("#book-or-quote")), `${label} circle page has no book-or-quote section`);
  assert(text.includes("Your jobs here"), `${label} circle page keeps Your jobs here`);
  assert(await page.$("[data-testid='member-count']"), `${label} circle page keeps the member count`);
  assert(await page.$("[data-testid='customers-served']"), `${label} circle page keeps customers served`);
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

const approvedHeroCopy = "Friends you trust. Pros they recommend.";
const retiredHeroCopy = [
  "The people your friends already trust.",
  "Help from people you trust",
  "Your people, sharing the pros they trust",
  "The people you know, passing along the pros they trust.",
];

async function assertHeroCopy(page: Page, selector: string, label: string) {
  await page.waitForSelector(selector);
  const text = await page.$eval(selector, (node) => node.textContent || "");
  assert(text.includes(approvedHeroCopy), `${label}: shows approved hero copy, saw ${text}`);
  for (const retired of retiredHeroCopy) {
    assert(!text.includes(retired), `${label}: retired hero copy is gone (${retired}), saw ${text}`);
  }
  assert(!/your people/i.test(text), `${label}: your people pitch is gone, saw ${text}`);
}

async function assertCircleWalkthroughCopy(page: Page, label: string) {
  await page.waitForSelector("[data-testid='walkthrough']");
  const text = await page.$eval("[data-testid='walkthrough']", (node) => node.textContent || "");
  assert(text.includes("A circle is people you already know"), `${label}: circle walkthrough title is present, saw ${text}`);
  assert(
    text.includes("Everyone in your circle shares the lawn crews, pool techs, and other pros they trust, plus sitters. It stays private to the people you invite."),
    `${label}: circle walkthrough uses the approved share sentence, saw ${text}`,
  );
  assert(!text.includes("Everyone in it shares"), `${label}: old circle share sentence is gone, saw ${text}`);
  assert(!text.includes("Everyone in the circle shares"), `${label}: alternate old circle share sentence is gone, saw ${text}`);
  assert(!text.includes("Everyone in your circle shares the sitters, lawn crews"), `${label}: sitters-first share sentence is gone, saw ${text}`);
}

async function assertProSignupDemoUi(page: Page, uiBase: string) {
  await page.goto(`${uiBase}/signup?intent=client`, { waitUntil: "networkidle0" });
  await page.evaluate(() => localStorage.removeItem("reliakin.token"));
  await page.goto(`${uiBase}/signup?intent=client`, { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-testid='signup']");
  const clientDemo = await page.$("[data-testid='pro-demo-accounts']");
  assert(!clientDemo, "member signup does not show pro demo accounts");

  await page.goto(`${uiBase}/signup?intent=pro`, { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-testid='signup']");
  await page.waitForSelector("[data-testid='pro-demo-accounts']");
  const heading = await page.$eval("[data-testid='pro-demo-accounts'] summary", (node) => node.textContent || "");
  assert(heading.includes("Try a pro demo account"), `pro signup shows the demo heading, saw ${heading}`);
  const rows = await page.$$eval("[data-testid='pro-demo-accounts'] .demo-row", (nodes) =>
    nodes.map((node) => ({
      id: node.getAttribute("data-testid") || "",
      text: node.textContent || "",
    })),
  );
  assert(rows.length === proDemoAccounts.length, `pro signup lists ${proDemoAccounts.length} trade demo accounts, saw ${rows.length}`);
  assert(rows[0]?.id === "pro-demo-usr_helen", "pro signup lists Helen Cho first");
  for (const account of proDemoAccounts) {
    const row = rows.find((item) => item.id === `pro-demo-${account.id}`);
    assert(row, `pro signup lists ${account.name}`);
    assert(row.text.includes(account.name) && row.text.includes(account.detail), `pro signup row copy for ${account.name}`);
  }
  assert(!rows.some((item) => /sarah bennett/i.test(item.text)), "pro signup demo list does not include Sarah Bennett");
  await assertNoHorizontalOverflow(page, "pro signup demo accounts");

  await page.goto(uiBase, { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-testid='welcome']");
  await page.click("[data-testid='open-signin']");
  await page.waitForSelector("[data-testid='demo-accounts']");
  await page.click("[data-testid='demo-accounts'] summary");
  await page.waitForSelector("[data-testid='demo-usr_helen']");
  const featured = await page.$$eval("[data-testid='demo-accounts'] .demo-row", (nodes) =>
    nodes.map((node) => node.getAttribute("data-testid") || ""),
  );
  assert(featured.includes("demo-usr_helen"), "sign-in featured demos include Helen Cho");
  assert(!featured.includes("demo-usr_sarah"), "sign-in featured demos do not include the babysitter");
  assert(!featured.includes("demo-usr_rita"), "sign-in featured demos keep Rita off the short list");

  await page.goto(`${uiBase}/signup?intent=pro`, { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-testid='pro-demo-usr_helen']");
  await page.click("[data-testid='pro-demo-usr_helen']");
  await page.waitForFunction(`location.pathname === "/home"`);
  const skip = await page.$("[data-testid='walkthrough'] button");
  if (skip) await skip.click();
  await page.evaluate(() => localStorage.removeItem("reliakin.token"));
}

async function assertWelcomeSignInCopy(page: Page, label: string) {
  await page.waitForSelector("[data-testid='welcome']");
  const welcome = await page.$eval("[data-testid='welcome']", (node) => node.textContent || "");
  assert(welcome.includes("I'm a new service pro"), `${label}: welcome shows the new service pro signup label, saw ${welcome}`);
  assert(!welcome.includes("I'm a service pro"), `${label}: old service pro signup label is gone, saw ${welcome}`);
  assert(welcome.includes("Already have an account?"), `${label}: welcome shows the account sign-in label, saw ${welcome}`);
  assert(!welcome.includes("Already have an account? Sign in"), `${label}: old combined sign-in button is gone, saw ${welcome}`);
  const memberSignIn = await page.$eval("[data-testid='open-signin']", (node) => (node.textContent || "").trim());
  assert(memberSignIn === "Sign in for members", `${label}: member sign-in button uses the members label, saw ${memberSignIn}`);
  const proSignIn = await page.$eval("[data-testid='open-pro-signin']", (node) => (node.textContent || "").trim());
  assert(proSignIn === "Sign in for pros", `${label}: pro sign-in button uses the pros label, saw ${proSignIn}`);
  const inviteCode = await page.$$eval("[data-testid='welcome'] button.btn-text", (nodes) =>
    nodes.map((node) => (node.textContent || "").trim()),
  );
  assert(inviteCode.includes("Have an invite code?"), `${label}: invite code stays under the sign-in buttons, saw ${inviteCode.join(", ")}`);
}

async function assertPrivacyPromiseCopy(page: Page, label: string) {
  await page.waitForSelector("[data-testid='privacy-promise']");
  const notes = await page.$$eval("[data-testid='privacy-promise']", (nodes) =>
    nodes.map((node) => ({
      text: node.textContent || "",
      visible: Boolean((node as { offsetWidth: number; offsetHeight: number }).offsetWidth && (node as { offsetWidth: number; offsetHeight: number }).offsetHeight),
    })),
  );
  assert(notes.length >= 1, `${label}: privacy note is on the page`);
  for (const note of notes) {
    assert(note.visible, `${label}: privacy note is visible`);
    assert(note.text.includes("Your privacy comes first."), `${label}: privacy note keeps the heading, saw ${note.text}`);
    assert(note.text.includes("never sells or shares"), `${label}: privacy note says CircleWorthy never sells or shares, saw ${note.text}`);
    assert(note.text.includes("personal information with third parties"), `${label}: privacy note names personal information and third parties, saw ${note.text}`);
  }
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

async function assertNoOverlapNodes(page: Page, root: string, viewport: string) {
  const nodes = await page.$$(`${root} .overlap-node, ${root} [data-testid='overlap-node']`);
  assert(nodes.length === 0, `${viewport}: circle rings have zero overlap-node bubbles`);
}

async function assertUniformSpacedRings(page: Page, root: string, viewport: string) {
  const rings = await page.$$eval(`${root} [data-testid='circle-ring']`, (nodes) =>
    nodes.map((node) => {
      const box = node.getBoundingClientRect();
      return {
        id: node.getAttribute("data-circle") || "",
        width: box.width,
        height: box.height,
        left: box.left,
        right: box.right,
        top: box.top,
        bottom: box.bottom,
      };
    }),
  );
  assert(rings.length > 0, `${viewport}: circle rings are visible`);
  const width = rings[0].width;
  const height = rings[0].height;
  for (const ring of rings) {
    assert(Math.abs(ring.width - ring.height) <= 1, `${viewport}: circle ring stays square (${ring.id} ${ring.width}×${ring.height})`);
    assert(Math.abs(ring.width - width) <= 1, `${viewport}: circle rings share one width (${ring.id} ${ring.width} vs ${width})`);
    assert(Math.abs(ring.height - height) <= 1, `${viewport}: circle rings share one height (${ring.id} ${ring.height} vs ${height})`);
  }
  for (let i = 0; i < rings.length; i += 1) {
    for (let j = i + 1; j < rings.length; j += 1) {
      const a = rings[i];
      const b = rings[j];
      const overlapX = a.left < b.right && a.right > b.left;
      const overlapY = a.top < b.bottom && a.bottom > b.top;
      assert(!(overlapX && overlapY), `${viewport}: circle rings overlap (${a.id} / ${b.id})`);
      const gapX = overlapX ? 0 : a.right <= b.left ? b.left - a.right : a.left - b.right;
      const gapY = overlapY ? 0 : a.bottom <= b.top ? b.top - a.bottom : a.top - b.bottom;
      const gap = Math.max(gapX, gapY);
      assert(gap > 0, `${viewport}: circle rings keep a positive gap (${a.id} / ${b.id}, gap ${gap})`);
    }
  }
}

async function assertRingTextClear(page: Page, root: string, viewport: string) {
  const report = await page.$eval(root, (cluster) => {
    const rings = [...cluster.querySelectorAll("[data-testid='circle-ring']")];
    const copies = rings.map((ring) => {
      const name = ring.querySelector(".ring-name");
      const meta = ring.querySelector(".ring-meta");
      const ringBox = ring.getBoundingClientRect();
      const nameBox = name?.getBoundingClientRect();
      const metaBox = meta?.getBoundingClientRect();
      return {
        id: ring.getAttribute("data-circle") || "",
        name: name?.textContent || "",
        ring: { left: ringBox.left, right: ringBox.right, top: ringBox.top, bottom: ringBox.bottom, width: ringBox.width },
        nameBox: nameBox ? { left: nameBox.left, right: nameBox.right, top: nameBox.top, bottom: nameBox.bottom } : null,
        metaBox: metaBox ? { left: metaBox.left, right: metaBox.right, top: metaBox.top, bottom: metaBox.bottom } : null,
        nameFits: Boolean(name && nameBox && nameBox.left >= ringBox.left + 4 && nameBox.right <= ringBox.right - 4),
        metaFits: Boolean(!meta || (metaBox && metaBox.left >= ringBox.left + 4 && metaBox.right <= ringBox.right - 4)),
      };
    });
    const clusterBox = cluster.getBoundingClientRect();
    return { copies, clusterWidth: clusterBox.width, clusterLeft: clusterBox.left, clusterRight: clusterBox.right };
  });
  assert(report.copies.length > 0, `${viewport}: circle rings are visible`);
  const boxes = report.copies.flatMap((copy) => {
    const items = [];
    if (copy.nameBox) items.push({ id: copy.id, kind: "name", box: copy.nameBox });
    if (copy.metaBox && copy.metaBox.bottom - copy.metaBox.top > 1) items.push({ id: copy.id, kind: "meta", box: copy.metaBox });
    return items;
  });
  for (const copy of report.copies) {
    assert(copy.ring.width >= 96, `${viewport}: circle ring stays large enough to read (${copy.id})`);
    assert(copy.nameFits && copy.metaFits, `${viewport}: circle ring text fits without overflow (${copy.name})`);
    const inset = 6;
    for (const part of [copy.nameBox, copy.metaBox]) {
      if (!part) continue;
      assert(part.left >= copy.ring.left + inset, `${viewport}: ${copy.name} text stays inside the ring`);
      assert(part.right <= copy.ring.right - inset, `${viewport}: ${copy.name} text stays inside the ring`);
      assert(part.top >= copy.ring.top + inset, `${viewport}: ${copy.name} text stays inside the ring`);
      assert(part.bottom <= copy.ring.bottom - inset, `${viewport}: ${copy.name} text stays inside the ring`);
    }
    assert(copy.ring.left >= report.clusterLeft - 1, `${viewport}: circle ring stays inside the cluster card`);
    assert(copy.ring.right <= report.clusterRight + 1, `${viewport}: circle ring stays inside the cluster card`);
  }
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      if (boxes[i].id === boxes[j].id) continue;
      const a = boxes[i].box;
      const b = boxes[j].box;
      const overlap = a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
      assert(!overlap, `${viewport}: circle ring text collides (${boxes[i].id} ${boxes[i].kind} / ${boxes[j].id} ${boxes[j].kind})`);
    }
  }
}

async function assertSharedProsStrip(page: Page, root: string, viewport: string) {
  await page.waitForSelector(`${root} [data-testid='shared-pros-strip']`);
  const strip = await page.$eval(`${root} [data-testid='shared-pros-strip']`, (node) => ({
    title: node.querySelector("h3")?.textContent || "",
    count: node.querySelector("[data-testid='shared-pros-count']")?.textContent || "",
    text: node.textContent || "",
  }));
  assert(strip.title === "Shared across your circles", `${viewport}: shared strip uses the dedicated title`);
  assert(/^\d+ shared pros?$/.test(strip.count), `${viewport}: shared strip shows a count badge (${strip.count})`);
  const items = await page.$$eval(`${root} [data-testid='shared-pro-item']`, (nodes) =>
    nodes.map((node) => ({
      href: node.getAttribute("href") || "",
      text: node.textContent || "",
      dots: node.querySelectorAll("[data-testid='shared-pro-dot']").length,
    })),
  );
  assert(items.length > 0, `${viewport}: shared strip lists shared pros`);
  for (const item of items) {
    assert(item.href.startsWith("/sitters/"), `${viewport}: shared pro opens the pro profile (${item.href})`);
    assert(/In \d+ of your circles/.test(item.text), `${viewport}: shared pro names how many circles vouch (${item.text})`);
    assert(item.dots >= 2, `${viewport}: shared pro shows a colored dot for each circle`);
    assert(item.text.includes("·"), `${viewport}: shared pro shows name and trade`);
  }
}

async function assertCirclePreview(page: Page, root: string, circleId: string, viewport: string) {
  await page.click(`${root} [data-testid='circle-ring'][data-circle='${circleId}']`);
  await page.waitForSelector(`${root} [data-testid='circle-preview'][data-circle='${circleId}']`);
  const selected = await page.$(`${root} [data-testid='circle-ring'][data-circle='${circleId}'][aria-expanded='true']`);
  assert(selected, `${viewport}: tapped circle ring is marked selected`);
  const preview = await page.$eval(`${root} [data-testid='circle-preview']`, (node) => node.textContent || "");
  assert(preview.includes("Pros") && preview.includes("Members"), `${viewport}: clicking a circle shows Pros and Members`);
  const pros = await page.$$(`${root} [data-testid='circle-preview'] [data-testid='preview-pro']`);
  const members = await page.$$(`${root} [data-testid='circle-preview'] [data-testid='preview-member']`);
  assert(pros.length > 0, `${viewport}: expanded circle lists pros`);
  assert(members.length > 0, `${viewport}: expanded circle lists members`);
  assert(preview.includes("Member since"), `${viewport}: circle member rows show Member since`);
}

export async function assertCircleClusterUi(apiBase: string) {
  const ranked = sharedProsAcrossCircles([
    { id: "a", name: "East", pros: [{ id: "rita", name: "Rita Delgado", service: "Roofing", vouchCount: 2 }, { id: "solo", name: "Solo Pro", service: "Lawn" }] },
    { id: "b", name: "Horse", pros: [{ id: "rita", name: "Rita Delgado", service: "Roofing", vouchCount: 2 }, { id: "diego", name: "Diego Ramos", service: "Lawn", vouchCount: 4 }] },
    { id: "c", name: "Noble", pros: [{ id: "diego", name: "Diego Ramos", service: "Lawn", vouchCount: 4 }, { id: "rita", name: "Rita Delgado", service: "Roofing", vouchCount: 1 }] },
  ]);
  assert(ranked.length === 2, "shared pros include only people in two or more circles");
  assert(ranked[0]?.id === "rita" && ranked[0].circles.length === 3, "shared pros sort by circle count first");
  assert(ranked[1]?.id === "diego", "a two-circle pro follows a three-circle pro");
  assert(sharedProsCountLabel(6) === "6 shared pros", "shared strip count uses plural copy");
  assert(sharedCirclesLabel(3) === "In 3 of your circles", "shared pro label uses plain English");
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
    await assertProSignupDemoUi(page, uiBase);
    await page.goto(uiBase, { waitUntil: "networkidle0" });
    await page.waitForSelector("[data-testid='welcome']");
    await assertHeroCopy(page, "[data-testid='welcome']", "welcome");
    await assertPrivacyPromiseCopy(page, "welcome");
    await assertWelcomeSignInCopy(page, "welcome");
    await assertNoHorizontalOverflow(page, "desktop welcome privacy note");
    await page.setViewport({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page, "mobile welcome sign-in");
    await page.setViewport({ width: 1280, height: 900 });
    await page.click("[data-testid='open-pro-signin']");
    await page.waitForSelector("input[type='email']");
    await page.waitForSelector("[data-testid='signin-pro-demo-accounts']");
    const proDemoOpen = await page.$eval("[data-testid='signin-pro-demo-accounts']", (node) => (node as { open: boolean }).open);
    assert(proDemoOpen, "pro sign-in opens the pro demo accounts");
    const proDemoIds = await page.$$eval("[data-testid='signin-pro-demo-accounts'] .demo-row", (nodes) =>
      nodes.map((node) => node.getAttribute("data-testid") || ""),
    );
    assert(proDemoIds[0] === "signin-pro-demo-usr_helen", `pro sign-in lists Helen Cho first, saw ${proDemoIds.join(", ")}`);
    assert(proDemoIds.includes("signin-pro-demo-usr_rita") && proDemoIds.includes("signin-pro-demo-usr_dale"), `pro sign-in lists the trade demo pros, saw ${proDemoIds.join(", ")}`);
    await page.click("[data-testid='open-signin']");
    await page.waitForSelector("input[type='email']");
    const memberProDemos = await page.$("[data-testid='signin-pro-demo-accounts']");
    assert(!memberProDemos, "member sign-in keeps the featured demo list");
    await page.waitForSelector("input[type='email']");
    await page.type("input[type='email']", "chris@ocala.example");
    await page.type("input[type='password']", "reliakin");
    await page.click("form button.btn-primary");
    await page.waitForSelector("[data-testid='circle-cluster']");
    const skip = await page.$("[data-testid='walkthrough'] button");
    if (skip) {
      await assertCircleWalkthroughCopy(page, "onboarding walkthrough");
      await assertPrivacyPromiseCopy(page, "onboarding walkthrough");
      await skip.click();
    }
    await page.waitForSelector("[data-testid='circle-ring']");
    await page.evaluate("document.fonts.ready");
    await assertHeroCopy(page, "[data-testid='client-home'] .page-head-home", "member home");
    await assertPrivacyPromiseCopy(page, "member home");
    await page.goto(`${uiBase}/help`, { waitUntil: "networkidle0" });
    await assertCircleWalkthroughCopy(page, "help walkthrough");
    await page.goto(`${uiBase}/home`, { waitUntil: "networkidle0" });
    await page.waitForSelector("[data-testid='circle-cluster']");
    await assertNoOverlapNodes(page, "[data-testid='circle-cluster']", "desktop home");
    await assertUniformSpacedRings(page, "[data-testid='circle-cluster']", "desktop home");
    await assertRingTextClear(page, "[data-testid='circle-cluster']", "desktop home");
    await assertSharedProsStrip(page, "[data-testid='circle-cluster']", "desktop home");
    await assertNoHorizontalOverflow(page, "desktop home");

    const pills = await page.$$("[data-testid='overlap-pill']");
    assert(pills.length === 0, "member home has no overlap pill buttons under the circles graphic");
    const clusterHtml = await page.$eval("[data-testid='circle-cluster']", (node) => node.innerHTML);
    assert(!clusterHtml.includes("overlap-pill"), "circles graphic markup has no pill buttons underneath");

    await assertCirclePreview(page, "[data-testid='circle-cluster']", "club_east", "desktop home");
    const badges = await page.$$eval("[data-testid='circle-preview'] [data-testid='role-badge']", (nodes) =>
      nodes.map((node) => node.textContent || ""),
    );
    assert(badges.includes("Pro") && badges.includes("Member"), "expanded circle labels Pros and Members");
    await assertNoHorizontalOverflow(page, "desktop home preview");

    const firstShared = await page.$("[data-testid='circle-cluster'] [data-testid='shared-pro-item']");
    assert(firstShared, "desktop home shared pro is tappable");
    const sharedHref = await firstShared!.evaluate((node) => node.getAttribute("href") || "");
    await firstShared!.click();
    await page.waitForFunction(`location.pathname === ${JSON.stringify(sharedHref)}`);
    assert(page.url().includes("/sitters/"), "tapping a shared pro opens that pro profile");

    await page.setViewport({ width: 390, height: 844 });
    await page.goto(uiBase, { waitUntil: "networkidle0" });
    await page.waitForSelector("[data-testid='circle-cluster'] [data-testid='circle-ring']");
    await page.evaluate("document.fonts.ready");
    await assertPrivacyPromiseCopy(page, "mobile member home");
    await assertNoHorizontalOverflow(page, "mobile home privacy note");
    await assertNoOverlapNodes(page, "[data-testid='circle-cluster']", "mobile home");
    await assertUniformSpacedRings(page, "[data-testid='circle-cluster']", "mobile home");
    await assertRingTextClear(page, "[data-testid='circle-cluster']", "mobile home");
    await assertSharedProsStrip(page, "[data-testid='circle-cluster']", "mobile home");
    await assertNoHorizontalOverflow(page, "mobile home");
    const mobilePills = await page.$$("[data-testid='overlap-pill']");
    assert(mobilePills.length === 0, "mobile home has no overlap pill buttons under the circles graphic");
    const mobileSharedCount = await page.$$eval("[data-testid='circle-cluster'] [data-testid='shared-pro-item']", (nodes) => nodes.length);
    const sharedMore = await page.$("[data-testid='circle-cluster'] [data-testid='shared-pros-more']");
    if (sharedMore) {
      assert(mobileSharedCount === 5, `mobile shared strip folds after 5, saw ${mobileSharedCount}`);
      const moreLabel = await sharedMore.evaluate((node) => node.textContent || "");
      assert(/^Show all \(\d+\)$/.test(moreLabel), `mobile shared strip uses Show all (N), saw ${moreLabel}`);
      await sharedMore.click();
      const expandedShared = await page.$$eval("[data-testid='circle-cluster'] [data-testid='shared-pro-item']", (nodes) => nodes.length);
      assert(expandedShared > 5, "Show all reveals the rest of the shared pros");
    }
    await assertCirclePreview(page, "[data-testid='circle-cluster']", "club_east", "mobile home");
    await assertNoHorizontalOverflow(page, "mobile home preview");

    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(`${uiBase}/profile`, { waitUntil: "networkidle0" });
    await page.waitForSelector("[data-testid='profile-circles'] [data-testid='circle-cluster']");
    await page.evaluate("document.fonts.ready");
    const profilePrivacyBanners = await page.$$("[data-testid='privacy-promise']");
    assert(profilePrivacyBanners.length === 0, "profile does not repeat the privacy promise banner");
    await assertNoOverlapNodes(page, "[data-testid='profile-circles']", "desktop profile");
    await assertUniformSpacedRings(page, "[data-testid='profile-circles']", "desktop profile");
    await assertRingTextClear(page, "[data-testid='profile-circles']", "desktop profile");
    await assertSharedProsStrip(page, "[data-testid='profile-circles']", "desktop profile");
    const profilePills = await page.$$("[data-testid='profile-circles'] [data-testid='overlap-pill']");
    assert(profilePills.length === 0, "profile circles graphic has no pill buttons underneath");
    await assertCirclePreview(page, "[data-testid='profile-circles']", "club_east", "desktop profile");
    await assertNoHorizontalOverflow(page, "desktop profile circles");

    await page.setViewport({ width: 390, height: 844 });
    await page.goto(`${uiBase}/profile`, { waitUntil: "networkidle0" });
    await page.waitForSelector("[data-testid='profile-circles'] [data-testid='circle-ring']");
    await page.evaluate("document.fonts.ready");
    await assertNoOverlapNodes(page, "[data-testid='profile-circles']", "mobile profile");
    await assertUniformSpacedRings(page, "[data-testid='profile-circles']", "mobile profile");
    await assertRingTextClear(page, "[data-testid='profile-circles']", "mobile profile");
    await assertSharedProsStrip(page, "[data-testid='profile-circles']", "mobile profile");
    await assertNoHorizontalOverflow(page, "mobile profile circles");
    await assertPermitLookupUi(page, uiBase);

    await page.setViewport({ width: 390, height: 844 });
    await page.goto(`${uiBase}/profile`, { waitUntil: "networkidle0" });
    await page.waitForSelector("[data-testid='profile-circles'] [data-testid='circle-ring']");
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
    const memberCircleText = await pageText(page, "[data-testid='club-home']");
    assert(memberCircleText.includes("Book or request a quote"), "member visiting /clubs/club_east still sees Book or request a quote");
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

    await assertProfilePrivacyUi(page, uiBase, apiBase);

    await page.evaluate(() => localStorage.removeItem("reliakin.token"));
    await page.goto(uiBase, { waitUntil: "networkidle0" });
    await page.waitForSelector("[data-testid='welcome']");
    await assertHeroCopy(page, "[data-testid='welcome']", "signed-out welcome");
    await assertPrivacyPromiseCopy(page, "signed-out welcome");
    await assertWelcomeSignInCopy(page, "signed-out welcome");
    await page.click("[data-testid='open-signin']");
    await page.waitForSelector("input[type='email']");
    await page.type("input[type='email']", "sarah@sitters.example");
    await page.type("input[type='password']", "reliakin");
    await page.click("form button.btn-primary");
    await page.waitForSelector("[data-testid='circle-cluster'], .tabbar");
    const skipSitter = await page.$("[data-testid='walkthrough'] button");
    if (skipSitter) {
      await assertPrivacyPromiseCopy(page, "pro onboarding walkthrough");
      await skipSitter.click();
    }
    await page.goto(`${uiBase}/home`, { waitUntil: "networkidle0" });
    await assertHeroCopy(page, "[data-testid='provider-home'] .page-head-home", "pro home");
    await assertPrivacyPromiseCopy(page, "pro home");
    await assertProCircleHidesHomeownerBooking(page, uiBase, "babysitter");
    const invitedBy = await page.$("[data-testid='invited-by']");
    if (invitedBy) {
      const invitedText = await invitedBy.evaluate((node) => node.textContent || "");
      assert(invitedText.includes("Invited by"), "babysitter circle page keeps Invited by");
    }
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
    await signInAs(page, uiBase, "diego@pros.example");
    await assertProCircleHidesHomeownerBooking(page, uiBase, "trade pro");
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
