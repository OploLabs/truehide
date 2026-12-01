import { test, expect } from "@playwright/test";
import path from "node:path";

const SECRET = path.resolve("test/fixtures/secret.pdf");
const BLANK = path.resolve("test/fixtures/blank.png");

async function tabTo(page, targetId, budget = 60) {
  for (let i = 0; i < budget; i++) {
    await page.keyboard.press("Tab");
    const id = await page.evaluate(() => document.activeElement?.id || "");
    if (id === targetId) return i + 1;
  }
  return null;
}

async function revealSelectionCanvas(page) {
  await page.evaluate(() => {
    const el = document.getElementById("selectionCanvas");
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const island = document.querySelector(".island");
    const clear = island ? island.getBoundingClientRect().bottom + 10 : 30;
    const target = Math.max(0, top - clear);
    if (target > window.scrollY) window.scrollTo(0, target);
  });
}

async function createSelection(page) {
  await revealSelectionCanvas(page);
  const box = await page.locator("#selectionCanvas").boundingBox();
  const sx = box.x + box.width * 0.2;
  const sy = box.y + box.height * 0.2;
  const ex = box.x + box.width * 0.8;
  const ey = box.y + box.height * 0.8;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move((sx + ex) / 2, (sy + ey) / 2, { steps: 3 });
  await page.mouse.move(ex, ey, { steps: 3 });
  await page.mouse.up();
}

// Build a PNG with a tEXt chunk (copied from metadata.spec.mjs).
function chunk(type, data) {
  let crc = -1;
  const table = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  const buf = Buffer.concat([Buffer.from(type, "ascii"), data]);
  crc = -1;
  for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ table[(crc ^ buf[i]) & 0xff];
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE((crc ^ -1) >>> 0);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  return Buffer.concat([len, Buffer.from(type, "ascii"), data, crcBuf]);
}

async function makeTaggedPng(page) {
  const b64 = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 24;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#74aa9c";
    ctx.fillRect(0, 0, 32, 24);
    const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = "";
    for (const b of buf) s += String.fromCharCode(b);
    return btoa(s);
  });
  const png = Buffer.from(b64, "base64");
  const text = Buffer.concat([
    Buffer.from("Software\0", "binary"),
    Buffer.from("EvilEditor 1.0", "binary"),
  ]);
  return Buffer.concat([png.subarray(0, 33), chunk("tEXt", text), png.subarray(33)]);
}

test.describe("Keyboard-only workflows (automated substitute, per app)", () => {
  test.setTimeout(120_000);

  test("TrueFlatten: export dialog opens and closes via keyboard; redaction drawing is pointer-only", async ({ page }) => {
    await page.goto("/app/trueflatten/");
    await page.setInputFiles("#pdfInput", SECRET);
    await expect(page.locator("#flattenButton")).toBeEnabled();

    expect(await tabTo(page, "flattenButton"), "flatten button reachable").not.toBeNull();
    await page.keyboard.press("Enter");
    await expect(page.locator(".truehide-modal-overlay")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".truehide-modal-overlay")).toBeHidden();
    await expect(page.locator("#flattenButton")).toBeFocused();
  });

  test("TrueCrop: crop button and export dialog reachable via keyboard after selection", async ({ page }) => {
    await page.goto("/app/truecrop/");
    await page.setInputFiles("#imageInput", BLANK);
    await expect(page.locator("#imageCanvas")).toBeVisible();
    await expect(page.locator("#cropButton")).toBeDisabled();

    await createSelection(page);
    await expect(page.locator("#cropButton")).toBeEnabled();

    expect(await tabTo(page, "cropButton"), "cropButton reachable after selection").not.toBeNull();
    await page.keyboard.press("Enter");
    await expect(page.locator(".truehide-modal-overlay")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".truehide-modal-overlay")).toBeHidden();
  });

  test("TrueBlur: effect select, apply, undo/redo, and download dialog via keyboard", async ({ page }) => {
    await page.goto("/app/trueblur/");
    await page.setInputFiles("#imageInput", BLANK);
    await expect(page.locator("#imageCanvas")).toBeVisible();
    await expect(page.locator("#applyButton")).toBeDisabled();

    await createSelection(page);
    await expect(page.locator("#applyButton")).toBeEnabled();

    // Tabbing from a fresh focus walks the settings panel (the `effect`
    // select among them) before reaching the apply button.
    await page.evaluate(() => document.activeElement?.blur());
    expect(await tabTo(page, "applyButton"), "applyButton reachable (past effect select)").not.toBeNull();
    await page.keyboard.press("Enter");
    await expect(page.locator("#undoButton")).toBeEnabled();

    // One applied effect: undo is available, redo is not. The app's
    // shortcut handler matches lowercase `z`/`y` (event.key), so the keys
    // are pressed lowercase — same convention as image-edge.spec.mjs.
    await page.keyboard.press("Control+z");
    await expect(page.locator("#undoButton")).toBeDisabled();
    await expect(page.locator("#redoButton")).toBeEnabled();
    await page.keyboard.press("Control+y");
    await expect(page.locator("#undoButton")).toBeEnabled();
    await expect(page.locator("#redoButton")).toBeDisabled();

    expect(await tabTo(page, "downloadButton"), "downloadButton reachable").not.toBeNull();
    await page.keyboard.press("Enter");
    await expect(page.locator(".truehide-modal-overlay")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".truehide-modal-overlay")).toBeHidden();
  });

  test("TrueMetadata: category checkboxes and verified export download via keyboard", async ({ page }) => {
    await page.goto("/app/truemetadata/");
    const taggedPng = await makeTaggedPng(page);
    await page.setInputFiles("#fileInput", {
      name: "shot.png",
      mimeType: "image/png",
      buffer: taggedPng,
    });
    await expect(page.locator("#metaPanels")).toBeVisible();
    await page.waitForFunction(() => document.getElementById("beforeTables")?.children.length > 0);

    expect(await tabTo(page, "catAll"), "catAll checkbox reachable").not.toBeNull();
    await page.keyboard.press("Space");
    expect(await page.locator("#catAll").isChecked()).toBe(false);
    await page.keyboard.press("Space");
    expect(await page.locator("#catAll").isChecked()).toBe(true);

    expect(await tabTo(page, "removeButton"), "removeButton reachable").not.toBeNull();
    await page.keyboard.press("Enter");
    await expect(page.locator("#downloadButton")).toBeEnabled();

    expect(await tabTo(page, "downloadButton"), "downloadButton reachable").not.toBeNull();
    await page.keyboard.press("Enter");
    await expect(page.locator(".truehide-modal-overlay")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".truehide-modal-overlay")).toBeHidden();
  });
});
