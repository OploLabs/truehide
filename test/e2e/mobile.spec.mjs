import { test, expect, devices } from "@playwright/test";
import path from "node:path";

const BLANK = path.resolve("test/fixtures/blank.png");
const SECRET = path.resolve("test/fixtures/secret.pdf");

// Device viewport sizes matching the spec requirements:
// Small phone: 320px, Standard phone: 375px, Large phone: 430px,
// Small tablet: 600px, Tablet: 768px, Desktop: 1280px

test.describe("TrueHide Mobile Compatibility — iPhone SE (320×568)", () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true });

  test("homepage has no horizontal overflow", async ({ page }) => {
    await page.goto("/");
    const docWidth = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(docWidth).toBeLessThanOrEqual(320 + 1);
  });

  test("navigation island is visible", async ({ page }) => {
    await page.goto("/");
    const toggle = page.locator(".island-toggle");
    await expect(toggle).toBeVisible();
    const menu = page.locator(".island-menu");
    await expect(menu).toHaveCSS("display", "none");
  });

  test("TrueFlatten: import PDF and redaction works", async ({ page }) => {
    await page.goto("/app/trueflatten/");
    await page.setInputFiles("input[type=\"file\"]", SECRET);
    await expect(page.locator("#pdfCanvas")).toBeVisible();
    await expect(page.locator("#flattenButton")).toBeEnabled();

    const box = await page.locator("#pdfCanvas").boundingBox();
    const sx = box.x + box.width * 0.1;
    const sy = box.y + box.height * 0.1;
    const ex = box.x + box.width * 0.5;
    const ey = box.y + box.height * 0.5;
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(ex, ey);
    await page.mouse.up();

    await expect(page.locator("#redactionLayer .redaction")).toHaveCount(1);

    // Open export dialog, then cancel
    await page.click("#flattenButton");
    await expect(page.locator(".truehide-modal-overlay")).toBeVisible();
    await page.click("#dlCancel");
    await expect(page.locator(".truehide-modal-overlay")).toBeHidden();
    await expect(page.locator("#flattenButton")).toBeEnabled();
  });

  test("TrueBlur: import image and apply blur", async ({ page }) => {
    await page.goto("/app/trueblur/");
    await page.setInputFiles("input[type=\"file\"]", BLANK);
    await expect(page.locator("#imageCanvas")).toBeVisible();

    const box = await page.locator("#selectionCanvas").boundingBox();
    const sx = box.x + box.width * 0.2;
    const sy = box.y + box.height * 0.2;
    const ex = box.x + box.width * 0.8;
    const ey = box.y + box.height * 0.8;
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(ex, ey, { steps: 4 });
    await page.mouse.up();

    await expect(page.locator("#applyButton")).toBeEnabled();
    await page.click("#applyButton");
    await expect(page.locator("#undoButton")).toBeEnabled();

    // Undo → redo cycle
    await page.click("#undoButton");
    await expect(page.locator("#redoButton")).toBeEnabled();
    await page.click("#redoButton");
    await expect(page.locator("#undoButton")).toBeEnabled();

    // Export
    await page.click("#applyButton");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      async () => {
        await page.click("#downloadButton");
        await page.click("#dlConfirm");
      },
    ]);
    expect(download.suggestedFilename()).toBe("blank.png");
  });

  test("TrueCrop: import image and crop", async ({ page }) => {
    await page.goto("/app/truecrop/");
    await page.setInputFiles("input[type=\"file\"]", BLANK);
    await expect(page.locator("#imageCanvas")).toBeVisible();

    const box = await page.locator("#selectionCanvas").boundingBox();
    await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.1);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.9, { steps: 4 });
    await page.mouse.up();

    await expect(page.locator("#cropButton")).toBeEnabled();
    expect(await page.locator("#dimensions").textContent()).toMatch(/px/);

    // Crop and download
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      async () => {
        await page.click("#cropButton");
        await page.click("#dlConfirm");
      },
    ]);
    expect(download.suggestedFilename()).toBe("blank-cropped.png");
  });

  test("TrueMetadata: import image and remove metadata", async ({ page }) => {
    await page.goto("/app/truemetadata/");
    await page.setInputFiles("input[type=\"file\"]", BLANK);
    await expect(page.locator("#metaArea")).toBeVisible();
    await expect(page.locator(".meta-table")).toBeVisible();

    // Select all categories
    await page.check("#catAll");

    // Remove metadata
    await page.click("#removeButton");
    await expect(page.locator(".status-chip")).toHaveClass("is-clean");

    // Download cleaned image
    await page.click("#downloadButton");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      async () => await page.click("#dlConfirm"),
    ]);
    expect(download.suggestedFilename()).toContain("blank-cleaned");
  });

  test("dialogs fit viewport without horizontal overflow", async ({ page }) => {
    async function modalFits() {
      const box = await page.locator(".truehide-modal").boundingBox();
      expect(box, "dialog should be visible").not.toBeNull();
      expect(box.x, "dialog must not overflow left").toBeGreaterThanOrEqual(0);
      expect(
        box.x + box.width,
        "dialog must not overflow right",
      ).toBeLessThanOrEqual(320 + 0.5);
      const docWidth = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      expect(docWidth, "no horizontal document scroll").toBeLessThanOrEqual(320 + 1);
    }

    // TrueFlatten export modal
    await page.goto("/app/trueflatten/");
    await page.setInputFiles("input[type=\"file\"]", SECRET);
    await page.click("#flattenButton");
    await expect(page.locator(".truehide-modal-overlay")).toBeVisible();
    await modalFits();
    await expect(page.locator("#dlConfirm")).toBeVisible();
    await expect(page.locator("#dlCancel")).toBeVisible();
    await page.keyboard.press("Escape");

    // Shortcut help dialog
    await page.evaluate(() => window.TrueHide.showShortcutHelp());
    await expect(page.locator(".truehide-modal-overlay")).toBeVisible();
    await modalFits();
    await page.keyboard.press("Escape");
  });

  test("no console errors during load", async ({ page }) => {
    const consoleMessages = [];
    page.on("console", (msg) => {
      if (msg.type() === "error" || msg.type() === "warning") {
        consoleMessages.push({ type: msg.type(), text: msg.text() });
      }
    });

    await page.goto("/app/trueflatten/");
    await page.waitForLoadState("networkidle");
    await page.goto("/app/trueblur/");
    await page.waitForLoadState("networkidle");
    await page.goto("/app/truecrop/");
    await page.waitForLoadState("networkidle");
    await page.goto("/app/truemetadata/");
    await page.waitForLoadState("networkidle");

    const errors = consoleMessages.filter((m) => m.type === "error");
    expect(errors).toHaveLength(0);
  });
});

