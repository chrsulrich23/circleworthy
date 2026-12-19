import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import puppeteer, { type Browser } from "puppeteer-core";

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

export async function assertCircleClusterUi(apiBase: string) {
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

    const overlap = await page.$("[data-testid='circle-cluster'] .overlap-node");
    assert(overlap, "numeric shared overlap count stays tappable");
    await overlap!.click();
    await page.waitForSelector("[data-testid='overlap-panel']");
    const overlapText = await page.$eval("[data-testid='overlap-panel']", (node) => node.textContent || "");
    assert(overlapText.includes("Pros") && overlapText.includes("Members"), "shared overlap count opens pros and members");

    await page.goto(`${uiBase}/profile`, { waitUntil: "networkidle0" });
    await page.waitForSelector("[data-testid='profile-circles'] [data-testid='circle-cluster']");
    const profilePills = await page.$$("[data-testid='profile-circles'] [data-testid='overlap-pill']");
    assert(profilePills.length === 0, "profile circles graphic has no pill buttons underneath");
    await page.click("[data-testid='profile-circles'] [data-testid='circle-ring'][data-circle='club_east']");
    await page.waitForSelector("[data-testid='profile-circles'] [data-testid='circle-preview']");
    const profilePros = await page.$$("[data-testid='profile-circles'] [data-testid='preview-pro']");
    const profileMembers = await page.$$("[data-testid='profile-circles'] [data-testid='preview-member']");
    assert(profilePros.length > 0 && profileMembers.length > 0, "profile circle click shows pros and members");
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
