"use strict";

/* ========================================
   ELEMENTS
======================================== */

const $ = (id) => document.getElementById(id);
const toast = (message, kind) => window.TrueHide.toast(message, { kind });

const imageInput = $("imageInput");
const imageCanvas = $("imageCanvas");
const imageContext = imageCanvas.getContext("2d");

const selectionCanvas = $("selectionCanvas");
const selectionContext = selectionCanvas.getContext("2d");

const stage = $("stage");
const emptyState = $("emptyState");

const dimensionsElement = $("dimensions");
const outputDimensionsElement = $("outputDimensions");
const sourceDimensionsElement = $("sourceDimensions");

const resetButton = $("resetButton");
const clearButton = $("clearButton");
const cropButton = $("cropButton");

const formatSelect = $("format");
const filenameInput = $("exportFilename");

const dropOverlay = $("dropOverlay");

 /* ========================================
   STATE
   ======================================== */

let originalImage = null;
let originalFileName = "image";

let imageLoaded = false;
let selection = null;
let previewSelection = null;

let interaction = null;
let pointerId = null;

// Undo / redo stacks: each entry is the full canvas image data.
let undoStack = [];
let redoStack = [];
const CROP_UNDO_LIMIT = 20;

/* ========================================
   UTILITIES
   ======================================== */

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function cloneRect(rect) {
  return rect ? { ...rect } : null;
}

function normalizeRect(a, b) {
  const x1 = Math.min(a.x, b.x);
  const y1 = Math.min(a.y, b.y);
  const x2 = Math.max(a.x, b.x);
  const y2 = Math.max(a.y, b.y);

  return {
    x: Math.floor(x1),
    y: Math.floor(y1),
    width: Math.ceil(x2) - Math.floor(x1),
    height: Math.ceil(y2) - Math.floor(y1),
  };
}

function constrainRect(rect) {
  const x = clamp(rect.x, 0, imageCanvas.width);
  const y = clamp(rect.y, 0, imageCanvas.height);
  return {
    x,
    y,
    width: clamp(rect.width, 0, imageCanvas.width - x),
    height: clamp(rect.height, 0, imageCanvas.height - y),
  };
}

function setControls(enabled) {
  resetButton.disabled = !enabled;
  clearButton.disabled = !enabled;
  cropButton.disabled = !enabled || !selection;
  filenameInput.disabled = !enabled;
}

function updateDimensions(rect = selection) {
  if (!rect || rect.width < 1 || rect.height < 1) {
    dimensionsElement.textContent = "No selection";
    outputDimensionsElement.textContent = "—";
    cropButton.disabled = true;
    return;
  }

  const width = Math.round(rect.width);
  const height = Math.round(rect.height);

  dimensionsElement.textContent = `${width.toLocaleString()} × ${height.toLocaleString()} px`;
  outputDimensionsElement.textContent = `${width.toLocaleString()} × ${height.toLocaleString()} px`;
  cropButton.disabled = false;
}

// Show a transient status message (e.g. "Undo applied") in the
// instructions line plus a toast; reverts to the default hint after a while.

const DEFAULT_INSTRUCTION = "Drag to create a selection. Move or resize it afterward.";
let statusTimer = null;

function setStatus(message) {
  const el = $("instructionText");
  toast(message);
  if (!el) return;
  clearTimeout(statusTimer);
  el.textContent = message;
  statusTimer = setTimeout(() => {
    el.textContent = DEFAULT_INSTRUCTION;
    statusTimer = null;
  }, 3000);
}

/* ========================================
   IMAGE LOADING
   ======================================== */

