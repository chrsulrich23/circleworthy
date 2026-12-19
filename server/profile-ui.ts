import type { Page } from "puppeteer-core";

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}

async function skipWalkthrough(page: Page) {
  const skip = await page.$("[data-testid='walkthrough'] button");
  if (skip) await skip.click();
}

async function signIn(page: Page, uiBase: string, email: string, password: string) {
  await page.evaluate(() => localStorage.removeItem("reliakin.token"));
  await page.goto(uiBase, { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-testid='welcome']");
  await page.click("[data-testid='open-signin']");
  await page.waitForSelector("input[type='email']");
  await page.type("input[type='email']", email);
  await page.type("input[type='password']", password);
  await page.click("form button.btn-primary");
  await page.waitForSelector("[data-testid='circle-cluster'], .tabbar");
  await skipWalkthrough(page);
}

export async function assertProfilePrivacyUi(page: Page, uiBase: string, apiBase: string) {
  await page.setViewport({ width: 1280, height: 900 });
  await signIn(page, uiBase, "chris@ocala.example", "reliakin");

  await page.goto(`${uiBase}/profile`, { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-testid='member-since']");
  const profilePrivacyBanners = await page.$$("[data-testid='privacy-promise']");
  assert(profilePrivacyBanners.length === 0, "profile does not repeat the privacy promise banner");
  const profileSince = await page.$eval("[data-testid='member-since']", (node) => node.textContent || "");
  assert(/^Member since [A-Z][a-z]{2} \d{4}$/.test(profileSince.trim()), `profile shows member since, saw ${profileSince}`);
  await page.waitForSelector("[data-testid='kids-toggle']");
  const chrisKidsOpen = await page.$("[data-testid='add-child-form']");
  assert(chrisKidsOpen, "a member with saved kids sees the kids form");
  await page.waitForSelector("[data-testid='short-name-toggle']");
  const shortOff = await page.$eval("[data-testid='short-name-toggle-input']", (node) => !(node as { checked: boolean }).checked);
  assert(shortOff, "short name toggle defaults off");
  const shortPreview = await page.$eval("[data-testid='short-name-preview']", (node) => node.textContent || "");
  assert(shortPreview.includes("Chris U."), `short name preview uses the member's formatted name, saw ${shortPreview}`);
  const firstNameField = await page.$eval("input[autocomplete='given-name']", (node) => (node as { value: string }).value);
  const lastNameField = await page.$eval("input[autocomplete='family-name']", (node) => (node as { value: string }).value);
  assert(firstNameField === "Chris" && lastNameField === "Ulrich", `profile splits the member name, saw ${firstNameField} ${lastNameField}`);
  await page.click("[data-testid='short-name-toggle-input']");
  await page.waitForSelector("[data-testid='short-name-saved']");
  const shortOn = await page.$eval("[data-testid='short-name-toggle-input']", (node) => (node as { checked: boolean }).checked);
  assert(shortOn, "short name toggle turns on");
  await signIn(page, uiBase, "maya@ocala.example", "reliakin");
  await page.goto(`${uiBase}/clubs/club_east`, { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-testid='circle-members']");
  const roster = await page.$eval("[data-testid='circle-members']", (node) => node.textContent || "");
  assert(roster.includes("Chris U."), `another member sees the short name on the circle roster, saw ${roster}`);
  assert(!roster.includes("Chris Ulrich"), "another member does not see the full name on the circle roster");
  const restored = await fetch(`${apiBase}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "chris@ocala.example", password: "reliakin" }),
  });
  const chrisSession = await restored.json() as { token?: string };
  assert(chrisSession.token, "chris can sign back in to restore the short-name toggle");
  await fetch(`${apiBase}/api/me`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${chrisSession.token}` },
    body: JSON.stringify({ shortNameOnly: false }),
  });

  await page.goto(`${uiBase}/sitters/usr_sarah`, { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-testid='sitter-profile'] [data-testid='member-since']");
  const proSince = await page.$eval("[data-testid='sitter-profile'] [data-testid='member-since']", (node) => node.textContent || "");
  assert(/^Member since [A-Z][a-z]{2} \d{4}$/.test(proSince.trim()), `pro profile shows member since, saw ${proSince}`);

  await page.goto(`${uiBase}/clubs/club_east`, { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-testid='circle-members'] [data-testid='member-since']");
  const rosterSince = await page.$eval("[data-testid='circle-members'] [data-testid='member-since']", (node) => node.textContent || "");
  assert(rosterSince.includes("Member since"), `circle member rows show member since, saw ${rosterSince}`);

  const stamp = Date.now();
  const email = `nokids.${stamp}@example.com`;
  const password = "reliakin1";
  const registered = await fetch(`${apiBase}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      firstName: "Riley",
      lastName: "Chen",
      name: "Riley Chen",
      email,
      phone: "352-555-0101",
      password,
      role: "parent",
      dateOfBirth: "1990-04-12",
      ageConfirmed: true,
    }),
  });
  const created = await registered.json() as { token?: string; error?: string };
  assert(registered.status === 201 && created.token, `register member without kids ${registered.status} ${created.error ?? ""}`);
  await fetch(`${apiBase}/api/me/onboarding`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${created.token}` },
    body: JSON.stringify({ seen: true }),
  });

  await signIn(page, uiBase, email, password);
  await page.goto(`${uiBase}/profile`, { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-testid='kids-toggle']");
  const hiddenForm = await page.$("[data-testid='add-child-form']");
  assert(!hiddenForm, "kids form stays hidden when the member has 0 saved children");
  const toggleOff = await page.$eval("[data-testid='kids-toggle-input']", (node) => !(node as { checked: boolean }).checked);
  assert(toggleOff, "kids toggle defaults off when the member has 0 saved children");
  await page.click("[data-testid='kids-toggle-input']");
  await page.waitForSelector("[data-testid='add-child-form']");
  const revealed = await page.$eval("[data-testid='add-child-form']", (node) => node.textContent || "");
  assert(revealed.includes("Add a child"), "kids toggle reveals the add a child form");
  const note = await page.$eval("[data-testid='kids-toggle']", (node) => node.textContent || "");
  assert(note.includes("Private — only shared with the babysitter you book"), "kids toggle keeps the private note");
}
