(() => {
  "use strict";

  const canvas = document.querySelector("#paint-canvas");
  if (!canvas) return;
  const interactionSurface = document.querySelector("#paint-surface") || canvas;
  const paintingStage = canvas.closest(".painting-stage");

  const context = canvas.getContext("2d");
  const paintLayer = document.createElement("canvas");
  const paintContext = paintLayer.getContext("2d");
  const maskLayer = document.createElement("canvas");
  const maskContext = maskLayer.getContext("2d");
  const compositeLayer = document.createElement("canvas");
  const compositeContext = compositeLayer.getContext("2d");
  const galleryMaskScratch = document.createElement("canvas");
  const galleryMaskContext = galleryMaskScratch.getContext("2d", { willReadFrequently: true });
  const stampScratch = document.createElement("canvas");
  const stampContext = stampScratch.getContext("2d", { willReadFrequently: false });
  const sheet = new Image();
  const paletteButtons = [...document.querySelectorAll("[data-color]")];
  const toolButtons = [...document.querySelectorAll("[data-paint-tool]")];
  const palettePhoto = document.querySelector(".palette-photo");
  const galleryInstallation = document.querySelector(".gallery-roth-installation");
  const paletteSampleMarker = document.querySelector(".palette-sample-marker");
  const undoButton = document.querySelector("#undo-paint");
  const status = document.querySelector("#paint-status");
  const paletteColorMap = window.PALETTE_COLOR_MAP;
  const galleryToolCursor = document.createElement("img");
  const GALLERY_CURSOR_SOURCES = Object.freeze({
    pencil: "assets/ui/gallery-pencil-photo.png",
    brush: "assets/ui/gallery-brush-photo.png"
  });

  galleryToolCursor.className = "gallery-tool-cursor is-brush";
  galleryToolCursor.src = GALLERY_CURSOR_SOURCES.brush;
  galleryToolCursor.alt = "";
  galleryToolCursor.setAttribute("aria-hidden", "true");
  galleryToolCursor.draggable = false;
  document.body.appendChild(galleryToolCursor);
  document.documentElement.classList.add("gallery-photo-cursor-ready");

  const STORAGE_KEY = "christopher-roth-portfolio-painting-v2";
  const COLOR_VALUES = [
    "rgb(243, 234, 216)",
    "rgb(239, 71, 111)",
    "rgb(247, 140, 47)",
    "rgb(255, 209, 102)",
    "rgb(121, 194, 103)",
    "rgb(52, 198, 190)",
    "rgb(77, 163, 255)",
    "rgb(155, 110, 232)",
    "rgb(106, 69, 51)",
    "rgb(23, 24, 26)"
  ];

  const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
  const randomBetween = (min, max) => min + Math.random() * (max - min);
  const randomIndex = (length) => Math.floor(Math.random() * length);
  const randomColor = () => COLOR_VALUES[randomIndex(COLOR_VALUES.length)];

  let selectedColor = COLOR_VALUES[0];
  let selectedTool = "brush";
  let randomMode = false;
  let paintingSize = 62;
  let automaticSizePending = true;
  let logicalWidth = 0;
  let logicalHeight = 0;
  let pixelRatio = 1;
  let sheetReady = false;
  let pointerActive = false;
  let dragStarted = false;
  let pointerStart = null;
  let lastPoint = null;
  let activeStrokeColor = selectedColor;
  let keyboardActive = false;
  let keyboardCursor = null;
  let keyboardStrokeColor = null;
  let restoredMode = "";
  let resizeFrame = 0;
  let paletteLookupBytes = null;
  let activePointerId = null;
  let lastPointerClient = null;
  let autoScrollFrame = 0;
  let autoScrollLastTime = 0;
  let hangingPanels = [];
  let pointerUndoState = null;
  let undoBusy = false;
  const undoStack = [];

  const AUTO_SCROLL_EDGE = 88;
  const AUTO_SCROLL_MAX_SPEED = 980;
  const MAX_UNDO_STATES = 14;

  const currentMode = () => document.documentElement.dataset.siteMode || "editorial";
  const storageKey = (mode = currentMode()) => `${STORAGE_KEY}-${mode}`;

  function syncGalleryToolCursorAsset() {
    const cursorTool = selectedTool === "pencil" ? "pencil" : "brush";
    galleryToolCursor.src = GALLERY_CURSOR_SOURCES[cursorTool];
    galleryToolCursor.classList.toggle("is-pencil", cursorTool === "pencil");
    galleryToolCursor.classList.toggle("is-brush", cursorTool === "brush");
  }

  function hideGalleryToolCursor() {
    galleryToolCursor.classList.remove("is-visible", "is-active");
  }

  function updateGalleryToolCursor(event, available) {
    const supportedTool = selectedTool === "pencil" || selectedTool === "brush";
    const supportsPointer = event && event.pointerType !== "touch";
    const visible = currentMode() === "gallery" && supportedTool && supportsPointer && available;
    if (!visible) {
      hideGalleryToolCursor();
      return;
    }

    galleryToolCursor.style.left = `${event.clientX}px`;
    galleryToolCursor.style.top = `${event.clientY}px`;
    galleryToolCursor.classList.add("is-visible");
    galleryToolCursor.classList.toggle("is-active", pointerActive);
  }

  function announce(message) {
    if (status) status.textContent = message;
  }

  function updateUndoButton() {
    if (!undoButton) return;
    undoButton.disabled = undoBusy || undoStack.length === 0;
    undoButton.setAttribute("aria-disabled", String(undoButton.disabled));
  }

  function capturePaintState() {
    if (!paintLayer.width || !paintLayer.height) return null;
    try {
      return paintLayer.toDataURL("image/png");
    } catch {
      return null;
    }
  }

  function commitUndoState(state) {
    if (!state || undoStack[undoStack.length - 1] === state) return;
    undoStack.push(state);
    if (undoStack.length > MAX_UNDO_STATES) undoStack.shift();
    updateUndoButton();
  }

  function pushUndoState() {
    commitUndoState(capturePaintState());
  }

  function undoPainting() {
    if (undoBusy || undoStack.length === 0) return;
    const previousState = undoStack.pop();
    undoBusy = true;
    updateUndoButton();

    const image = new Image();
    image.addEventListener("load", () => {
      paintContext.save();
      paintContext.setTransform(1, 0, 0, 1, 0, 0);
      paintContext.clearRect(0, 0, paintLayer.width, paintLayer.height);
      paintContext.drawImage(image, 0, 0, paintLayer.width, paintLayer.height);
      paintContext.restore();
      undoBusy = false;
      render();
      persistPainting();
      updateUndoButton();
      announce("Previous painting action undone.");
    }, { once: true });
    image.addEventListener("error", () => {
      undoStack.push(previousState);
      undoBusy = false;
      updateUndoButton();
      announce("The previous painting action could not be restored.");
    }, { once: true });
    image.src = previousState;
  }

  function chooseStrokeColor() {
    return randomMode ? randomColor() : selectedColor;
  }

  function setupLayer(layer, layerContext, width, height) {
    layer.width = Math.max(1, Math.round(width * pixelRatio));
    layer.height = Math.max(1, Math.round(height * pixelRatio));
    layerContext.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    layerContext.imageSmoothingEnabled = true;
    layerContext.imageSmoothingQuality = "high";
  }

  function measureNameGeometry(target, width) {
    const compact = width <= 1100;
    const mode = currentMode();
    const pad = clamp(width * 0.022, 10, 32);
    const panels = [];

    const addRow = (word, options) => {
      const letters = [...word];
      const rowWidth = letters.length * options.panelWidth + (letters.length - 1) * options.gap;
      const startX = options.centerX - rowWidth / 2 + options.panelWidth / 2;
      letters.forEach((letter, index) => {
        const angle = (options.angles?.[index % options.angles.length] || 0) * Math.PI / 180;
        panels.push({
          letter,
          group: options.group,
          designIndex: index,
          cx: startX + index * (options.panelWidth + options.gap),
          cy: options.top + options.panelHeight / 2 + (options.offsets?.[index % options.offsets.length] || 0),
          width: options.panelWidth,
          height: options.panelHeight,
          rotation: angle,
          fontSize: options.panelHeight * (options.fontScale || 0.64)
        });
      });
    };

    /* Every smaller layout uses the exact same themed assets as desktop, but the
       name deliberately collapses to a single, generous ROTH signature. */
    if (compact && mode === "editorial") {
      const panelHeight = clamp(width * 0.29, 112, 224);
      const panelWidth = Math.min(width - 20, 980);
      const top = clamp(width * 0.16, 68, 104);
      panels.push({
        letter: "ROTH",
        group: "editorial-compact-signature",
        designIndex: 0,
        cx: width / 2,
        cy: top + panelHeight / 2,
        width: panelWidth,
        height: panelHeight,
        rotation: 0,
        fontSize: panelHeight * 0.96,
        stretchToWidth: true
      });
      const nameBottom = top + panelHeight;
      return {
        compact,
        panels,
        titleX: pad,
        titleTop: nameBottom + 16,
        headlineWidth: width - pad * 2,
        nameBottom,
        contentOffset: pad,
        paintColumnWidth: panelWidth,
        contentTop: nameBottom + 112,
        requiredHeight: Math.max(1680, nameBottom + 1430)
      };
    }

    if (compact) {
      const gap = clamp(width * 0.014, 5, 13);
      const narrowGallery = mode === "gallery" && width <= 430;
      const usableWidth = Math.min(width - (narrowGallery ? 46 : pad * 2), 880);
      const panelWidth = clamp((usableWidth - gap * 3) / 4, 60, 196);
      const panelHeight = mode === "gallery" ? panelWidth * 1.03 : panelWidth * .9;
      const rowWidth = panelWidth * 4 + gap * 3;
      const top = clamp(width * .17, 72, 118);
      addRow("ROTH", {
        group: `${mode}-compact-signature`,
        panelWidth,
        panelHeight,
        gap,
        centerX: width / 2 + (narrowGallery ? 18 : 0),
        top,
        angles: mode === "gallery" ? [-4.4, 2.1, -2.8, 4.2] : mode === "modern" ? [-.5, .35, -.3, .45] : [0],
        offsets: mode === "gallery" ? [7, -4, 5, 0] : [0],
        fontScale: mode === "gallery" ? .88 : .94
      });
      const nameBottom = Math.max(...panels.map((panel) => panel.cy + panel.height / 2));
      return {
        compact,
        panels,
        titleX: pad,
        titleTop: nameBottom + 16,
        headlineWidth: width - pad * 2,
        nameBottom,
        contentOffset: pad,
        paintColumnWidth: rowWidth,
        contentTop: nameBottom + 112,
        requiredHeight: Math.max(1680, nameBottom + 1430)
      };
    }

    if (mode === "editorial") {
      const panelHeight = clamp(width * 0.094, 118, 178);
      panels.push({
        letter: "CHRISTOPHER ROTH",
        group: "editorial-name",
        designIndex: 0,
        cx: width / 2,
        cy: 72 + panelHeight / 2,
        width: width - clamp(width * .035, 42, 64),
        height: panelHeight,
        rotation: 0,
        fontSize: panelHeight * .96,
        stretchToWidth: true
      });
      const nameBottom = 72 + panelHeight;
      return {
        compact,
        panels,
        titleX: 48,
        titleTop: nameBottom + 24,
        headlineWidth: width - 96,
        nameBottom,
        contentOffset: 48,
        paintColumnWidth: width,
        contentTop: nameBottom + 118,
        requiredHeight: Math.max(960, nameBottom + 720)
      };
    }

    if (mode === "modern") {
      const leftRail = clamp(width * 0.198, 300, 350);
      const rightRail = 32;
      const available = Math.max(520, width - leftRail - rightRail);
      const panelWidth = clamp(available / 10.2, 68, 118);
      const panelGap = clamp(panelWidth * -0.12, -14, -8);
      const panelHeight = clamp(panelWidth * 1.27, 112, 150);
      const rowStartX = leftRail + clamp(available * 0.035, 24, 36);
      const christopherWidth = panelWidth * 11 + panelGap * 10;
      addRow("CHRISTOPHER", {
        group: "modern-primary",
        panelWidth,
        panelHeight,
        gap: panelGap,
        centerX: rowStartX + christopherWidth / 2,
        top: 82,
        angles: [0],
        offsets: [0],
        fontScale: 0.94
      });
      const rothWidth = panelWidth * 4 + panelGap * 3;
      addRow("ROTH", {
        group: "modern-secondary",
        panelWidth,
        panelHeight,
        gap: panelGap,
        centerX: rowStartX + rothWidth / 2,
        top: 82 + panelHeight + 8,
        angles: [0],
        offsets: [0],
        fontScale: 0.94
      });
      const nameBottom = Math.max(...panels.map((panel) => panel.cy + panel.height / 2));
      return {
        compact,
        panels,
        titleX: leftRail,
        titleTop: nameBottom + 20,
        headlineWidth: available,
        nameBottom,
        contentOffset: 48,
        paintColumnWidth: width,
        contentTop: nameBottom + 68,
        requiredHeight: Math.max(960, nameBottom + 660)
      };
    }

    /* Gallery is a ROTH signature installation only: no retained vertical name. */
    const railWidth = clamp(width * .19, 284, 330);
    const horizontalX = railWidth + clamp(width * .025, 34, 52);
    const horizontalWidth = width - horizontalX - pad;
    const rothGap = clamp(width * .026, 34, 58);
    const rothPanelWidth = clamp((horizontalWidth - rothGap * 3) / 4, 170, 300);
    const rothPanelHeight = clamp(rothPanelWidth * 1.04, 188, 310);
    const horizontalTop = 116;
    addRow("ROTH", {
      group: "gallery-signature",
      panelWidth: rothPanelWidth,
      panelHeight: rothPanelHeight,
      gap: rothGap,
      centerX: horizontalX + (4 * rothPanelWidth + 3 * rothGap) / 2,
      top: horizontalTop,
      angles: [-4.4, 2.1, -2.8, 4.2],
      offsets: [12, -5, 8, 1],
      fontScale: 0.88
    });
    const rothBottom = Math.max(...panels.map((panel) => panel.cy + panel.height / 2));

    return {
      compact,
      panels,
      titleX: horizontalX,
      titleTop: Math.round(rothBottom + 22),
      headlineWidth: width - horizontalX - pad,
      nameBottom: rothBottom,
      contentOffset: railWidth,
      paintColumnWidth: railWidth,
      contentTop: 438,
      requiredHeight: Math.max(980, rothBottom + 680)
    };
  }

  function updateStageGeometry(width) {
    if (!paintingStage) return;
    const geometry = measureNameGeometry(maskContext, width);
    paintingStage.style.minHeight = `${Math.ceil(geometry.requiredHeight)}px`;
    paintingStage.style.setProperty("--headline-left", `${geometry.titleX}px`);
    paintingStage.style.setProperty("--headline-title-top", `${geometry.titleTop}px`);
    paintingStage.style.setProperty("--headline-width", `${geometry.headlineWidth}px`);
    paintingStage.style.setProperty("--name-end-y", `${Math.ceil(geometry.nameBottom)}px`);
    paintingStage.style.setProperty("--name-content-offset", `${geometry.contentOffset}px`);
    paintingStage.style.setProperty("--paint-column-width", `${geometry.paintColumnWidth}px`);
    paintingStage.style.setProperty("--content-top", `${geometry.contentTop}px`);
  }

  function drawPanelText(target, panel, y, maxWidth = panel.width * 1.08) {
    if (!panel.stretchToWidth) {
      target.fillText(panel.letter, 0, y, maxWidth);
      return;
    }

    const measuredWidth = Math.max(1, target.measureText(panel.letter).width);
    const scaleX = panel.width / measuredWidth;
    target.save();
    target.scale(scaleX, 1);
    target.fillText(panel.letter, 0, y);
    target.restore();
  }

  function drawGalleryInstallationMask(target) {
    if (!galleryInstallation?.complete || !galleryInstallation.naturalWidth || !logicalWidth || !logicalHeight) {
      return false;
    }

    const canvasRect = canvas.getBoundingClientRect();
    const imageRect = galleryInstallation.getBoundingClientRect();
    if (!canvasRect.width || !canvasRect.height || !imageRect.width || !imageRect.height) return false;

    galleryMaskScratch.width = Math.max(1, Math.round(logicalWidth));
    galleryMaskScratch.height = Math.max(1, Math.round(logicalHeight));
    galleryMaskContext.setTransform(1, 0, 0, 1, 0, 0);
    galleryMaskContext.clearRect(0, 0, galleryMaskScratch.width, galleryMaskScratch.height);

    const x = ((imageRect.left - canvasRect.left) / canvasRect.width) * logicalWidth;
    const y = ((imageRect.top - canvasRect.top) / canvasRect.height) * logicalHeight;
    const width = (imageRect.width / canvasRect.width) * logicalWidth;
    const height = (imageRect.height / canvasRect.height) * logicalHeight;
    galleryMaskContext.drawImage(galleryInstallation, x, y, width, height);

    const pixels = galleryMaskContext.getImageData(0, 0, galleryMaskScratch.width, galleryMaskScratch.height);
    const bytes = pixels.data;
    for (let index = 0; index < bytes.length; index += 4) {
      const pixel = index / 4;
      const pixelX = pixel % galleryMaskScratch.width;
      const pixelY = Math.floor(pixel / galleryMaskScratch.width);
      const imageX = (pixelX - x) / width;
      const imageY = (pixelY - y) / height;
      const red = bytes[index];
      const green = bytes[index + 1];
      const blue = bytes[index + 2];
      const alpha = bytes[index + 3];
      const isWithinLetterArtwork = imageY > 0.215
        && imageY < 0.965
        && ((imageX > 0.025 && imageX < 0.278)
          || (imageX > 0.282 && imageX < 0.525)
          || (imageX > 0.535 && imageX < 0.765)
          || (imageX > 0.775 && imageX < 0.998));
      const isBrightCanvas = alpha > 90
        && red > 132
        && green > 112
        && blue > 82
        && red - green < 82
        && green - blue < 72;
      // The canvas blocks have darker, warm-toned lower and side faces. Those
      // pixels are still part of the paintable letters, but the old bright-only
      // threshold dropped the brush as it crossed them. Limit the relaxed test
      // to the body of the installation so the brass hooks and hanging cord do
      // not become paintable along with the letters.
      const isShadedCanvas = imageY > 0.285
        && alpha > 105
        && red > 78
        && green > 58
        && blue > 40
        && red > green
        && green >= blue * 0.88
        && red + green + blue > 195;
      const isCanvasLetter = isWithinLetterArtwork
        && (isBrightCanvas || isShadedCanvas);
      bytes[index] = 255;
      bytes[index + 1] = 255;
      bytes[index + 2] = 255;
      bytes[index + 3] = isCanvasLetter ? 255 : 0;
    }
    galleryMaskContext.putImageData(pixels, 0, 0);
    target.drawImage(galleryMaskScratch, 0, 0, logicalWidth, logicalHeight);
    return true;
  }

  function drawNameMask(target) {
    const geometry = measureNameGeometry(target, logicalWidth);
    hangingPanels = geometry.panels;
    const mode = currentMode();

    if (mode === "gallery" && drawGalleryInstallationMask(target)) return;

    target.save();
    target.fillStyle = "#f3f0e9";
    geometry.panels.forEach((panel) => {
      target.save();
      target.translate(panel.cx, panel.cy);
      target.rotate(panel.rotation);
      target.textAlign = "center";
      target.textBaseline = "middle";
      target.font = mode === "editorial"
        ? `900 ${panel.fontSize}px Impact, Haettenschweiler, Arial Narrow Bold, sans-serif`
        : `950 ${panel.fontSize}px Arial Black, Helvetica Neue, Arial, sans-serif`;
      drawPanelText(target, panel, panel.height * 0.035);
      target.restore();
    });
    target.restore();
  }

  function drawHangingPanelBase(target, panel) {
    const depth = Math.max(4, panel.width * 0.055);
    const wireRise = Math.max(8, panel.height * 0.13);
    const mode = currentMode();
    target.save();
    target.translate(panel.cx, panel.cy);
    target.rotate(panel.rotation);

    if (mode === "editorial") {
      target.textAlign = "center";
      target.textBaseline = "middle";
      target.font = `900 ${panel.fontSize}px Impact, Haettenschweiler, Arial Narrow Bold, sans-serif`;
      target.fillStyle = "#f7f7f5";
      target.shadowColor = "rgba(255,255,255,.12)";
      target.shadowBlur = 5;
      drawPanelText(target, panel, panel.height * 0.035);
      target.restore();
      return;
    }

    if (mode === "modern") {
      target.textAlign = "center";
      target.textBaseline = "middle";
      target.font = `950 ${panel.fontSize}px Arial Black, Helvetica Neue, Arial, sans-serif`;
      target.save();
      target.translate(Math.max(2, panel.width * .025), Math.max(3, panel.width * .035));
      target.fillStyle = "rgba(28, 24, 38, .72)";
      target.fillText(panel.letter, 0, panel.height * 0.035, panel.width * 1.08);
      target.restore();
      target.fillStyle = "#f4f2ee";
      target.shadowColor = "rgba(145, 91, 255, .24)";
      target.shadowBlur = Math.max(9, panel.width * 0.08);
      target.fillText(panel.letter, 0, panel.height * 0.035, panel.width * 1.08);
      target.shadowColor = "transparent";

      target.globalCompositeOperation = "source-atop";
      const design = panel.group === "modern-secondary"
        ? panel.designIndex + 11
        : panel.designIndex;
      const halfWidth = panel.width / 2;
      const halfHeight = panel.height / 2;
      const neon = target.createLinearGradient(-panel.width / 2, panel.height / 2, panel.width / 2, -panel.height / 2);
      neon.addColorStop(0, "#7347ff");
      neon.addColorStop(0.5, "#d739d4");
      neon.addColorStop(1, "#ff8f54");

      const drawDiagonalStripes = (direction = 1) => {
        target.strokeStyle = "#17171d";
        target.lineWidth = Math.max(2.5, panel.width * .04);
        for (let x = -panel.width * 1.4; x < panel.width * 1.4; x += panel.width * .135) {
          target.beginPath();
          target.moveTo(x, halfHeight * direction);
          target.lineTo(x + panel.width * .78 * direction, -halfHeight * direction);
          target.stroke();
        }
      };

      const drawGrid = () => {
        target.strokeStyle = "rgba(18,18,24,.94)";
        target.lineWidth = Math.max(1.25, panel.width * .017);
        const grid = Math.max(8, panel.width * .115);
        for (let p = -panel.width; p <= panel.width; p += grid) {
          target.beginPath(); target.moveTo(p, -panel.height); target.lineTo(p, panel.height); target.stroke();
        }
        for (let p = -panel.height; p <= panel.height; p += grid) {
          target.beginPath(); target.moveTo(-panel.width, p); target.lineTo(panel.width, p); target.stroke();
        }
      };

      if (design === 0) {
        target.fillStyle = neon;
        target.fillRect(-halfWidth, panel.height * .12, panel.width, panel.height * .42);
        target.strokeStyle = "rgba(32, 20, 52, .96)";
        target.lineWidth = Math.max(2, panel.width * .03);
        for (let radius = panel.width * .22; radius <= panel.width * .5; radius += panel.width * .09) {
          target.beginPath();
          target.arc(-panel.width * .34, panel.height * .22, radius, Math.PI * 1.02, Math.PI * 1.9);
          target.stroke();
        }
      } else if (design === 1) {
        drawDiagonalStripes(1);
      } else if (design === 2) {
        target.fillStyle = neon;
        target.beginPath();
        target.moveTo(-halfWidth, halfHeight);
        target.lineTo(halfWidth, -halfHeight * .66);
        target.lineTo(halfWidth, halfHeight);
        target.closePath();
        target.fill();
      } else if (design === 3) {
        target.strokeStyle = "rgba(20,20,26,.95)";
        target.lineWidth = Math.max(2, panel.width * .028);
        for (let x = -halfWidth; x <= halfWidth; x += panel.width * .095) {
          target.beginPath();
          target.moveTo(x, -halfHeight);
          target.lineTo(x, halfHeight);
          target.stroke();
        }
      } else if (design === 4) {
        target.fillStyle = neon;
        target.beginPath();
        target.moveTo(-halfWidth, halfHeight * .38);
        target.lineTo(halfWidth, -halfHeight * .72);
        target.lineTo(halfWidth, halfHeight);
        target.lineTo(-halfWidth, halfHeight);
        target.closePath();
        target.fill();
      } else if (design === 5) {
        const metal = target.createLinearGradient(0, -halfHeight, 0, halfHeight);
        metal.addColorStop(0, "#f4f2ee");
        metal.addColorStop(.48, "#a7a3af");
        metal.addColorStop(.7, "#f2eff2");
        metal.addColorStop(1, "#6d6875");
        target.fillStyle = metal;
        target.fillRect(-halfWidth, -panel.height * .1, panel.width, panel.height * .64);
      } else if (design === 6) {
        const orb = target.createRadialGradient(0, 0, 2, 0, 0, panel.width * .55);
        orb.addColorStop(0, "#ffb056");
        orb.addColorStop(.52, "#f037c5");
        orb.addColorStop(1, "#7452ff");
        target.fillStyle = orb;
        target.beginPath();
        target.arc(0, 0, panel.width * .46, 0, Math.PI * 2);
        target.fill();
      } else if (design === 7 || design === 14) {
        drawGrid();
      } else if (design === 8) {
        const split = target.createLinearGradient(-halfWidth, 0, halfWidth, 0);
        split.addColorStop(0, "#ece9e8");
        split.addColorStop(.5, "#b7b1bd");
        split.addColorStop(.52, "#f3f1ef");
        split.addColorStop(1, "#8e78d8");
        target.fillStyle = split;
        target.fillRect(-halfWidth, -halfHeight, panel.width, panel.height);
      } else if (design === 9) {
        target.strokeStyle = "#17171d";
        target.lineWidth = Math.max(3, panel.height * .035);
        for (let y = -halfHeight; y <= halfHeight; y += panel.height * .105) {
          target.beginPath(); target.moveTo(-halfWidth, y); target.lineTo(halfWidth, y); target.stroke();
        }
      } else if (design === 10 || design === 11) {
        target.fillStyle = neon;
        target.beginPath();
        target.moveTo(-halfWidth, halfHeight);
        target.lineTo(-halfWidth, -halfHeight * .15);
        target.lineTo(halfWidth, halfHeight * .7);
        target.lineTo(halfWidth, halfHeight);
        target.closePath();
        target.fill();
      } else if (design === 12) {
        drawDiagonalStripes(-1);
      } else if (design === 13) {
        const silver = target.createLinearGradient(0, -halfHeight, 0, halfHeight);
        silver.addColorStop(0, "#f4f3f1");
        silver.addColorStop(.46, "#777481");
        silver.addColorStop(.56, "#e7e5e4");
        silver.addColorStop(1, "#9d99a5");
        target.fillStyle = silver;
        target.fillRect(-halfWidth, -halfHeight, panel.width, panel.height);
      }
      target.globalCompositeOperation = "source-over";
      target.restore();
      return;
    }

    target.strokeStyle = "rgba(206, 174, 124, 0.86)";
    target.lineWidth = Math.max(1, panel.width * 0.009);
    target.beginPath();
    target.moveTo(-panel.width * 0.28, -panel.height * 0.31);
    target.lineTo(0, -panel.height / 2 - wireRise);
    target.lineTo(panel.width * 0.28, -panel.height * 0.31);
    target.stroke();
    target.fillStyle = "#b89c6d";
    target.beginPath();
    target.arc(0, -panel.height / 2 - wireRise, Math.max(2, panel.width * 0.018), 0, Math.PI * 2);
    target.fill();

    target.textAlign = "center";
    target.textBaseline = "middle";
    target.font = `950 ${panel.fontSize}px Arial Black, Helvetica Neue, Arial, sans-serif`;
    target.save();
    target.translate(depth * 1.15, depth * 1.45);
    target.fillStyle = "#665446";
    target.shadowColor = "rgba(0,0,0,.7)";
    target.shadowBlur = Math.max(12, panel.width * .12);
    target.fillText(panel.letter, 0, panel.height * .035, panel.width * 1.08);
    target.restore();

    const face = target.createLinearGradient(-panel.width / 2, -panel.height / 2, panel.width / 2, panel.height / 2);
    face.addColorStop(0, "#fbf7ee");
    face.addColorStop(.52, "#e9e1d4");
    face.addColorStop(1, "#cfc5b5");
    target.fillStyle = face;
    target.fillText(panel.letter, 0, panel.height * .035, panel.width * 1.08);

    target.globalCompositeOperation = "source-atop";
    target.globalAlpha = .16;
    target.strokeStyle = "#746b5d";
    target.lineWidth = Math.max(.7, panel.width * .004);
    const weave = Math.max(5, panel.height / 16);
    for (let y = -panel.height / 2; y < panel.height / 2; y += weave) {
      target.beginPath();
      target.moveTo(-panel.width / 2, y);
      target.lineTo(panel.width / 2, y + 1);
      target.stroke();
    }
    target.globalAlpha = 1;
    target.globalCompositeOperation = "source-over";
    target.restore();
  }

  function drawHangingPanelDetails(target, panel) {
    const mode = currentMode();
    target.save();
    target.translate(panel.cx, panel.cy);
    target.rotate(panel.rotation);

    if (mode === "editorial") {
      target.restore();
      return;
    }

    if (mode === "modern") {
      target.restore();
      return;
    }

    target.textAlign = "center";
    target.textBaseline = "middle";
    target.font = `950 ${panel.fontSize}px Arial Black, Helvetica Neue, Arial, sans-serif`;
    target.strokeStyle = "rgba(91,75,60,.58)";
    target.lineWidth = Math.max(1, panel.width * .007);
    target.strokeText(panel.letter, 0, panel.height * .035, panel.width * 1.08);
    target.restore();
  }

  function isPaintablePoint(point) {
    if (maskLayer.width && maskLayer.height) {
      try {
        const x = clamp(Math.floor(point.x * pixelRatio), 0, maskLayer.width - 1);
        const y = clamp(Math.floor(point.y * pixelRatio), 0, maskLayer.height - 1);
        return maskContext.getImageData(x, y, 1, 1).data[3] > 18;
      } catch {
        // Fall back to the letter bounds if pixel sampling is unavailable.
      }
    }
    return hangingPanels.some((panel) => {
      const dx = point.x - panel.cx;
      const dy = point.y - panel.cy;
      const cos = Math.cos(panel.rotation);
      const sin = Math.sin(panel.rotation);
      const localX = dx * cos + dy * sin;
      const localY = -dx * sin + dy * cos;
      return Math.abs(localX) <= panel.width / 2 && Math.abs(localY) <= panel.height / 2;
    });
  }

  function updatePaintbrushCursor(point, event = null) {
    const available = Boolean(point && isPaintablePoint(point));
    interactionSurface.classList.toggle("is-paintable", available);
    updateGalleryToolCursor(event, available);
    return available;
  }

  function rebuildMask() {
    maskContext.clearRect(0, 0, logicalWidth, logicalHeight);
    drawNameMask(maskContext);
  }

  function rebuildComposite() {
    compositeContext.setTransform(1, 0, 0, 1, 0, 0);
    compositeContext.clearRect(0, 0, compositeLayer.width, compositeLayer.height);
    compositeContext.globalCompositeOperation = "source-over";
    compositeContext.drawImage(paintLayer, 0, 0);
    compositeContext.globalCompositeOperation = "destination-in";
    compositeContext.drawImage(maskLayer, 0, 0);
    compositeContext.globalCompositeOperation = "source-over";
  }

  function drawComposition(target, includeKeyboardCursor = true) {
    target.save();
    target.clearRect(0, 0, logicalWidth, logicalHeight);

    const galleryUsesPhotorealBase = currentMode() === "gallery"
      && Boolean(galleryInstallation?.complete && galleryInstallation.naturalWidth);

    if (!galleryUsesPhotorealBase) {
      hangingPanels.forEach((panel) => drawHangingPanelBase(target, panel));
    }

    rebuildComposite();
    target.drawImage(compositeLayer, 0, 0, logicalWidth, logicalHeight);
    if (!galleryUsesPhotorealBase) {
      hangingPanels.forEach((panel) => drawHangingPanelDetails(target, panel));
    }

    if (includeKeyboardCursor && keyboardActive && keyboardCursor) {
      const radius = Math.max(10, paintingSize * 0.16);
      target.strokeStyle = "#ffd166";
      target.lineWidth = 2;
      target.beginPath();
      target.arc(keyboardCursor.x, keyboardCursor.y, radius, 0, Math.PI * 2);
      target.moveTo(keyboardCursor.x - radius - 5, keyboardCursor.y);
      target.lineTo(keyboardCursor.x + radius + 5, keyboardCursor.y);
      target.moveTo(keyboardCursor.x, keyboardCursor.y - radius - 5);
      target.lineTo(keyboardCursor.x, keyboardCursor.y + radius + 5);
      target.stroke();
    }
    target.restore();
  }

  function render() {
    if (!logicalWidth || !logicalHeight) return;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    drawComposition(context, true);
  }

  function restoreFromSession(force = false) {
    const mode = currentMode();
    if (!force && restoredMode === mode) return;
    restoredMode = mode;

    let saved;
    try {
      saved = JSON.parse(sessionStorage.getItem(storageKey(mode)) || "null");
    } catch {
      saved = null;
    }

    if (!saved?.data) return;

    const image = new Image();
    image.addEventListener("load", () => {
      paintContext.save();
      paintContext.setTransform(1, 0, 0, 1, 0, 0);
      paintContext.clearRect(0, 0, paintLayer.width, paintLayer.height);
      paintContext.drawImage(image, 0, 0, paintLayer.width, paintLayer.height);
      paintContext.restore();
      render();
      announce("Your painting from this session has been restored.");
    }, { once: true });
    image.src = saved.data;
  }

  function resizeCanvas() {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      const initialRect = canvas.getBoundingClientRect();
      const nextWidth = Math.max(300, Math.round(initialRect.width));
      updateStageGeometry(nextWidth);
      const resizedRect = canvas.getBoundingClientRect();
      const nextHeight = Math.max(400, Math.round(resizedRect.height));
      if (nextWidth === logicalWidth && nextHeight === logicalHeight) return;

      const previousPaint = document.createElement("canvas");
      previousPaint.width = paintLayer.width;
      previousPaint.height = paintLayer.height;
      if (paintLayer.width && paintLayer.height) {
        previousPaint.getContext("2d").drawImage(paintLayer, 0, 0);
      }

      logicalWidth = nextWidth;
      logicalHeight = nextHeight;
      pixelRatio = logicalHeight > 1600 ? 1 : clamp(window.devicePixelRatio || 1, 1, 2);
      if (automaticSizePending) {
        paintingSize = clamp(logicalWidth * 0.052, 44, 78);
        automaticSizePending = false;
      }

      canvas.width = Math.round(logicalWidth * pixelRatio);
      canvas.height = Math.round(logicalHeight * pixelRatio);
      setupLayer(paintLayer, paintContext, logicalWidth, logicalHeight);
      setupLayer(maskLayer, maskContext, logicalWidth, logicalHeight);
      setupLayer(compositeLayer, compositeContext, logicalWidth, logicalHeight);

      if (previousPaint.width && previousPaint.height) {
        paintContext.save();
        paintContext.setTransform(1, 0, 0, 1, 0, 0);
        paintContext.drawImage(previousPaint, 0, 0, previousPaint.width, previousPaint.height, 0, 0, paintLayer.width, paintLayer.height);
        paintContext.restore();
      }

      rebuildMask();
      keyboardCursor = keyboardCursor
        ? { x: clamp(keyboardCursor.x, 0, logicalWidth), y: clamp(keyboardCursor.y, 0, logicalHeight) }
        : hangingPanels.length
          ? {
              x: hangingPanels[0].cx + hangingPanels[0].width * 0.24,
              y: hangingPanels[0].cy - hangingPanels[0].height * 0.24
            }
          : { x: logicalWidth * 0.5, y: logicalHeight * 0.5 };
      render();
      restoreFromSession();
    });
  }

  function prepareTintedSprite(spriteIndex, color) {
    const columns = 5;
    const rows = 4;
    const column = spriteIndex % columns;
    const row = Math.floor(spriteIndex / columns);
    const sourceX = Math.round((column * sheet.naturalWidth) / columns);
    const sourceY = Math.round((row * sheet.naturalHeight) / rows);
    const sourceX2 = Math.round(((column + 1) * sheet.naturalWidth) / columns);
    const sourceY2 = Math.round(((row + 1) * sheet.naturalHeight) / rows);
    const sourceWidth = sourceX2 - sourceX;
    const sourceHeight = sourceY2 - sourceY;

    stampScratch.width = sourceWidth;
    stampScratch.height = sourceHeight;
    stampContext.setTransform(1, 0, 0, 1, 0, 0);
    stampContext.clearRect(0, 0, sourceWidth, sourceHeight);
    stampContext.globalCompositeOperation = "source-over";
    stampContext.drawImage(sheet, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, sourceWidth, sourceHeight);
    stampContext.globalCompositeOperation = "source-in";
    stampContext.fillStyle = color;
    stampContext.fillRect(0, 0, sourceWidth, sourceHeight);
    stampContext.globalCompositeOperation = "source-over";
  }

  function stamp(spriteIndex, point, color, options = {}) {
    if (!sheetReady) {
      announce("Painting textures are still loading.");
      return;
    }

    prepareTintedSprite(spriteIndex, color);
    const isBrush = spriteIndex >= 10;
    const randomScale = options.scale ?? randomBetween(0.84, 1.16);
    const baseSize = paintingSize * randomScale;
    const width = isBrush ? baseSize * 2.25 : baseSize * 1.65;
    const height = isBrush ? baseSize * 0.72 : baseSize * 1.38;
    const rotation = options.rotation ?? randomBetween(-0.32, 0.32);

    paintContext.save();
    paintContext.translate(point.x, point.y);
    paintContext.rotate(rotation);
    paintContext.globalAlpha = randomBetween(0.82, 1);
    paintContext.drawImage(stampScratch, -width / 2, -height / 2, width, height);
    paintContext.restore();
    if (options.render !== false) render();
  }

  function placeSplatter(point) {
    const spriteIndex = randomIndex(10);
    const color = randomMode ? randomColor() : selectedColor;
    stamp(spriteIndex, point, color, {
      rotation: randomBetween(-Math.PI, Math.PI),
      scale: randomBetween(0.82, 1.2)
    });
  }

  function placeBrushStamp(point, color, rotation = 0, renderAfter = true) {
    const spriteIndex = 10 + randomIndex(10);
    stamp(spriteIndex, point, color, {
      rotation: rotation + randomBetween(-0.16, 0.16),
      scale: randomBetween(0.82, 1.13),
      render: renderAfter
    });
  }

  function paintBrushSegment(from, to, color) {
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const spacing = Math.max(5, paintingSize * 0.2);
    const steps = Math.max(1, Math.ceil(distance / spacing));
    const direction = Math.atan2(to.y - from.y, to.x - from.x);

    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      placeBrushStamp({
        x: from.x + (to.x - from.x) * t,
        y: from.y + (to.y - from.y) * t
      }, color, direction, false);
    }
    render();
  }

  function paintPencilSegment(from, to, color) {
    paintContext.save();
    paintContext.strokeStyle = color;
    paintContext.fillStyle = color;
    paintContext.lineCap = "round";
    paintContext.lineJoin = "round";
    paintContext.lineWidth = Math.max(2.5, paintingSize * 0.075);
    paintContext.globalAlpha = 0.94;
    paintContext.beginPath();
    paintContext.moveTo(from.x, from.y);
    paintContext.lineTo(to.x, to.y);
    paintContext.stroke();
    if (from.x === to.x && from.y === to.y) {
      paintContext.beginPath();
      paintContext.arc(from.x, from.y, paintContext.lineWidth / 2, 0, Math.PI * 2);
      paintContext.fill();
    }
    paintContext.restore();
    render();
  }

  function placeShape(point, color, renderAfter = true) {
    const size = Math.max(12, paintingSize * randomBetween(0.24, 0.42));
    const shape = randomIndex(3);
    paintContext.save();
    paintContext.translate(point.x, point.y);
    paintContext.rotate(randomBetween(-0.65, 0.65));
    paintContext.fillStyle = color;
    paintContext.globalAlpha = randomBetween(0.76, 0.94);
    paintContext.beginPath();
    if (shape === 0) {
      paintContext.arc(0, 0, size * 0.5, 0, Math.PI * 2);
    } else if (shape === 1) {
      paintContext.rect(-size * 0.5, -size * 0.5, size, size);
    } else {
      paintContext.moveTo(0, -size * 0.58);
      paintContext.lineTo(size * 0.58, size * 0.46);
      paintContext.lineTo(-size * 0.58, size * 0.46);
      paintContext.closePath();
    }
    paintContext.fill();
    paintContext.restore();
    if (renderAfter) render();
  }

  function placePattern(point, color, renderAfter = true) {
    const size = Math.max(18, paintingSize * randomBetween(0.34, 0.54));
    const motif = randomIndex(3);
    paintContext.save();
    paintContext.translate(point.x, point.y);
    paintContext.rotate(randomBetween(-0.45, 0.45));
    paintContext.strokeStyle = color;
    paintContext.fillStyle = color;
    paintContext.lineWidth = Math.max(2, size * 0.1);
    paintContext.globalAlpha = randomBetween(0.72, 0.92);
    if (motif === 0) {
      for (let offset = -2; offset <= 2; offset += 1) {
        paintContext.beginPath();
        paintContext.moveTo(-size * 0.55, offset * size * 0.2);
        paintContext.lineTo(size * 0.55, offset * size * 0.2);
        paintContext.stroke();
      }
    } else if (motif === 1) {
      for (let ring = 1; ring <= 3; ring += 1) {
        paintContext.beginPath();
        paintContext.arc(0, 0, size * 0.16 * ring, 0, Math.PI * 2);
        paintContext.stroke();
      }
    } else {
      const dot = Math.max(2.5, size * 0.08);
      for (let row = -1; row <= 1; row += 1) {
        for (let column = -1; column <= 1; column += 1) {
          paintContext.beginPath();
          paintContext.arc(column * size * 0.3, row * size * 0.3, dot, 0, Math.PI * 2);
          paintContext.fill();
        }
      }
    }
    paintContext.restore();
    if (renderAfter) render();
  }

  function paintShapeSegment(from, to, color) {
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const spacing = Math.max(12, paintingSize * 0.48);
    const steps = Math.max(1, Math.ceil(distance / spacing));
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      placeShape({
        x: from.x + (to.x - from.x) * t,
        y: from.y + (to.y - from.y) * t
      }, color, false);
    }
    render();
  }

  function paintPatternSegment(from, to, color) {
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const spacing = Math.max(18, paintingSize * 0.7);
    const steps = Math.max(1, Math.ceil(distance / spacing));
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      placePattern({
        x: from.x + (to.x - from.x) * t,
        y: from.y + (to.y - from.y) * t
      }, color, false);
    }
    render();
  }

  function paintSegment(from, to, color) {
    if (selectedTool === "pencil") paintPencilSegment(from, to, color);
    else if (selectedTool === "line") paintPencilSegment(from, to, color);
    else if (selectedTool === "shape") paintShapeSegment(from, to, color);
    else if (selectedTool === "pattern") paintPatternSegment(from, to, color);
    else paintBrushSegment(from, to, color);
  }

  function pointFromPointer(event) {
    return pointFromClient(event.clientX, event.clientY);
  }

  function pointFromClient(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: clamp(((clientX - rect.left) / rect.width) * logicalWidth, 0, logicalWidth),
      y: clamp(((clientY - rect.top) / rect.height) * logicalHeight, 0, logicalHeight)
    };
  }

  function autoScrollVelocity(clientY) {
    const edge = Math.min(AUTO_SCROLL_EDGE, window.innerHeight * 0.24);
    if (clientY < edge) {
      const intensity = clamp((edge - clientY) / edge, 0, 1);
      return -AUTO_SCROLL_MAX_SPEED * intensity * intensity;
    }
    if (clientY > window.innerHeight - edge) {
      const intensity = clamp((clientY - (window.innerHeight - edge)) / edge, 0, 1);
      return AUTO_SCROLL_MAX_SPEED * intensity * intensity;
    }
    return 0;
  }

  function stopAutoScroll() {
    if (autoScrollFrame) cancelAnimationFrame(autoScrollFrame);
    autoScrollFrame = 0;
    autoScrollLastTime = 0;
  }

  function continueStrokeAtClientPosition() {
    if (!pointerActive || !dragStarted || !lastPointerClient || !lastPoint) return;
    const point = pointFromClient(lastPointerClient.x, lastPointerClient.y);
    if (Math.hypot(point.x - lastPoint.x, point.y - lastPoint.y) < 0.5) return;
    if (selectedTool !== "line") paintSegment(lastPoint, point, activeStrokeColor);
    lastPoint = point;
    keyboardCursor = point;
  }

  function autoScrollTick(timestamp) {
    autoScrollFrame = 0;
    if (!pointerActive || !dragStarted || !lastPointerClient) return;

    const velocity = autoScrollVelocity(lastPointerClient.y);
    if (!velocity) {
      autoScrollLastTime = 0;
      return;
    }

    const elapsed = autoScrollLastTime ? Math.min((timestamp - autoScrollLastTime) / 1000, 0.05) : 1 / 60;
    autoScrollLastTime = timestamp;
    const beforeScroll = window.scrollY;
    window.scrollBy(0, velocity * elapsed);
    if (window.scrollY !== beforeScroll) continueStrokeAtClientPosition();

    const atTop = window.scrollY <= 0 && velocity < 0;
    const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1 && velocity > 0;
    if (!atTop && !atBottom && pointerActive) autoScrollFrame = requestAnimationFrame(autoScrollTick);
  }

  function updateAutoScroll() {
    if (!pointerActive || !dragStarted || !lastPointerClient || !autoScrollVelocity(lastPointerClient.y)) {
      stopAutoScroll();
      return;
    }
    if (!autoScrollFrame) autoScrollFrame = requestAnimationFrame(autoScrollTick);
  }

  function persistPainting(mode = currentMode()) {
    try {
      sessionStorage.setItem(storageKey(mode), JSON.stringify({
        width: logicalWidth,
        height: logicalHeight,
        data: paintLayer.toDataURL("image/png")
      }));
    } catch {
      announce("The painting is visible, but this browser could not preserve it for navigation.");
    }
  }

  function setColor(nextColor, announceChange = true, colorLabel = "") {
    randomMode = nextColor === "random";
    if (!randomMode) selectedColor = nextColor;
    paletteSampleMarker?.classList.toggle("is-random", randomMode);

    paletteButtons.forEach((button) => {
      const active = button.dataset.color === nextColor;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });

    if (announceChange) {
      const activeButton = paletteButtons.find((button) => button.dataset.color === nextColor);
      announce(`${colorLabel || activeButton?.getAttribute("aria-label") || "Paint color"} selected.`);
    }

    window.dispatchEvent(new CustomEvent("portfolio:colorchange", {
      detail: { color: nextColor, label: colorLabel }
    }));
  }

  function preparePaletteLookup() {
    if (paletteLookupBytes) return true;
    if (!paletteColorMap?.data || !paletteColorMap.width || !paletteColorMap.height) return false;

    try {
      const binary = atob(paletteColorMap.data);
      paletteLookupBytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
      return paletteLookupBytes.length === paletteColorMap.width * paletteColorMap.height * 3;
    } catch (error) {
      console.error("The packaged palette color lookup could not be decoded.", error);
      paletteLookupBytes = null;
      return false;
    }
  }

  const PALETTE_OUTLINE = [
    [0.04, 0.55], [0.06, 0.38], [0.12, 0.22], [0.24, 0.11],
    [0.39, 0.04], [0.62, 0.04], [0.80, 0.09], [0.92, 0.20],
    [0.97, 0.35], [0.94, 0.51], [0.89, 0.68], [0.78, 0.84],
    [0.63, 0.94], [0.43, 0.97], [0.25, 0.91], [0.12, 0.79]
  ];

  function pointInPolygon(x, y, polygon) {
    let inside = false;
    for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
      const [currentX, currentY] = polygon[index];
      const [previousX, previousY] = polygon[previous];
      const crosses = (currentY > y) !== (previousY > y)
        && x < ((previousX - currentX) * (y - currentY)) / (previousY - currentY) + currentX;
      if (crosses) inside = !inside;
    }
    return inside;
  }

  function isPaletteSurface(normalizedX, normalizedY) {
    if (!pointInPolygon(normalizedX, normalizedY, PALETTE_OUTLINE)) return false;
    const holeX = (normalizedX - 0.714) / 0.073;
    const holeY = (normalizedY - 0.616) / 0.087;
    return holeX * holeX + holeY * holeY > 1;
  }

  function lookupPaletteColor(normalizedX, normalizedY) {
    if (!preparePaletteLookup()) return null;
    const mapX = clamp(Math.floor(normalizedX * paletteColorMap.width), 0, paletteColorMap.width - 1);
    const mapY = clamp(Math.floor(normalizedY * paletteColorMap.height), 0, paletteColorMap.height - 1);
    const offset = (mapY * paletteColorMap.width + mapX) * 3;
    return [paletteLookupBytes[offset], paletteLookupBytes[offset + 1], paletteLookupBytes[offset + 2]];
  }

  function palettePointFromPointer(clientX, clientY) {
    const board = palettePhoto.closest(".palette-board");
    const rect = board.getBoundingClientRect();
    const width = palettePhoto.clientWidth;
    const height = palettePhoto.clientHeight;
    const matrixValue = getComputedStyle(board).transform;
    const transform = matrixValue === "none" ? new DOMMatrix() : new DOMMatrix(matrixValue);
    const inverse = transform.inverse();
    const centeredPoint = new DOMPoint(clientX - (rect.left + rect.width / 2), clientY - (rect.top + rect.height / 2));
    const localPoint = centeredPoint.matrixTransform(inverse);
    return { x: localPoint.x + width / 2, y: localPoint.y + height / 2 };
  }

  function samplePaletteAt(localX, localY) {
    if (!preparePaletteLookup()) {
      announce("The packaged palette color data could not be read; the active color was not changed.");
      return;
    }

    const boxWidth = palettePhoto.clientWidth;
    const boxHeight = palettePhoto.clientHeight;
    const naturalWidth = palettePhoto.naturalWidth || Number(palettePhoto.getAttribute("width")) || 1536;
    const naturalHeight = palettePhoto.naturalHeight || Number(palettePhoto.getAttribute("height")) || 1024;
    const scale = Math.min(boxWidth / naturalWidth, boxHeight / naturalHeight);
    const renderedWidth = naturalWidth * scale;
    const renderedHeight = naturalHeight * scale;
    const insetX = (boxWidth - renderedWidth) / 2;
    const insetY = (boxHeight - renderedHeight) / 2;

    if (localX < insetX || localY < insetY || localX > insetX + renderedWidth || localY > insetY + renderedHeight) {
      announce("Click a painted area of the palette to choose a color.");
      return;
    }

    const normalizedX = (localX - insetX) / renderedWidth;
    const normalizedY = (localY - insetY) / renderedHeight;
    if (!isPaletteSurface(normalizedX, normalizedY)) {
      announce("Click directly on the painted wooden palette to choose a color.");
      return;
    }

    const sampled = lookupPaletteColor(normalizedX, normalizedY);
    if (!sampled) {
      announce("That palette location could not be sampled; the active color was not changed.");
      return;
    }
    const [red, green, blue] = sampled;

    const sampledColor = `rgb(${red}, ${green}, ${blue})`;
    setColor(sampledColor, true, `RGB ${red}, ${green}, ${blue}`);

    if (paletteSampleMarker) {
      paletteSampleMarker.style.left = `${(localX / boxWidth) * 100}%`;
      paletteSampleMarker.style.top = `${(localY / boxHeight) * 100}%`;
      paletteSampleMarker.style.backgroundColor = sampledColor;
      paletteSampleMarker.classList.add("is-visible");
    }
  }

  function samplePaletteColor(event) {
    const point = palettePointFromPointer(event.clientX, event.clientY);
    samplePaletteAt(point.x, point.y);
  }

  function updateSize(nextSize, announceChange = false) {
    paintingSize = clamp(Number(nextSize), 28, 132);
    automaticSizePending = false;
    if (announceChange) announce(`Painting size ${Math.round(paintingSize)}.`);
    render();
  }

  function clearPainting() {
    pushUndoState();
    paintContext.clearRect(0, 0, logicalWidth, logicalHeight);
    try {
      sessionStorage.removeItem(storageKey());
    } catch {
      // The visual reset still succeeds when storage is unavailable.
    }
    render();
    announce("Painting reset.");
  }

  function moveKeyboardCursor(dx, dy, shouldPaint) {
    const step = Math.max(7, paintingSize * 0.22);
    const previous = { ...keyboardCursor };
    keyboardCursor.x = clamp(keyboardCursor.x + dx * step, 0, logicalWidth);
    keyboardCursor.y = clamp(keyboardCursor.y + dy * step, 0, logicalHeight);

    if (shouldPaint) {
      if (!keyboardStrokeColor) {
        pushUndoState();
        keyboardStrokeColor = chooseStrokeColor();
      }
      paintSegment(previous, keyboardCursor, keyboardStrokeColor);
      persistPainting();
    } else {
      keyboardStrokeColor = null;
      render();
    }
    ensureKeyboardCursorVisible();
  }

  function ensureKeyboardCursorVisible() {
    if (!keyboardCursor || !logicalHeight) return;
    const rect = canvas.getBoundingClientRect();
    const viewportY = rect.top + (keyboardCursor.y / logicalHeight) * rect.height;
    const margin = Math.min(96, window.innerHeight * 0.22);
    let scrollAmount = 0;
    if (viewportY > window.innerHeight - margin) scrollAmount = viewportY - (window.innerHeight - margin);
    if (viewportY < margin) scrollAmount = viewportY - margin;
    if (Math.abs(scrollAmount) > 1) {
      window.scrollBy({ top: scrollAmount, left: 0, behavior: "smooth" });
    }
  }

  interactionSurface.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    const point = pointFromPointer(event);
    if (!updatePaintbrushCursor(point, event)) {
      announce("Move the paintbrush over one of the hanging letter canvases.");
      return;
    }
    event.preventDefault();
    keyboardCursor = point;
    pointerActive = true;
    interactionSurface.classList.add("is-painting");
    galleryToolCursor.classList.add("is-active");
    pointerUndoState = capturePaintState();
    dragStarted = false;
    pointerStart = point;
    lastPoint = point;
    activePointerId = event.pointerId;
    lastPointerClient = { x: event.clientX, y: event.clientY };
    activeStrokeColor = chooseStrokeColor();
    interactionSurface.setPointerCapture(event.pointerId);
  });

  interactionSurface.addEventListener("pointermove", (event) => {
    const point = pointFromPointer(event);
    updatePaintbrushCursor(point, event);
    if (!pointerActive) return;
    event.preventDefault();
    lastPointerClient = { x: event.clientX, y: event.clientY };

    if (!dragStarted) {
      const movement = Math.hypot(point.x - pointerStart.x, point.y - pointerStart.y);
      const threshold = Math.max(6, logicalWidth * 0.004);
      if (movement < threshold) return;
      dragStarted = true;
      commitUndoState(pointerUndoState);
      pointerUndoState = null;
      if (selectedTool !== "line") paintSegment(pointerStart, point, activeStrokeColor);
    } else {
      if (selectedTool !== "line") paintSegment(lastPoint, point, activeStrokeColor);
    }
    lastPoint = point;
    keyboardCursor = point;
    updateAutoScroll();
  });

  function finishPointerStroke(event) {
    if (!pointerActive) return;
    stopAutoScroll();
    const point = pointFromPointer(event);
    pointerActive = false;
    interactionSurface.classList.remove("is-painting");
    galleryToolCursor.classList.remove("is-active");
    updatePaintbrushCursor(point, event);
    if (!dragStarted) {
      commitUndoState(pointerUndoState);
      if (selectedTool === "pencil") {
        paintPencilSegment(point, point, activeStrokeColor);
        announce("Pencil mark added.");
      } else if (selectedTool === "shape") {
        placeShape(point, activeStrokeColor);
        announce("Geometric shape added.");
      } else if (selectedTool === "pattern") {
        placePattern(point, activeStrokeColor);
        announce("Geometric pattern added.");
      } else if (selectedTool === "line") {
        paintPencilSegment(point, { x: point.x + paintingSize * 0.38, y: point.y }, activeStrokeColor);
        announce("Straight pen mark added.");
      } else {
        placeSplatter(point);
        announce("One randomized paint mark placed.");
      }
    } else {
      if (selectedTool === "line") paintPencilSegment(pointerStart, point, activeStrokeColor);
      announce(selectedTool === "pencil" ? "Pencil line added." : selectedTool === "line" ? "Straight pen line added." : selectedTool === "shape" ? "Shape trail added." : selectedTool === "pattern" ? "Repeating pattern added." : "Brush stroke added with randomized textures.");
    }
    dragStarted = false;
    pointerUndoState = null;
    pointerStart = null;
    lastPoint = null;
    activePointerId = null;
    lastPointerClient = null;
    if (interactionSurface.hasPointerCapture(event.pointerId)) interactionSurface.releasePointerCapture(event.pointerId);
    persistPainting();
  }

  function cancelPointerStroke(event) {
    if (!pointerActive) return;
    stopAutoScroll();
    pointerActive = false;
    interactionSurface.classList.remove("is-painting");
    hideGalleryToolCursor();
    dragStarted = false;
    pointerUndoState = null;
    pointerStart = null;
    lastPoint = null;
    activePointerId = null;
    lastPointerClient = null;
    if (interactionSurface.hasPointerCapture(event.pointerId)) interactionSurface.releasePointerCapture(event.pointerId);
    render();
  }

  interactionSurface.addEventListener("pointerup", finishPointerStroke);
  interactionSurface.addEventListener("pointercancel", cancelPointerStroke);
  interactionSurface.addEventListener("pointerleave", () => {
    if (!pointerActive) {
      interactionSurface.classList.remove("is-paintable");
      hideGalleryToolCursor();
    }
  });
  interactionSurface.addEventListener("lostpointercapture", (event) => {
    if (pointerActive && event.pointerId === activePointerId) cancelPointerStroke(event);
  });

  interactionSurface.addEventListener("focus", () => {
    keyboardActive = true;
    if (!keyboardCursor) keyboardCursor = { x: logicalWidth * 0.5, y: logicalHeight * 0.5 };
    render();
    announce("Keyboard painting mode active.");
  });

  interactionSurface.addEventListener("blur", () => {
    keyboardActive = false;
    keyboardStrokeColor = null;
    render();
  });

  interactionSurface.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      undoPainting();
      return;
    }

    const arrowDirections = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1]
    };

    if (arrowDirections[event.key]) {
      event.preventDefault();
      const [dx, dy] = arrowDirections[event.key];
      moveKeyboardCursor(dx, dy, event.shiftKey);
      return;
    }

    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      pushUndoState();
      if (selectedTool === "pencil") paintPencilSegment(keyboardCursor, keyboardCursor, chooseStrokeColor());
      else if (selectedTool === "line") paintPencilSegment(keyboardCursor, { x: keyboardCursor.x + paintingSize * 0.38, y: keyboardCursor.y }, chooseStrokeColor());
      else if (selectedTool === "shape") placeShape(keyboardCursor, chooseStrokeColor());
      else if (selectedTool === "pattern") placePattern(keyboardCursor, chooseStrokeColor());
      else placeSplatter(keyboardCursor);
      persistPainting();
      announce(selectedTool === "pencil" ? "Keyboard pencil mark placed." : "Keyboard paint mark placed.");
      return;
    }

    const key = event.key.toLowerCase();
    if (key === "r") {
      event.preventDefault();
      setColor("random");
      return;
    }

    if (event.key === "[") {
      event.preventDefault();
      updateSize(paintingSize - 4, true);
      return;
    }

    if (event.key === "]") {
      event.preventDefault();
      updateSize(paintingSize + 4, true);
      return;
    }

    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      clearPainting();
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      interactionSurface.blur();
      announce("Keyboard painting mode closed.");
    }
  });

  interactionSurface.addEventListener("keyup", (event) => {
    if (event.key === "Shift") keyboardStrokeColor = null;
  });

  paletteButtons.forEach((button) => {
    button.addEventListener("click", () => setColor(button.dataset.color));
  });

  document.addEventListener("click", (event) => {
    const dynamicColorButton = event.target.closest(".saved-color-tray [data-color]");
    if (dynamicColorButton) setColor(dynamicColorButton.dataset.color);
  });

  function setTool(nextTool, announceChange = true) {
    if (!nextTool || !["pencil", "brush", "line", "shape", "pattern"].includes(nextTool)) return;
    selectedTool = nextTool;
    toolButtons.forEach((button) => {
      const active = button.dataset.paintTool === selectedTool;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    interactionSurface.dataset.paintTool = selectedTool;
    syncGalleryToolCursorAsset();
    hideGalleryToolCursor();
    if (announceChange) announce(`${selectedTool === "pencil" ? "Pencil" : selectedTool === "line" ? "Straight-line pen" : selectedTool === "shape" ? "Shapes" : selectedTool === "pattern" ? "Patterns" : "Paintbrush"} selected.`);
  }

  toolButtons.forEach((button) => {
    button.addEventListener("click", () => setTool(button.dataset.paintTool));
  });

  undoButton?.addEventListener("click", undoPainting);

  if (palettePhoto) {
    preparePaletteLookup();
    palettePhoto.addEventListener("click", samplePaletteColor);
    palettePhoto.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      samplePaletteAt(palettePhoto.clientWidth / 2, palettePhoto.clientHeight / 2);
    });
  }

  galleryInstallation?.addEventListener("load", () => {
    if (!logicalWidth || currentMode() !== "gallery") return;
    rebuildMask();
    render();
  });

  sheet.addEventListener("load", () => {
    sheetReady = true;
    announce("Painting textures ready.");
  }, { once: true });
  sheet.addEventListener("error", () => {
    announce("The painting texture sheet could not be loaded.");
  }, { once: true });
  sheet.src = "Paint%20Splatter%20and%20Brush%20Stroke%20Asset%20Sheet.png";

  if ("ResizeObserver" in window) {
    new ResizeObserver(resizeCanvas).observe(canvas);
  } else {
    window.addEventListener("resize", resizeCanvas, { passive: true });
  }

  setColor(COLOR_VALUES[0], false);
  setTool(currentMode() === "modern" ? "line" : "brush", false);
  updateUndoButton();
  resizeCanvas();

  window.addEventListener("portfolio:modechange", (event) => {
    hideGalleryToolCursor();
    if (event.detail?.previousMode) persistPainting(event.detail.previousMode);
    paintContext.save();
    paintContext.setTransform(1, 0, 0, 1, 0, 0);
    paintContext.clearRect(0, 0, paintLayer.width, paintLayer.height);
    paintContext.restore();
    undoStack.length = 0;
    restoredMode = "";
    updateUndoButton();
    if (currentMode() === "modern") setTool("line", false);
    else if (["line", "shape", "pattern"].includes(selectedTool)) setTool("brush", false);
    resizeCanvas();
    requestAnimationFrame(() => {
      rebuildMask();
      render();
      restoreFromSession(true);
    });
    announce(currentMode() === "modern"
      ? "Modern style selected. Pen, shapes, and patterns are available."
      : `${currentMode() === "gallery" ? "Gallery" : "Editorial"} style selected. Drawing and painting are available.`);
  });

  window.addEventListener("load", () => {
    resizeCanvas();
    requestAnimationFrame(() => {
      rebuildMask();
      render();
      restoreFromSession(true);
    });
  }, { once: true });
})();
