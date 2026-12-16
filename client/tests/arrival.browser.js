// Run against npm run dev:arrival. This must drive actual browser inputs.
// Setting scrollTop in the page bypasses the hit testing this test covers.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { DOOR, SKY_END } from "../src/components/guest/arrival/path.js";

const browser = await chromium.launch({ channel: "chrome", headless: true });
const failures = [];

async function visit(number, touch) {
  const page = await browser.newPage({
    viewport: touch ? { width: 390, height: 844 } : { width: 1366, height: 768 },
    hasTouch: touch,
    isMobile: touch,
    reducedMotion: "no-preference",
  });
  page.setDefaultTimeout(35000);
  page.on("pageerror", (error) => failures.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error" && /shader error/i.test(msg.text())) failures.push(msg.text());
  });
  const scene = page.locator("canvas[data-progress]");
  const read = () => scene.evaluate((el) => Number(el.dataset.progress));
  const at = async (value) => {
    await page.waitForFunction(
      (v) => Math.abs(Number(document.querySelector("canvas[data-progress]")?.dataset.progress) - v) < 0.0002,
      value,
      { timeout: 10000 },
    );
  };
  const button = (name) => page.getByRole("button", { name, exact: true }).first();
  await page.goto("http://127.0.0.1:4307/guest?room=" + number);
  await scene.waitFor();
  const travel = Math.round(
    (await page.evaluate(() => document.scrollingElement.scrollHeight - innerHeight)) / DOOR,
  );
  await page.mouse.move(touch ? 200 : 720, touch ? 370 : 380);
  const wheelTo = async (goal) => {
    const dy = Math.round(goal * travel) - (await page.evaluate(() => window.scrollY));
    if (dy) await page.mouse.wheel(0, dy);
    await at(goal);
  };
  const cdp = await page.context().newCDPSession(page);
  const swipe = async (direction) => {
    const before = await read();
    const event = (type, y) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: y ? [{ x: 196, y }] : [],
      });
    const start = direction === 1 ? 655 : 225;
    await event("touchStart", start);
    for (let i = 1; i <= 10; i++) {
      await event("touchMove", start - direction * 36 * i);
      await page.waitForTimeout(20);
    }
    await page.waitForTimeout(180);
    await event("touchEnd");
    await page.waitForFunction(
      ([p, sign]) => sign * (Number(document.querySelector("canvas")?.dataset.progress) - p) > 0.015,
      [before, direction],
      { timeout: 4000 },
    );
  };
  if (touch) {
    await swipe(1);
    await swipe(-1);
  }
  if (number === 201) {
    // Compare a patch below the heading, above the scroll cue. This catches
    // a frozen shader even when progress data and text opacity still change.
    const patch = () => page.screenshot({ clip: { x: 600, y: 430, width: 166, height: 100 } });
    await wheelTo(0.02);
    const clouds = await patch();
    await wheelTo(0.11);
    const hotel = await patch();
    assert.ok(!hotel.equals(clouds), "the building should be visible through the cloud deck");
    await wheelTo(0);
    await button("Scroll to enter").click();
    await button("Next view").waitFor();
    assert.ok(Math.abs((await read()) - SKY_END) < 0.001, "the shortcut should finish on the hotel");
  }
  for (const t of [0.18, 0.425, 0.539, 0.364, 0.69, DOOR]) await wheelTo(t);
  await page.locator("#ga-id").fill("user" + (number - 200));
  await page.locator("#ga-pass").fill("12345678");
  await button("Unlock room").click();
  await page.locator(".mh-unlocked").waitFor();
  await page.waitForTimeout(950);
  assert.ok(Math.abs((await read()) - DOOR) < 0.0002, "door must wait for the next gesture");
  if (touch) await swipe(1);
  for (const t of [0.87, 0.915, 1]) await wheelTo(t);
  // Each Drei Html marker mounts in its own React root. Visibility of
  // the first marker does not imply the remaining buttons have committed.
  const markers = page.locator(".mh-pin");
  const count = number === 202 ? 8 : 7;
  await Promise.all(Array.from({ length: count }, (_, i) => markers.nth(i).waitFor({ state: "visible" })));
  assert.equal(await markers.count(), count);
  for (const marker of await markers.all()) await marker.click({ trial: true });
  if (touch) await swipe(-1);
  await wheelTo(0.902);
  await wheelTo(1);
  await page.locator(".mh-pin").first().click();
  await page.locator("dialog[open]").waitFor();
  await button("Close panel").click();
  await at(1);
  if (touch) await button("Guest menu").click();
  await button("Sign out").click();
  await at(0);
  await page.close();
  console.log("PASS", number, touch ? "wheel and emulated touch" : "wheel");
}

try {
  await visit(201, false);
  await visit(202, true);
  await visit(203, false);
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
}