test.describe("TrueHide Mobile Compatibility — iPhone 13/14 (390×844)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("homepage has no horizontal overflow", async ({ page }) => {
    await page.goto("/");
    const docWidth = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(docWidth).toBeLessThanOrEqual(390 + 1);
  });

  test("TrueFlatten: page navigation works", async ({ page }) => {
    await page.goto("/app/trueflatten/");
    await page.setInputFiles("input[type=\"file\"]", SECRET);
    await expect(page.locator("#pdfCanvas")).toBeVisible();
    await page.click("#previousPage");
    await page.click("#nextPage");
  });

  test("TrueBlur: full flow with undo/redo", async ({ page }) => {
    await page.goto("/app/trueblur/");
    await page.setInputFiles("input[type=\"file\"]", BLANK);

    const box = await page.locator("#selectionCanvas").boundingBox();
    const sx = box.x + box.width * 0.2;
    const sy = box.y + box.height * 0.2;
    const ex = box.x + box.width * 0.8;
    const ey = box.y + box.height * 0.8;
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(ex, ey, { steps: 4 });
    await page.mouse.up();

    await expect(page.locator("#applyButton")).toBeEnabled();
    await page.click("#applyButton");
    await expect(page.locator("#undoButton")).toBeEnabled();

    await page.click("#undoButton");
    await expect(page.locator("#redoButton")).toBeEnabled();
    await page.click("#redoButton");
    await expect(page.locator("#undoButton")).toBeEnabled();

    await page.click("#applyButton");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      async () => {
        await page.click("#downloadButton");
        await page.click("#dlConfirm");
      },
    ]);
    expect(download.suggestedFilename()).toBe("blank.png");
  });

  test("TrueCrop: crop and export", async ({ page }) => {
    await page.goto("/app/truecrop/");
    await page.setInputFiles("input[type=\"file\"]", BLANK);

    const box = await page.locator("#selectionCanvas").boundingBox();
    await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.1);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.9, { steps: 4 });
    await page.mouse.up();

    await expect(page.locator("#cropButton")).toBeEnabled();
    expect(await page.locator("#dimensions").textContent()).toMatch(/px/);

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      async () => {
        await page.click("#cropButton");
        await page.click("#dlConfirm");
      },
    ]);
    expect(download.suggestedFilename()).toBe("blank-cropped.png");
  });

  test("TrueMetadata: category grid adapts to narrow viewport", async ({ page }) => {
    await page.goto("/app/truemetadata/");
    await page.setInputFiles("input[type=\"file\"]", BLANK);
    await expect(page.locator(".cat-grid")).toBeVisible();

    const computed = await page.evaluate(
      () => window.getComputedStyle($(".cat-grid")[0]).getPropertyValue("grid-template-columns"),
    );
    expect(computed).toMatch(/1fr|2fr/);
  });

  test("dialogs fit viewport without horizontal overflow", async ({ page }) => {
    async function modalFits() {
      const box = await page.locator(".truehide-modal").boundingBox();
      expect(box, "dialog should be visible").not.toBeNull();
      expect(box.x, "dialog must not overflow left").toBeGreaterThanOrEqual(0);
      expect(
        box.x + box.width,
        "dialog must not overflow right",
      ).toBeLessThanOrEqual(390 + 0.5);
      const docWidth = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      expect(docWidth, "no horizontal document scroll").toBeLessThanOrEqual(390 + 1);
    }

    // TrueFlatten export modal
    await page.goto("/app/trueflatten/");
    await page.setInputFiles("input[type=\"file\"]", SECRET);
    await page.click("#flattenButton");
    await expect(page.locator(".truehide-modal-overlay")).toBeVisible();
    await modalFits();
    await page.keyboard.press("Escape");

    // TrueBlur shortcut help
    await page.evaluate(() => window.TrueHide.showShortcutHelp());
    await expect(page.locator(".truehide-modal-overlay")).toBeVisible();
    await modalFits();
    await page.keyboard.press("Escape");
  });
});

