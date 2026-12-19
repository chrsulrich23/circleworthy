import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import puppeteer, { type Browser, type Page } from "puppeteer-core";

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

async function skipWalkthrough(page: Page) {
  const skip = await page.$("[data-testid='walkthrough'] button");
  if (skip) await skip.click();
}

async function signIn(page: Page, uiBase: string, email: string) {
  await page.goto(uiBase, { waitUntil: "networkidle0" });
  await page.evaluate(() => localStorage.removeItem("reliakin.token"));
  await page.goto(uiBase, { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-testid='welcome']");
  await page.click("[data-testid='open-signin']");
  await page.waitForSelector("input[type='email']");
  await page.type("input[type='email']", email);
  await page.type("input[type='password']", "reliakin");
  await page.click("form button.btn-primary");
  await page.waitForSelector("[data-testid='circle-cluster'], .tabbar, [data-testid='provider-home']");
  await skipWalkthrough(page);
}

async function setTimeInput(page: Page, value: string) {
  await page.evaluate(`(() => {
    const input = document.querySelector("[data-testid='eta-time']");
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
    setter.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
}

export async function assertOnMyWayUi(apiBase: string) {
  const chrome = chromePath();
  assert(chrome, "Chrome is required for the On my way ETA UI check");
  const uiPort = 5200;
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
    await page.setViewport({ width: 390, height: 844 });
    await signIn(page, uiBase, "sarah@sitters.example");
    await page.goto(`${uiBase}/bookings/book_sarah_chris`, { waitUntil: "networkidle0" });
    await page.waitForSelector("[data-testid='on-my-way']");
    await page.click("[data-testid='on-my-way']");
    await page.waitForSelector("[data-testid='eta-10']");
    for (const choice of [10, 15, 20, 30]) {
      const button = await page.$(`[data-testid='eta-${choice}']`);
      assert(button, `on my way keeps the ${choice} min preset`);
    }
    await page.waitForSelector("[data-testid='eta-exact']");
    const exactLabel = await page.$eval("[data-testid='eta-exact']", (node) => node.textContent || "");
    assert(exactLabel.includes("Exact time"), `fifth option is Exact time, saw ${exactLabel}`);
    await page.click("[data-testid='eta-exact']");
    await page.waitForSelector("[data-testid='eta-time']");
    const inputType = await page.$eval("[data-testid='eta-time']", (node) => (node as { type: string }).type);
    assert(inputType === "time", "exact ETA uses a mobile time input");
    await setTimeInput(page, "18:00");
    await page.click("[data-testid='eta-time-send']");
    await page.waitForSelector("[data-testid='en-route-pill']");
    const pill = await page.$eval("[data-testid='en-route-pill']", (node) => node.textContent || "");
    assert(pill.includes("On my way — ETA 6:00 PM"), `job sheet shows the exact ETA, saw ${pill}`);

    await signIn(page, uiBase, "chris@ocala.example");
    await page.goto(`${uiBase}/bookings/book_sarah_chris`, { waitUntil: "networkidle0" });
    await page.waitForSelector("[data-testid='en-route-pill']");
    const homeownerPill = await page.$eval("[data-testid='en-route-pill']", (node) => node.textContent || "");
    assert(homeownerPill.includes("On my way — ETA 6:00 PM"), `homeowner job sheet shows the exact ETA, saw ${homeownerPill}`);
    await page.goto(`${uiBase}/`, { waitUntil: "networkidle0" });
    const comingUp = await page.$("[data-testid='coming-up'] [data-testid='en-route-pill']");
    if (comingUp) {
      const homePill = await comingUp.evaluate((node) => node.textContent || "");
      assert(homePill.includes("ETA 6:00 PM"), `homeowner home shows the exact ETA, saw ${homePill}`);
    }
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