function loadImage(file) {
  if (!file) return;

  // Some engines (notably WebKit) leave File.type empty for formats their
  // MIME database doesn't know (e.g. WebP). An empty type means "unknown",
  // not "not an image" — let the decode below make the call.
  if (file.type && !file.type.startsWith("image/")) {
    toast("Please select a valid image.", "error");
    return;
  }

  const url = URL.createObjectURL(file);
  const image = new Image();

  image.onload = () => {
    try {
      originalImage = image;

      originalFileName =
        file.name.replace(/\.[^/.]+$/, "").replace(/[^\w-]+/g, "_") || "image";

      filenameInput.placeholder = `${originalFileName}-cropped`;

      imageCanvas.width = image.naturalWidth;
      imageCanvas.height = image.naturalHeight;
      selectionCanvas.width = image.naturalWidth;
      selectionCanvas.height = image.naturalHeight;
      imageContext.clearRect(0, 0, imageCanvas.width, imageCanvas.height);
      imageContext.drawImage(image, 0, 0);
      imageLoaded = true;
      selection = null;
      previewSelection = null;

      clearInteraction();
      emptyState.classList.add("hidden");
      stage.classList.remove("hidden");
      sourceDimensionsElement.textContent = `${image.naturalWidth.toLocaleString()} × ${image.naturalHeight.toLocaleString()}`;
      setControls(true);
      drawSelection();
      imageInput.value = "";
      toast("Image loaded successfully.", "success");
    } catch (error) {
      console.error(error);
      toast("Could not process this image.", "error");
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  image.onerror = () => {
    URL.revokeObjectURL(url);
    toast("Could not load this image.", "error");
  };

  image.src = url;
}

/* ========================================
   POINTER COORDINATES
   ======================================== */

function pointerPosition(event) {
  const rect = selectionCanvas.getBoundingClientRect();
  if (!rect.width || !rect.height) {
    return { x: 0, y: 0 };
  }

  return {
    x: clamp(
      ((event.clientX - rect.left) / rect.width) * imageCanvas.width,
      0,
      imageCanvas.width,
    ),
    y: clamp(
      ((event.clientY - rect.top) / rect.height) * imageCanvas.height,
      0,
      imageCanvas.height,
    ),
  };
}

/*
 * Hit testing uses screen pixels rather than image pixels.
 * This keeps handles usable regardless of image resolution.
 */

function getHitInfo(event) {
  if (!selection) return null;

  const rect = selectionCanvas.getBoundingClientRect();
  const pos = pointerPosition(event);
  const scaleX = imageCanvas.width / rect.width;
  const scaleY = imageCanvas.height / rect.height;
  const thresholdX = 10 * scaleX;
  const thresholdY = 10 * scaleY;

  const left = selection.x;
  const top = selection.y;
  const right = left + selection.width;
  const bottom = top + selection.height;

  const nearLeft = Math.abs(pos.x - left) <= thresholdX;
  const nearRight = Math.abs(pos.x - right) <= thresholdX;
  const nearTop = Math.abs(pos.y - top) <= thresholdY;
  const nearBottom = Math.abs(pos.y - bottom) <= thresholdY;

  // Corners

  if (nearLeft && nearTop) {
    return { type: "nw", pos };
  }

  if (nearRight && nearTop) {
    return { type: "ne", pos };
  }

  if (nearLeft && nearBottom) {
    return { type: "sw", pos };
  }

  if (nearRight && nearBottom) {
    return { type: "se", pos };
  }

  // Edges

  const insideY = pos.y >= top - thresholdY && pos.y <= bottom + thresholdY;
  const insideX = pos.x >= left - thresholdX && pos.x <= right + thresholdX;

  if (nearLeft && insideY) return { type: "w", pos };
  if (nearRight && insideY) return { type: "e", pos };
  if (nearTop && insideX) return { type: "n", pos };
  if (nearBottom && insideX) return { type: "s", pos };

  // Interior

  if (pos.x > left && pos.x < right && pos.y > top && pos.y < bottom) {
    return { type: "move", pos };
  }

  return null;
}

/* ========================================
   CURSORS
   ======================================== */

function getCursor(mode) {
  const cursors = {
    nw: "nw-resize",
    n: "n-resize",
    ne: "ne-resize",
    e: "e-resize",
    se: "se-resize",
    s: "s-resize",
    sw: "sw-resize",
    w: "w-resize",
    move: "move",
    new: "crosshair",
  };

  return cursors[mode] || "crosshair";
}

function updateHoverCursor(event) {
  if (!imageLoaded || interaction) return;
  const hit = getHitInfo(event);
  selectionCanvas.style.cursor = getCursor(hit ? hit.type : "new");
}

/* ========================================
   SELECTION DRAWING
   ======================================== */

function drawHandles(rect) {
  const bounds = selectionCanvas.getBoundingClientRect();

  const scaleX = imageCanvas.width / bounds.width;
  const scaleY = imageCanvas.height / bounds.height;

  const radius = 4.5 * Math.max(scaleX, scaleY);

  const points = [
    [rect.x, rect.y],
    [rect.x + rect.width / 2, rect.y],
    [rect.x + rect.width, rect.y],
    [rect.x + rect.width, rect.y + rect.height / 2],
    [rect.x + rect.width, rect.y + rect.height],
    [rect.x + rect.width / 2, rect.y + rect.height],
    [rect.x, rect.y + rect.height],
    [rect.x, rect.y + rect.height / 2],
  ];

  for (const [x, y] of points) {
    selectionContext.beginPath();
    selectionContext.arc(x, y, radius, 0, Math.PI * 2);
    selectionContext.fillStyle = "#ffffff";
    selectionContext.fill();
    selectionContext.lineWidth = Math.max(scaleX, scaleY);
    selectionContext.strokeStyle = "#608cff";
    selectionContext.stroke();
  }
}

function drawSelection() {
  selectionContext.clearRect(
    0,
    0,
    selectionCanvas.width,
    selectionCanvas.height,
  );

  const rect = previewSelection || selection;
  if (!rect || rect.width < 1 || rect.height < 1) {
    updateDimensions(null);
    return;
  }

  // Darken the area outside the selection.

  selectionContext.fillStyle = "rgba(0, 0, 0, 0.53)";
  selectionContext.fillRect(
    0,
    0,
    selectionCanvas.width,
    selectionCanvas.height,
  );

  // Reveal selected area.

  selectionContext.clearRect(rect.x, rect.y, rect.width, rect.height);

  // Outer border.

  selectionContext.save();
  selectionContext.strokeStyle = "#ffffff";
  selectionContext.lineWidth = Math.max(1, imageCanvas.width / 1200);
  selectionContext.setLineDash([
    Math.max(3, imageCanvas.width / 350),
    Math.max(2, imageCanvas.width / 500),
  ]);
  selectionContext.strokeRect(rect.x, rect.y, rect.width, rect.height);
  selectionContext.restore();

  drawHandles(rect);
  updateDimensions(rect);
}

/* ========================================
   RESIZING
   ======================================== */

function resizeSelection(start, handle, pointer) {
  const left = start.x;
  const top = start.y;
  const right = start.x + start.width;
  const bottom = start.y + start.height;

  const minSize = 2;

  let x1 = left;
  let y1 = top;
  let x2 = right;
  let y2 = bottom;

  if (handle.includes("w")) {
    x1 = clamp(pointer.x, 0, right - minSize);
  }

  if (handle.includes("e")) {
    x2 = clamp(pointer.x, left + minSize, imageCanvas.width);
  }

  if (handle.includes("n")) {
    y1 = clamp(pointer.y, 0, bottom - minSize);
  }

  if (handle.includes("s")) {
    y2 = clamp(pointer.y, top + minSize, imageCanvas.height);
  }

  return {
    x: Math.round(x1),
    y: Math.round(y1),
    width: Math.max(minSize, Math.round(x2 - x1)),
    height: Math.max(minSize, Math.round(y2 - y1)),
  };
}

function moveSelection(start, delta) {
  return {
    x: clamp(start.x + delta.x, 0, imageCanvas.width - start.width),
    y: clamp(start.y + delta.y, 0, imageCanvas.height - start.height),
    width: start.width,
    height: start.height,
  };
}

/* ========================================
   INTERACTION STATE
   ======================================== */

function clearInteraction() {
  interaction = null;
  previewSelection = null;
  pointerId = null;
}

function startInteraction(event) {
  if (!imageLoaded || event.button !== 0 || interaction) return;
  const pointer = pointerPosition(event);
  const hit = getHitInfo(event);
  const mode = hit ? hit.type : "new";
  interaction = {
    mode,
    start: pointer,
    original: cloneRect(selection),
  };

  pointerId = event.pointerId;

  if (mode === "new") {
    selection = null;
    previewSelection = {
      x: pointer.x,
      y: pointer.y,
      width: 0,
      height: 0,
    };
  } else {
    previewSelection = cloneRect(selection);
  }

  selectionCanvas.setPointerCapture(event.pointerId);
  selectionCanvas.style.cursor = getCursor(mode);
  selectionCanvas.classList.add("dragging");
  drawSelection();
  event.preventDefault();
}

function updateInteraction(event) {
  if (!interaction || event.pointerId !== pointerId) return;
  const pointer = pointerPosition(event);
  const { mode, start, original } = interaction;
  if (mode === "new") {
    previewSelection = constrainRect(normalizeRect(start, pointer));
  } else if (mode === "move" && original) {
    previewSelection = moveSelection(original, {
      x: pointer.x - start.x,
      y: pointer.y - start.y,
    });
  } else if (original) {
    previewSelection = resizeSelection(original, mode, pointer);
  }
  drawSelection();
}

function finishInteraction(event) {
  if (!interaction) return;
  if (event && event.pointerId !== pointerId) return;
  const finalSelection = cloneRect(previewSelection);
  if (
    finalSelection &&
    finalSelection.width >= 2 &&
    finalSelection.height >= 2
  ) {
    selection = constrainRect(finalSelection);
  } else if (interaction.mode === "new") {
    selection = null;
  }

  const capturedPointer = pointerId;
  clearInteraction();
  selectionCanvas.classList.remove("dragging");
  selectionCanvas.style.cursor = "crosshair";

  if (
    capturedPointer !== null &&
    selectionCanvas.hasPointerCapture(capturedPointer)
  ) {
    selectionCanvas.releasePointerCapture(capturedPointer);
  }

  drawSelection();
}

function cancelInteraction(event) {
  if (!interaction) return;
  selection = cloneRect(interaction.original);
  const capturedPointer = pointerId;

  clearInteraction();
  selectionCanvas.classList.remove("dragging");
  if (
    capturedPointer !== null &&
    selectionCanvas.hasPointerCapture(capturedPointer)
  ) {
    selectionCanvas.releasePointerCapture(capturedPointer);
  }

  drawSelection();
}

/* ========================================
   POINTER EVENTS
   ======================================== */

selectionCanvas.addEventListener("pointerdown", startInteraction);
selectionCanvas.addEventListener("pointermove", (event) => {
  if (interaction) {
    updateInteraction(event);
  } else {
    updateHoverCursor(event);
  }
});
selectionCanvas.addEventListener("pointerup", finishInteraction);
selectionCanvas.addEventListener("pointercancel", cancelInteraction);
selectionCanvas.addEventListener("lostpointercapture", () => {
  if (interaction) {
    selection = cloneRect(interaction.original);
    clearInteraction();
    drawSelection();
  }
});

/* ========================================
   SELECTION CONTROLS
   ======================================== */

function clearSelection() {
  if (!imageLoaded) return;
  selection = null;
  clearInteraction();
  selectionCanvas.style.cursor = "crosshair";
  drawSelection();
  toast("Selection cleared.");
}

function resetImage() {
  if (!originalImage) return;
  imageContext.clearRect(0, 0, imageCanvas.width, imageCanvas.height);
  imageContext.drawImage(originalImage, 0, 0);
  clearSelection();
  toast("Image reset.");
}

resetButton.addEventListener("click", resetImage);
clearButton.addEventListener("click", clearSelection);

/* ========================================
   CROP AND EXPORT
   ======================================== */

const CROP_BUTTON_HTML = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 3v12m-5-5 5 5 5-5"></path>
    <path d="M5 17v4h14v-4"></path>
  </svg>
  Crop & Download
`;

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function cropImage() {
  if (!selection || !imageLoaded) {
    toast("Create a selection first.", "error");
    return;
  }

  const rect = {
    x: Math.round(selection.x),
    y: Math.round(selection.y),
    width: Math.round(selection.width),
    height: Math.round(selection.height),
  };

  if (rect.width < 1 || rect.height < 1) return;

  // --- UNDO: snapshot current canvas state ---
  try {
    const idata = imageContext.getImageData(
      0,
      0,
      imageCanvas.width,
      imageCanvas.height,
    );
    undoStack.push(idata);
    if (undoStack.length > CROP_UNDO_LIMIT) undoStack.shift();
    redoStack.length = 0; // new action clears redo
    $("undoButton").disabled = false;
    if (typeof window.TrueHide !== "undefined") {
      // ensure the redo button is visible/enabled if the UI has it
      const rb = document.getElementById("redoButton");
      if (rb) { rb.disabled = false; rb.style.display = "inline-block"; }
    }
  } catch (e) {
    console.warn("cropImage undo snapshot failed", e);
  }
  // -------------------------------------------

  const outputCanvas = document.createElement("canvas");
  outputCanvas.width = rect.width;
  outputCanvas.height = rect.height;

  const outputContext = outputCanvas.getContext("2d");
  if (!outputContext) {
    toast("Could not create the output image.", "error");
    return;
  }

  const format = formatSelect.value;

  // JPEG does not support transparency.

  if (format === "image/jpeg") {
    outputContext.fillStyle = "#ffffff";
    outputContext.fillRect(0, 0, rect.width, rect.height);
  }

  outputContext.drawImage(
    imageCanvas,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    0,
    0,
    rect.width,
    rect.height,
  );

  cropButton.disabled = true;
  cropButton.textContent = "Exporting…";

  outputCanvas.toBlob(
    (blob) => {
      cropButton.disabled = false;
      cropButton.innerHTML = CROP_BUTTON_HTML;

      if (!blob) {
        toast("Could not export the image.", "error");
        return;
      }

      // Some browsers may fall back to PNG.

      const actualFormat = blob.type || format;

      const extensions = {
        "image/png": "png",
        "image/jpeg": "jpg",
        "image/webp": "webp",
      };

      const extension = extensions[actualFormat] || "png";

      // Custom filename from the toolbar; defaults to "<name>-cropped".
      // Strip a typed image extension so the dialog's fixed suffix does
      // not produce "photo.png.png".

      const full = filenameInput.value.trim() || `${originalFileName}-cropped`;
      const base = full.replace(/\.(png|jpe?g|webp)$/i, "");

      window.TrueHide.confirmDownload({
        fileName: base,
        extension: `.${extension}`,
        details: [
          {
            label: "Format",
            value:
              extension.toUpperCase() +
              (actualFormat === "image/jpeg" ? " · quality 95%" : ""),
          },
          { label: "Crop size", value: `${rect.width} × ${rect.height}` },
          {
            label: "Source image",
            value: `${imageCanvas.width} × ${imageCanvas.height}`,
          },
          { label: "Size", value: window.TrueHide.formatBytes(blob.size) },
        ],
        note: "The crop is exported from an in-memory copy. Your original file stays untouched.",
        onConfirm: (name) => {
          triggerDownload(blob, name);
          toast(
            `Exported ${rect.width} × ${rect.height} ${extension.toUpperCase()} image.`,
            "success",
          );
        },
      });
    },
    format,
    format === "image/jpeg" ? 0.95 : undefined,
  );
}

cropButton.addEventListener("click", cropImage);

/* ========================================
   UNDO / REDO
   ======================================== */

function undoImage() {
  if (!undoStack.length || !imageLoaded) return;

  const previous = undoStack.pop();

  // Save current state to redo stack
  try {
    const current = imageContext.getImageData(
      0,
      0,
      imageCanvas.width,
      imageCanvas.height,
    );
    redoStack.push(current);
    if (redoStack.length > CROP_UNDO_LIMIT) redoStack.shift();
  } catch (e) {
    console.warn("undoImage redo capture failed", e);
  }

  try {
    imageContext.putImageData(previous, 0, 0);
  } catch (e) {
    console.warn("undoImage putImageData failed", e);
  }

  $("undoButton").disabled = undoStack.length === 0;

  // Enable redo button if there's something to redo
  const rb = $("redoButton");
  if (rb) { rb.disabled = redoStack.length === 0; }

  drawSelection();
  setStatus("Undo applied");
  setControls(true);
}

function redoImage() {
  if (!redoStack.length || !imageLoaded) return;

  const next = redoStack.pop();

  // Save current state to undo stack
  try {
    const current = imageContext.getImageData(
      0,
      0,
      imageCanvas.width,
      imageCanvas.height,
    );
    undoStack.push(current);
    if (undoStack.length > CROP_UNDO_LIMIT) undoStack.shift();
  } catch (e) {
    console.warn("redoImage undo capture failed", e);
  }

  try {
    imageContext.putImageData(next, 0, 0);
  } catch (e) {
    console.warn("redoImage putImageData failed", e);
  }

  $("undoButton").disabled = undoStack.length === 0;

  const rb = $("redoButton");
  if (rb) { rb.disabled = redoStack.length === 0; }

  drawSelection();
  setStatus("Redo applied");
  setControls(true);
}

$("undoButton").addEventListener("click", undoImage);
$("redoButton").addEventListener("click", redoImage);

/* ========================================
   FILE INPUT
   ======================================== */

imageInput.addEventListener("change", () => {
  loadImage(imageInput.files?.[0]);
});

/* ========================================
   KEYBOARD SHORTCUTS
   ======================================== */

document.addEventListener("keydown", (event) => {
  const target = event.target;

  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement
  ) {
    return;
  }

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "o") {
    event.preventDefault();
    imageInput.click();
  }

  if (event.key === "Escape") {
    if (interaction) {
      cancelInteraction();
    } else if (selection) {
      clearSelection();
    }
  }

  if (event.key === "Enter" && selection && !cropButton.disabled) {
    cropImage();
  }

  // Undo: Ctrl+/Cmd+Z
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
    event.preventDefault();
    undoImage();
  }

  // Redo: Ctrl+/Cmd+Shift+Z or Ctrl+/Cmd+Y
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
    event.preventDefault();
    redoImage();
  }
});

/* ========================================
   DRAG AND DROP (shared)
   ======================================== */

window.TrueHide.attachFileDrop({
  // Unknown (empty) MIME types pass through so the load path can decide;
  // known non-image types are still rejected.
  accept: (file) => !file.type || file.type.startsWith("image/"),
  onFile: (file) => loadImage(file),
  rejectMessage: "No supported image found.",
});

/* ========================================
   INITIALIZATION
   ======================================== */

setControls(false);

sourceDimensionsElement.textContent = "—";

updateDimensions();