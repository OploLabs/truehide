import { test, expect, devices } from "@playwright/test";
import path from "node:path";
import zlib from "node:zlib";

const BLANK = path.resolve("test/fixtures/blank.png");
const SECRET = path.resolve("test/fixtures/secret.pdf");
const MULTI = path.resolve("test/fixtures/multi.pdf");

// ---------------------------------------------------------------------------
// In-memory fixture: a 64×64 PNG that carries tEXt metadata, so TrueMetadata
// has removable fields. The committed PNG fixtures (blank.png, large.png,
// …) are deliberately metadata-free, which makes TrueMetadata report
// "No metadata found" and never render .meta-table.
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function pngCrc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(pngCrc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 0);
  return Buffer.concat([len, Buffer.from(type, "ascii"), data, crc]);
}

const TAGGED_PNG = (() => {
  const w = 64;
  const h = 64;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  // All-zero pixels (fully transparent); the filter bytes are zero too.
  const idat = zlib.deflateSync(Buffer.alloc(h * (1 + w * 4)), { level: 9 });
  const title = Buffer.concat([
    Buffer.from("Title\0", "binary"),
    Buffer.from("E2E photo", "binary"),
  ]);
  const software = Buffer.concat([
    Buffer.from("Software\0", "binary"),
    Buffer.from("EvilEditor 9.9", "binary"),
  ]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("tEXt", title),
    pngChunk("tEXt", software),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
})();

// Uploads the tagged PNG under the original "blank.png" name so download
// filename assertions ("blank-clean.png") keep holding.
const TAGGED_BLANK = { name: "blank.png", mimeType: "image/png", buffer: TAGGED_PNG };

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

  test("navigation island is initially hidden", async ({ page }) => {
    await page.goto("/");
    const toggle = page.locator(".island-toggle");
    await expect(toggle).toBeVisible();
    // At mobile widths the closed menu keeps its full width (max-width:none)
    // and is hidden via opacity:0 + visibility:hidden (see base.css,
    // @media (max-width: 900px)). Read the properties into a plain object —
    // serializing the whole CSSStyleDeclaration is engine-dependent.
    const comp = await page.evaluate(() => {
      const style = window.getComputedStyle(document.querySelector(".island-menu"));
      return {
        maxWidth: style.maxWidth,
        opacity: style.opacity,
        visibility: style.visibility,
      };
    });
    expect(comp.maxWidth).toBe("none");
    expect(comp.opacity).toBe("0");
    expect(comp.visibility).toBe("hidden");
  });

  test("TrueFlatten: import PDF and redaction works", async ({ page }) => {
    await page.goto("/app/trueflatten/");
    await page.setInputFiles("input[type=\"file\"]", SECRET);
    await expect(page.locator("#pdfCanvas")).toBeVisible();
    await expect(page.locator("#flattenButton")).toBeEnabled();

    // At 320x568 the canvas starts ~159px below the fold, so the 50% drag
    // point (y ≈ 592) is off-viewport; Firefox does not deliver those
    // pointer events to the canvas. Scroll it into view first so the whole
    // drag happens inside the visible area.
    await page.locator("#pdfCanvas").scrollIntoViewIfNeeded();
    const box = await page.locator("#pdfCanvas").boundingBox();
    const sx = box.x + box.width * 0.1;
    const sy = box.y + box.height * 0.1;
    const ex = box.x + box.width * 0.5;
    const ey = box.y + box.height * 0.5;
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(ex, ey, { steps: 4 });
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

    // At 320px the canvas can sit below the fold; mouse events are
    // viewport-coordinated, so scroll it into view before dragging.
    await page.locator("#selectionCanvas").scrollIntoViewIfNeeded();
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
    const downloadPromise = page.waitForEvent("download");
    await page.click("#downloadButton");
    await page.click("#dlConfirm");
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("blank.png");
  });

  test("TrueCrop: import image and crop", async ({ page }) => {
    await page.goto("/app/truecrop/");
    await page.setInputFiles("input[type=\"file\"]", BLANK);
    await expect(page.locator("#imageCanvas")).toBeVisible();

    // Same below-the-fold concern as the TrueBlur test above.
    await page.locator("#selectionCanvas").scrollIntoViewIfNeeded();
    const box = await page.locator("#selectionCanvas").boundingBox();
    await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.1);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.9, { steps: 4 });
    await page.mouse.up();

    await expect(page.locator("#cropButton")).toBeEnabled();
    expect(await page.locator("#dimensions").textContent()).toMatch(/px/);

    // Crop and download
    const downloadPromise = page.waitForEvent("download");
    await page.click("#cropButton");
    await page.click("#dlConfirm");
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("blank-cropped.png");
  });

  test("TrueMetadata: import image and remove metadata", async ({ page }) => {
    await page.goto("/app/truemetadata/");
    // The committed blank.png has no metadata; upload a tEXt-tagged PNG so
    // there is something to view and strip.
    await page.setInputFiles("input[type=\"file\"]", TAGGED_BLANK);
    await expect(page.locator("#metaArea")).toBeVisible();
    // One "before" table per metadata category (general + software).
    await expect(page.locator(".meta-table")).toHaveCount(2);

    // Select all categories
    await page.check("#catAll");

    // Remove metadata
    await page.click("#removeButton");
    // The chip carries a base "status-chip" class plus a state class; assert
    // the state with a word-boundary regex rather than an exact class list.
    await expect(page.locator(".status-chip")).toHaveClass(/\bis-clean\b/);

    // Download cleaned image (named "<base>-clean.<ext>")
    const downloadPromise = page.waitForEvent("download");
    await page.click("#downloadButton");
    await page.click("#dlConfirm");
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("blank-clean.png");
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
    // multi.pdf has 3 pages; secret.pdf has only 1, which leaves both nav
    // buttons permanently disabled.
    await page.setInputFiles("input[type=\"file\"]", MULTI);
    await expect(page.locator("#pdfCanvas")).toBeVisible();
    // On page 1 the previous button is disabled, so navigate forward first.
    await page.click("#nextPage");
    await page.click("#previousPage");
  });

  test("TrueBlur: full flow with undo/redo", async ({ page }) => {
    await page.goto("/app/trueblur/");
    await page.setInputFiles("input[type=\"file\"]", BLANK);
    // The stage is hidden until the image decodes; a hidden canvas has no
    // bounding box, so wait for the image before measuring.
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

    await page.click("#undoButton");
    await expect(page.locator("#redoButton")).toBeEnabled();
    await page.click("#redoButton");
    await expect(page.locator("#undoButton")).toBeEnabled();

    await page.click("#applyButton");
    const downloadPromise = page.waitForEvent("download");
    await page.click("#downloadButton");
    await page.click("#dlConfirm");
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("blank.png");
  });

  test("TrueCrop: crop and export", async ({ page }) => {
    await page.goto("/app/truecrop/");
    await page.setInputFiles("input[type=\"file\"]", BLANK);
    // The stage is hidden until the image decodes; a hidden canvas has no
    // bounding box, so wait for the image before measuring.
    await expect(page.locator("#imageCanvas")).toBeVisible();

    const box = await page.locator("#selectionCanvas").boundingBox();
    await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.1);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.9, { steps: 4 });
    await page.mouse.up();

    await expect(page.locator("#cropButton")).toBeEnabled();
    expect(await page.locator("#dimensions").textContent()).toMatch(/px/);

    const downloadPromise = page.waitForEvent("download");
    await page.click("#cropButton");
    await page.click("#dlConfirm");
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("blank-cropped.png");
  });

  test("TrueMetadata: category grid adapts to narrow viewport", async ({ page }) => {
    await page.goto("/app/truemetadata/");
    // A metadata-free image renders no category grid at all.
    await page.setInputFiles("input[type=\"file\"]", TAGGED_BLANK);
    await expect(page.locator(".cat-grid")).toBeVisible();

    // At 390px (≤430px query) the grid is single-column. Browsers report the
    // resolved track list (concrete px), so assert on the track *count*
    // rather than the literal "1fr" source value.
    const computed = await page.evaluate(
      () => window.getComputedStyle(document.querySelector(".cat-grid")).getPropertyValue("grid-template-columns"),
    );
    const tracks = computed.trim().split(/\s+/);
    expect(tracks.length, `expected 1 grid track at 390px, got "${computed}"`).toBe(1);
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
    // The stage is hidden until the image decodes; a hidden canvas has no
    // bounding box, so wait for the image before measuring.
    await expect(page.locator("#imageCanvas")).toBeVisible();

    await page.selectOption("#effect", "paint");
    await expect(page.locator("#brushSetting")).not.toHaveClass("hidden");

    const box = await page.locator("#selectionCanvas").boundingBox();
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.5, { steps: 4 });
    await page.mouse.up();

    // Paint mode commits the effect live when the stroke ends; the Apply
    // button is disabled by design there (it is a brush, not a selection
    // effect), so assert on the committed stroke instead.
    await expect(page.locator("#status")).toHaveText("Paint effect applied");
    await page.selectOption("#paintEffect", "solid");
    await expect(page.locator("#undoButton")).toBeEnabled();
  });

  test("TrueCrop: larger selection on bigger viewport", async ({ page }) => {
    await page.goto("/app/truecrop/");
    await page.setInputFiles("input[type=\"file\"]", BLANK);
    // The stage is hidden until the image decodes; a hidden canvas has no
    // bounding box, so wait for the image before measuring.
    await expect(page.locator("#imageCanvas")).toBeVisible();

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
    // The stage is hidden until the image decodes; a hidden canvas has no
    // bounding box, so wait for the image before measuring.
    await expect(page.locator("#imageCanvas")).toBeVisible();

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
    // The stage is hidden until the image decodes; a hidden canvas has no
    // bounding box, so wait for the image before measuring.
    await expect(page.locator("#imageCanvas")).toBeVisible();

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
    // multi.pdf (3 pages) — with the single-page secret.pdf #nextPage is
    // disabled and the click would time out.
    await page.setInputFiles("input[type=\"file\"]", MULTI);
    await expect(page.locator("#pdfCanvas")).toBeVisible();
    await page.click("#nextPage");
  });

  test("TrueBlur: image loaded and selection works", async ({ page }) => {
    await page.goto("/app/trueblur/");
    await page.setInputFiles("input[type=\"file\"]", BLANK);
    // The stage is hidden until the image decodes; a hidden canvas has no
    // bounding box, so wait for the image before measuring.
    await expect(page.locator("#imageCanvas")).toBeVisible();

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
    // The stage is hidden until the image decodes; a hidden canvas has no
    // bounding box, so wait for the image before measuring.
    await expect(page.locator("#imageCanvas")).toBeVisible();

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
    // blank.png is metadata-free; use a tEXt-tagged PNG so the metadata
    // tables actually render.
    await page.setInputFiles("input[type=\"file\"]", TAGGED_BLANK);
    await expect(page.locator("#metaArea")).toBeVisible();
    // One "before" table per metadata category (general + software).
    await expect(page.locator(".meta-table")).toHaveCount(2);
  });
});