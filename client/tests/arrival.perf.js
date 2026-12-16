// Run separately from the browser suite, with npm run dev:arrival active.
// Measure distinct camera updates seen from rAF. This does not read the
// framebuffer or claim to count images presented by the physical display.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { DOOR } from "../src/components/guest/arrival/path.js";

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
    deviceScaleFactor: 1,
    reducedMotion: "no-preference",
  });
  await page.goto("http://127.0.0.1:4307/guest?room=203");
  const canvas = page.locator("canvas[data-progress]");
  await canvas.waitFor({ timeout: 60000 });
  const travel = await page.evaluate(
    (end) => Math.round((document.scrollingElement.scrollHeight - innerHeight) / end),
    DOOR,
  );
  const at = (p) =>
    page.waitForFunction(
      (target) =>
        Math.abs(Number(document.querySelector("canvas[data-progress]")?.dataset.progress) - target) <
        0.00015,
      p,
    );
  await page.mouse.move(710, 367);
  await page.mouse.wheel(0, Math.round(0.125 * travel));
  await at(0.125);
  await page.waitForTimeout(550);
  const cdp = await page.context().newCDPSession(page);
  await canvas.evaluate((el) => {
    const frames = [];
    let last = el.dataset.progress;
    function sample(now) {
      const p = el.dataset.progress;
      if (p !== last) frames.push({ t: now, p: Number(p), width: el.width });
      last = p;
      next = requestAnimationFrame(sample);
    }
    let next = requestAnimationFrame(sample);
    window.finishMeasurement = () => {
      cancelAnimationFrame(next);
      return frames;
    };
  });
  await cdp.send("Input.synthesizeScrollGesture", {
    x: 710,
    y: 367,
    yDistance: -Math.round(0.631 * travel),
    speed: 450,
    gestureSourceType: "mouse",
    preventFling: true,
  });
  await at(0.756);
  await page.waitForTimeout(550);
  const frames = await page.evaluate(() => window.finishMeasurement());
  assert.ok(
    frames.every((f, i) => !i || f.p >= frames[i - 1].p),
    "unexpected reversal",
  );
  function measure(section, from = 0, to = 1) {
    const span = frames.filter((f) => f.p >= from && f.p < to);
    assert.ok(span.length > 1, section + " did not render enough samples");
    const intervals = span
      .slice(1)
      .map((f, i) => f.t - span[i].t)
      .sort((a, b) => a - b);
    const ms = span.at(-1).t - span[0].t;
    return {
      section,
      changes: span.length,
      ms: Math.round(ms),
      updatesPerSecond: Math.round((1000 * (span.length - 1)) / ms),
      medianMs: Math.round(intervals[Math.floor(intervals.length * 0.5)]),
      p95Ms: Math.round(intervals[Math.floor(intervals.length * 0.95)]),
      maxMs: Math.round(intervals.at(-1)),
      widths: [...new Set(span.map((f) => f.width))].join(", "),
    };
  }
  console.table([
    measure("Total"),
    measure("Clouds", 0.13, 0.19),
    measure("Hotel", 0.19, 0.31),
    measure("Entrance", 0.31, 0.447),
    measure("Lobby", 0.447, 0.614),
    measure("Corridor", 0.614, 0.73),
  ]);
} finally {
  await browser.close();
}