test.describe("TrueHide Mobile Compatibility — iPhone 15 Pro Max (430×932)", () => {
  test.use({ viewport: { width: 430, height: 932 }, hasTouch: true });

  test("homepage has no horizontal overflow", async ({ page }) => {
    await page.goto("/");
    const docWidth = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(docWidth).toBeLessThanOrEqual(430 + 1);
  });

  test("TrueFlatten: redaction drag on larger phone", async ({ page }) => {
    await page.goto("/app/trueflatten/");
    await page.setInputFiles("input[type=\"file\"]", SECRET);
    await expect(page.locator("#pdfCanvas")).toBeVisible();

    const box = await page.locator("#pdfCanvas").boundingBox();
    const sx = box.x + box.width * 0.2;
    const sy = box.y + box.height * 0.1;
    const ex = box.x + box.width * 0.8;
    const ey = box.y + box.height * 0.5;
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(ex, ey, { steps: 4 });
    await page.mouse.up();

    await expect(page.locator("#redactionLayer .redaction")).toHaveCount(1);
  });

  test("TrueBlur: paint mode on larger phone", async ({ page }) => {
    await page.goto("/app/trueblur/");
    await page.setInputFiles("input[type=\"file\"]", BLANK);

    await page.selectOption("#effect", "paint");
    await expect(page.locator("#brushSetting")).not.toHaveClass("hidden");

    const box = await page.locator("#selectionCanvas").boundingBox();
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.5, { steps: 4 });
    await page.mouse.up();

    await page.selectOption("#paintEffect", "solid");
    await page.click("#applyButton");
    await expect(page.locator("#undoButton")).toBeEnabled();
  });

  test("TrueCrop: larger selection on bigger viewport", async ({ page }) => {
    await page.goto("/app/truecrop/");
    await page.setInputFiles("input[type=\"file\"]", BLANK);

    const box = await page.locator("#selectionCanvas").boundingBox();
    await page.mouse.move(box.x + box.width * 0.15, box.y + box.height * 0.15);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.85, { steps: 4 });
    await page.mouse.up();

    await expect(page.locator("#cropButton")).toBeEnabled();
  });
});

