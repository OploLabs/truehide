import { test, expect, chromium } from "@playwright/test";

test("carousel mechanics", async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:4173/");
  await page.waitForSelector(".carousel-track .tool-card");

  // 1. cards duplicated: 4 original + 4 clones
  const count = await page.locator(".carousel-track .tool-card").count();
  expect(count).toBe(8);

  // 2. clones are presentational (aria-hidden, not focusable)
  const clones = page.locator(".carousel-track .tool-card[aria-hidden='true']");
  expect(await clones.count()).toBe(4);
  expect(await clones.first().getAttribute("tabindex")).toBe("-1");

  // 3. continuous motion: transform changes over time
  const x0 = await page.$eval(".carousel-track", (el) =>
    parseFloat(getComputedStyle(el).transform.split(",")[4])
  );
  await page.waitForTimeout(500);
  const x1 = await page.$eval(".carousel-track", (el) =>
    parseFloat(getComputedStyle(el).transform.split(",")[4])
  );
  expect(x1).toBeLessThan(x0 - 1); // moving left (negative direction)

  // 4. hover pauses: transform frozen while hovering
  await page.hover(".carousel");
  const p0 = await page.$eval(".carousel-track", (el) =>
    el.getBoundingClientRect().x
  );
  await page.waitForTimeout(400);
  const p1 = await page.$eval(".carousel-track", (el) =>
    el.getBoundingClientRect().x
  );
  expect(Math.abs(p1 - p0)).toBeLessThan(1);

  // 5. leaving resumes from the same position
  await page.mouse.move(0, 0);
  await page.waitForTimeout(500);
  const p2 = await page.$eval(".carousel-track", (el) =>
    el.getBoundingClientRect().x
  );
  expect(p2).toBeLessThan(p1 - 1);

  await browser.close();
});
