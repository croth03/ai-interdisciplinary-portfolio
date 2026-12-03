(() => {
  "use strict";

  const root = document.documentElement;
  const body = document.body;
  const MODE_KEY = "christopher-roth-portfolio-mode-v4";
  const SETTINGS_KEY = "christopher-roth-portfolio-settings-v4";
  const MODES = ["editorial", "gallery", "modern"];
  const MODE_LABELS = { editorial: "Editorial", gallery: "Gallery", modern: "Modern" };
  const BACKGROUNDS = {
    editorial: ["default", "depth", "ambient1", "workspace", "ambient2", "album"],
    gallery: ["default", "depth", "ambient1", "workspace", "ambient2", "album"],
    modern: ["default", "depth", "ambient1", "workspace", "ambient2", "album"]
  };
  const BACKGROUND_LABELS = {
    default: "Default", depth: "Depth", ambient1: "Ambient I", workspace: "Workspace",
    ambient2: "Ambient II", album: "Album", color: "Palette"
  };
  const TEXT_PRESETS = {
    editorial: [
      { label: "White", value: "#f7f7f5" }, { label: "Coral", value: "#ff654f" },
      { label: "Warm gray", value: "#cbc9c4" }, { label: "Blue", value: "#79a2ff" }
    ],
    gallery: [
      { label: "Ivory", value: "#eadfcf" }, { label: "Brass", value: "#d2a464" },
      { label: "Clay", value: "#c77b57" }, { label: "Sage", value: "#9caf88" }
    ],
    modern: [
      { label: "White", value: "#f7f7fb" }, { label: "Violet", value: "#b790ff" },
      { label: "Cyan", value: "#62e5ff" }, { label: "Hot pink", value: "#ff61bf" },
      { label: "Tangerine", value: "#ff8b57" }
    ]
  };
  let settings = {
    backgrounds: { editorial: "default", gallery: "default", modern: "default" },
    textIndices: { editorial: 0, gallery: 0, modern: 0 },
    textCustom: { editorial: "", gallery: "", modern: "" },
    backgroundColors: { editorial: "#0d0e0f", gallery: "#201b17", modern: "#08090d" },
    recentColors: []
  };
  let mode = "editorial";
  let colorTarget = null;
  let promptTarget = null;
  let promptMode = null;
  let promptTrigger = null;

  try {
    const savedMode = localStorage.getItem(MODE_KEY);
    if (MODES.includes(savedMode)) mode = savedMode;
    const savedSettings = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
    if (savedSettings) {
      settings = {
        ...settings, ...savedSettings,
        backgrounds: { ...settings.backgrounds, ...savedSettings.backgrounds },
        textIndices: { ...settings.textIndices, ...savedSettings.textIndices },
        textCustom: { ...settings.textCustom, ...savedSettings.textCustom },
        backgroundColors: { ...settings.backgroundColors, ...savedSettings.backgroundColors }
      };
    }
  } catch {
    // The current session still works when storage is unavailable.
  }

  const linkedParameters = new URLSearchParams(window.location.search);
  const linkedMode = linkedParameters.get("theme");
  if (MODES.includes(linkedMode)) mode = linkedMode;

  const linkedBackground = linkedParameters.get("background");
  const hasLinkedBackground = MODES.some((item) => BACKGROUNDS[item].includes(linkedBackground));
  if (hasLinkedBackground) {
    // A project link establishes the matching project background in every theme,
    // so changing tabs on that page keeps the project context intact.
    MODES.forEach((item) => {
      settings.backgrounds[item] = linkedBackground;
    });

    // Consume the one-time entry request. A refresh then keeps any background
    // the visitor chose with this page's still-active controller.
    linkedParameters.delete("background");
    const remainingQuery = linkedParameters.toString();
    const cleanUrl = `${window.location.pathname}${remainingQuery ? `?${remainingQuery}` : ""}${window.location.hash}`;
    window.history.replaceState(window.history.state, "", cleanUrl);
  }

  function persist() {
    try {
      localStorage.setItem(MODE_KEY, mode);
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Visual changes still apply for the current page.
    }
  }

  function createThemeController() {
    document.querySelectorAll(".experience-bar, .customization-dock").forEach((element) => {
      element.classList.add("legacy-theme-control");
      element.setAttribute("aria-hidden", "true");
    });
    if (document.querySelector(".theme-controller")) return;
    const controller = document.createElement("nav");
    controller.className = "theme-controller";
    controller.setAttribute("aria-label", "Portfolio theme and appearance");
    controller.innerHTML = `
      <div class="theme-tabs">
        ${MODES.map((item) => `
          <section class="theme-tab" data-theme-tab="${item}">
            <button class="theme-tab-title" type="button" data-site-mode="${item}" aria-pressed="false"><span>${MODE_LABELS[item]}</span></button>
            <div class="theme-tab-options" aria-label="${MODE_LABELS[item]} appearance">
              <button type="button" data-background-cycle><b>Background</b><span data-setting-value>Default</span></button>
              <button type="button" data-text-cycle><b>Text</b><span data-setting-value>White</span></button>
            </div>
          </section>`).join("")}
      </div>
      <div class="theme-palette-question" role="group" aria-label="Palette color choice" aria-live="polite" hidden>
        <span>Pick from palette?</span>
        <button type="button" data-palette-answer="yes">Yes</button>
        <button type="button" data-palette-answer="no">No</button>
      </div>`;
    body.prepend(controller);
  }

  function currentText() {
    if (settings.textCustom[mode]) return { label: "Palette", value: settings.textCustom[mode] };
    const presets = TEXT_PRESETS[mode];
    const index = Math.min(Math.max(settings.textIndices[mode] || 0, 0), presets.length - 1);
    settings.textIndices[mode] = index;
    return presets[index];
  }

  function backgroundForMode() {
    const allowed = BACKGROUNDS[mode];
    const saved = settings.backgrounds[mode];
    return saved === "color" || allowed.includes(saved) ? saved : allowed[0];
  }

  function applySettings() {
    const activeBackground = backgroundForMode();
    const text = currentText();
    settings.backgrounds[mode] = activeBackground;
    root.dataset.siteMode = mode;
    root.dataset.background = activeBackground;
    root.dataset.colorTarget = colorTarget || "";
    root.style.setProperty("--user-background-color", settings.backgroundColors[mode]);
    root.style.setProperty("--user-text-color", text.value);
    root.style.setProperty("--ink", text.value);
    document.querySelectorAll(".theme-controller [data-site-mode]").forEach((button) => {
      const active = button.dataset.siteMode === mode;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    document.querySelectorAll("[data-theme-tab]").forEach((tab) => tab.classList.toggle("is-active", tab.dataset.themeTab === mode));
    const activeTab = document.querySelector(`[data-theme-tab="${mode}"]`);
    activeTab?.querySelectorAll("[data-background-cycle] [data-setting-value], [data-background-cycle] span").forEach((label) => {
      label.textContent = BACKGROUND_LABELS[activeBackground] || "Default";
    });
    activeTab?.querySelectorAll("[data-text-cycle] [data-setting-value], [data-text-cycle] span").forEach((label) => {
      label.textContent = text.label;
    });
    updateTargetButtons();
  }

  function closePaletteQuestion({ restoreFocus = false } = {}) {
    const question = document.querySelector(".theme-palette-question");
    if (question) question.hidden = true;
    const trigger = promptTrigger;
    promptTarget = null;
    promptMode = null;
    promptTrigger = null;
    if (restoreFocus) trigger?.focus();
  }

  function openPaletteQuestion(target, trigger) {
    const question = document.querySelector(".theme-palette-question");
    if (!question) return;
    promptTarget = target;
    promptMode = mode;
    promptTrigger = trigger || null;
    question.setAttribute("aria-label", `Choose a palette color for ${MODE_LABELS[mode]} ${target}`);
    question.hidden = false;
    question.querySelector('[data-palette-answer="yes"]')?.focus();
  }

  function activePalette() {
    const selector = mode === "editorial"
      ? ".editorial-command-bar"
      : mode === "gallery"
        ? ".gallery-command-rail"
        : ".modern-command-console";
    return document.querySelector(selector);
  }

  function canChoosePaletteColor() {
    return Boolean(activePalette()?.querySelector("[data-color]"));
  }

  function setMode(nextMode) {
    if (!MODES.includes(nextMode)) return;
    if (nextMode === mode) {
      closePaletteQuestion();
      applySettings();
      return;
    }
    const previousMode = mode;
    mode = nextMode;
    colorTarget = null;
    closePaletteQuestion();
    applySettings();
    persist();
    window.dispatchEvent(new CustomEvent("portfolio:modechange", { detail: { mode, previousMode } }));
  }

  function cycleBackground(trigger) {
    const presets = BACKGROUNDS[mode];
    const current = settings.backgrounds[mode];
    if (current === "color") settings.backgrounds[mode] = presets[0];
    else {
      const index = presets.indexOf(current);
      if (index >= presets.length - 1) {
        if (canChoosePaletteColor()) {
          openPaletteQuestion("background", trigger);
          return;
        }
        settings.backgrounds[mode] = presets[0];
      } else {
        settings.backgrounds[mode] = presets[Math.max(0, index + 1)];
      }
    }
    applySettings();
    persist();
  }

  function cycleText(trigger) {
    const presets = TEXT_PRESETS[mode];
    if (settings.textCustom[mode]) {
      settings.textCustom[mode] = "";
      settings.textIndices[mode] = 0;
    } else {
      const index = settings.textIndices[mode] || 0;
      if (index >= presets.length - 1) {
        if (canChoosePaletteColor()) {
          openPaletteQuestion("text", trigger);
          return;
        }
        settings.textIndices[mode] = 0;
      } else {
        settings.textIndices[mode] = index + 1;
      }
    }
    applySettings();
    persist();
  }

  function answerPaletteQuestion(answer) {
    if (!promptTarget || promptMode !== mode) {
      closePaletteQuestion();
      return;
    }
    const target = promptTarget;
    if (answer === "yes") {
      colorTarget = target;
      closePaletteQuestion();
      applySettings();
      const palette = activePalette();
      palette?.querySelector("[data-color]")?.focus();
      return;
    }
    if (target === "background") {
      settings.backgrounds[mode] = BACKGROUNDS[mode][0];
    } else {
      settings.textCustom[mode] = "";
      settings.textIndices[mode] = 0;
    }
    colorTarget = null;
    closePaletteQuestion({ restoreFocus: true });
    applySettings();
    persist();
  }

  function updateTargetButtons() {
    document.querySelectorAll("button[data-color-target]").forEach((button) => {
      const active = button.dataset.colorTarget === colorTarget;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    document.querySelectorAll(".corner-palette, .modern-command-console, .editorial-command-bar").forEach((palette) => {
      palette.classList.toggle("is-awaiting-color", Boolean(colorTarget));
    });
  }

  function setColorTarget(target) {
    colorTarget = colorTarget === target ? null : target;
    closePaletteQuestion();
    applySettings();
  }

  function saveRecentColor(color) {
    if (!color || color === "random") return;
    settings.recentColors = [color, ...settings.recentColors.filter((item) => item !== color)].slice(0, 5);
    document.querySelectorAll(".saved-color-tray").forEach((tray) => {
      tray.innerHTML = settings.recentColors.map((item) =>
        `<button type="button" data-color="${item}" style="--saved-color:${item}" aria-label="Reuse ${item}"></button>`).join("");
    });
  }

  function receiveColor(color) {
    if (!color || color === "random") return;
    saveRecentColor(color);
    root.style.setProperty("--active-paint-color", color);
    if (colorTarget === "text") settings.textCustom[mode] = color;
    else if (colorTarget === "background") {
      settings.backgroundColors[mode] = color;
      settings.backgrounds[mode] = "color";
    }
    colorTarget = null;
    closePaletteQuestion();
    applySettings();
    persist();
  }

  createThemeController();
  saveRecentColor("");
  applySettings();
  if (hasLinkedBackground) persist();

  document.querySelector(".theme-controller")?.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const modeButton = event.target.closest(".theme-tab-title[data-site-mode]");
    if (modeButton) {
      setMode(modeButton.dataset.siteMode);
      return;
    }
    const backgroundButton = event.target.closest("[data-background-cycle]");
    if (backgroundButton) {
      cycleBackground(backgroundButton);
      return;
    }
    const textButton = event.target.closest("[data-text-cycle]");
    if (textButton) {
      cycleText(textButton);
      return;
    }
    const answerButton = event.target.closest("[data-palette-answer]");
    if (answerButton) answerPaletteQuestion(answerButton.dataset.paletteAnswer);
  });

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const targetButton = event.target.closest("button[data-color-target]");
    if (targetButton) {
      setColorTarget(targetButton.dataset.colorTarget);
      return;
    }
    const colorButton = event.target.closest("[data-color]");
    if (colorButton && !document.querySelector("#paint-canvas")) receiveColor(colorButton.dataset.color);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && promptTarget) {
      event.preventDefault();
      closePaletteQuestion({ restoreFocus: true });
    }
  });

  window.addEventListener("portfolio:colorchange", (event) => receiveColor(event.detail?.color));
})();