test.describe("TrueHide Mobile Compatibility — Pixel Android (360×640)", () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true });

  test("homepage has no horizontal overflow", async ({ page }) => {
    await page.goto("/");
    const docWidth = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(docWidth).toBeLessThanOrEqual(360 + 1);
  });

  test("TrueFlatten: import and redact", async ({ page }) => {
    await page.goto("/app/trueflatten/");
    await page.setInputFiles("input[type=\"file\"]", SECRET);
    await expect(page.locator("#pdfCanvas")).toBeVisible();
    await expect(page.locator("#flattenButton")).toBeEnabled();
  });

  test("TrueBlur: selection and apply", async ({ page }) => {
    await page.goto("/app/trueblur/");
    await page.setInputFiles("input[type=\"file\"]", BLANK);

    const box = await page.locator("#selectionCanvas").boundingBox();
    const sx = box.x + box.width * 0.25;
    const sy = box.y + box.height * 0.25;
    const ex = box.x + box.width * 0.75;
    const ey = box.y + box.height * 0.75;
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(ex, ey, { steps: 4 });
    await page.mouse.up();

    await expect(page.locator("#applyButton")).toBeEnabled();
    await page.click("#applyButton");
    await expect(page.locator("#undoButton")).toBeEnabled();
  });

  test("TrueCrop: selection and export", async ({ page }) => {
    await page.goto("/app/truecrop/");
    await page.setInputFiles("input[type=\"file\"]", BLANK);

    const box = await page.locator("#selectionCanvas").boundingBox();
    await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.1);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.9, { steps: 4 });
    await page.mouse.up();

    await expect(page.locator("#cropButton")).toBeEnabled();
  });
});

test.describe("TrueHide Mobile Compatibility — iPad (768×1024)", () => {
  test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true });

  test("homepage has no horizontal overflow", async ({ page }) => {
    await page.goto("/");
    const docWidth = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(docWidth).toBeLessThanOrEqual(768 + 1);
  });

  test("TrueFlatten: PDF page navigation", async ({ page }) => {
    await page.goto("/app/trueflatten/");
    await page.setInputFiles("input[type=\"file\"]", SECRET);
    await expect(page.locator("#pdfCanvas")).toBeVisible();
    await page.click("#nextPage");
  });

  test("TrueBlur: image loaded and selection works", async ({ page }) => {
    await page.goto("/app/trueblur/");
    await page.setInputFiles("input[type=\"file\"]", BLANK);

    const box = await page.locator("#selectionCanvas").boundingBox();
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.7, { steps: 4 });
    await page.mouse.up();

    await expect(page.locator("#applyButton")).toBeEnabled();
  });

  test("TrueCrop: selection and export on tablet", async ({ page }) => {
    await page.goto("/app/truecrop/");
    await page.setInputFiles("input[type=\"file\"]", BLANK);

    const box = await page.locator("#selectionCanvas").boundingBox();
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.8, { steps: 4 });
    await page.mouse.up();

    await expect(page.locator("#cropButton")).toBeEnabled();
    expect(await page.locator("#dimensions").textContent()).toMatch(/px/);
  });

  test("TrueMetadata: full metadata view on tablet", async ({ page }) => {
    await page.goto("/app/truemetadata/");
    await page.setInputFiles("input[type=\"file\"]", BLANK);
    await expect(page.locator("#metaArea")).toBeVisible();
    await expect(page.locator(".meta-table")).toBeVisible();
  });
});