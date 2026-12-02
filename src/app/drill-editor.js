import { confirmAction } from "./themed-dialog.js";
import { createMsyncInlineBlock, createMsyncReference } from "../domain/msync/inline-export.js";
import { createBall, createStep, DRILL_STEP_LIMIT, isServeBall, spinLimitForSpeed } from "../domain/drills/schema.js";
import { fitBallToTarget, previewCalibratedBall, previewPosition, TABLE_DIMENSIONS, tablePointFromPosition } from "../domain/drills/preview.js";
import { validateDrill } from "../domain/drills/validation.js";
import { createId } from "../domain/shared/id.js";

const clone = (value) => structuredClone(value);
const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, Number(value)));
const escapeHtml = (value) => String(value)
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#039;");

function mutableBall(ball = {}) {
  return { ...createBall(), ...clone(ball) };
}

function mutableStep(step = {}) {
  const base = createStep();
  return {
    id: step.id || base.id,
    enabled: step.enabled ?? true,
    scatter: Number(step.scatter ?? 0),
    variants: (step.variants?.length ? step.variants : base.variants).map(mutableBall),
  };
}

export function inheritedStep(previousStep) {
  const sourceBall = previousStep?.variants?.[0] ?? createBall();
  const ball = mutableBall(sourceBall);
  if (isServeBall(ball)) ball.height = createBall().height;
  return mutableStep({
    id: createId("step"),
    enabled: true,
    scatter: previousStep?.variants?.length === 1 ? Number(previousStep.scatter ?? 0) : 0,
    variants: [ball],
  });
}

function programCopy(program) {
  return {
    steps: program.steps.map((step) => ({ ...mutableStep(step), id: createId("step") })),
    metadata: clone(program.metadata ?? {}),
  };
}

function outcomeLabel(result) {
  if (result.ok) return result.secondBounce ? "Short · second bounce on table" : "In · single bounce";
  return ({ net: "Net", long: "Long", side: "Wide", wide: "Wide", short: "Short", noserve: "Not a serve · lower Height or Speed" })[result.outcome] ?? "Outside preview";
}

function rangeControl(label, field, value, minimum, maximum, step = 1, suffix = "") {
  return `
    <div class="editor-range">
      <span><label for="editor-parameter-${field}">${escapeHtml(label)}</label><output>${escapeHtml(value)}${suffix}</output></span>
      <input id="editor-parameter-${field}" type="range" min="${minimum}" max="${maximum}" step="${step}" value="${escapeHtml(value)}" data-ball-field="${field}">
    </div>`;
}

function tabletRange(label, field, value, min, max, step = 1) {
  const binding = field === "scatter" ? "data-step-scatter" : `data-ball-field="${field}"`;
  const id = `editor-parameter-${field}`;
  // Show the last selectable half step while retaining the numeric entry limit.
  const trackMax = field === "scatter" ? Math.floor(Number(max.toFixed(10)) / step) * step : max;
  return `<div class="editor-range tablet-range">
    <span><label for="${id}">${label}</label><small>(${min} – ${trackMax})</small></span>
    <input id="${id}" type="range" min="${min}" max="${trackMax}" step="${step}" value="${value}" ${binding}>
    <input class="tablet-range-value" type="number" inputmode="decimal" aria-label="${label} value"
      data-range-value="${field}" min="${min}" max="${max}" step="${step === 1 ? 1 : 'any'}" value="${value}">
  </div>`;
}

const editorIcons = {
  grid: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18m6-18v18M3 9h18M3 15h18"/>',
  ball: '<circle cx="8" cy="12" r="5"/><path d="M18 8v8m-4-4h8"/>',
  variant: '<circle cx="6" cy="12" r="3"/><circle cx="16" cy="5" r="2"/><path d="M9 10l5-4m-5 8 5 4m4-5v8m-4-4h8"/>',
  spinTop: '<circle cx="12" cy="14" r="4"/><path d="M4 13a8 8 0 0 1 14-6l2 2m0-5v5h-5"/>',
  spinBack: '<circle cx="12" cy="10" r="4"/><path d="M20 11a8 8 0 0 1-14 6l-2-2m0 5v-5h5"/>',
  moveLeft: '<path d="M19 12H6m4-4-4 4 4 4M3 6v12"/>',
  moveRight: '<path d="M5 12h13m-4-4 4 4-4 4m7-10v12"/>',
  duplicate: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  delete: '<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
  cancel: '<path d="m6 6 12 12M18 6 6 18"/>',
  save: '<path d="M5 3h12l4 4v14H3V3h2Zm2 0v6h10V3M7 21v-7h10v7"/>',
  playlist: '<path d="M3 5h13M3 10h13M3 15h8m2 4a2 2 0 1 0 4 0V12l4-1v3m-4 5a2 2 0 0 0-4 0"/>',
  timeline: '<path d="M3 5h18v14H3zM5 12h3l2-4 3 8 2-4h4"/>',
  export: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"/>',
  edit: '<path d="m14 5 5 5M4 20l4.5-1 11-11a2 2 0 0 0-4-4l-11 11L4 20Z"/>',
  reset: '<path d="M3 11a9 9 0 1 1 2.6 7.4M3 4v7h7"/>',
  sequential: '<path d="M9 5h12M9 12h12M9 19h12M3 4h1v3m-2 4h3v2H2v2h3m-3 2h3v5H2m1-3h2"/>',
  random: '<path d="M3 6h3c4 0 7 12 11 12h4m-3-3 3 3-3 3M3 18h3c1.4 0 2.7-1.6 4-3.6m4-5.8C15 7 16 6 17 6h4m-3-3 3 3-3 3"/>',
  serve: '<path d="M3 20h18M12 15v5M4 7l4 6 5-8 7 8"/><circle cx="8" cy="13" r="1.5" fill="currentColor"/>',
  previous: '<path d="m15 6-6 6 6 6"/>',
  next: '<path d="m9 6 6 6-6 6"/>',
};

export function editorIcon(name) {
  return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${editorIcons[name]}</svg>`;
}

function rulerTicks(minimum, maximum, axis, across = false) {
  const ticks = [];
  for (let cm = Math.ceil(minimum / 10) * 10; cm <= maximum; cm += 10) {
    const major = cm % 30 === 0;
    const position = across
      ? (cm / TABLE_DIMENSIONS.widthCm + .5) * 100
      : cm / TABLE_DIMENSIONS.lengthCm * 100;
    ticks.push(`<span class="ruler-tick${major ? " major" : ""}" style="${axis}:${position}%">${major ? `<small>${cm}</small>` : ""}</span>`);
  }
  return ticks.join("");
}

const horizontalTicks = rulerTicks(-TABLE_DIMENSIONS.widthCm / 2, TABLE_DIMENSIONS.widthCm / 2, "left", true);
const verticalTicks = rulerTicks(0, TABLE_DIMENSIONS.lengthCm / 2, "bottom");
const landscapeWidthTicks = rulerTicks(-TABLE_DIMENSIONS.widthCm / 2, TABLE_DIMENSIONS.widthCm / 2, "bottom", true);
const landscapeDepthTicks = rulerTicks(0, TABLE_DIMENSIONS.lengthCm / 2, "right");

function positionIcon(position) {
  const x = { left: 5, middle: 12, right: 19 }[position];
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="6" width="18" height="15" rx="2"/><path d="M3 13.5h18"/><circle cx="${x}" cy="6" r="2.6" fill="currentColor"/></svg>`;
}

function playerGrid(tabletMode) {
  const { widthCm, lengthCm } = TABLE_DIMENSIONS;
  const depth = lengthCm / 2;
  const line = (x1, y1, x2, y2, major) =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"${major ? ' class="major"' : ""}/>`;
  const lines = [];
  for (let cm = -70; cm < widthCm / 2; cm += 10) {
    const position = widthCm / 2 + cm;
    lines.push(tabletMode ? line(0, position, depth, position, cm % 30 === 0)
      : line(position, 0, position, depth, cm % 30 === 0));
  }
  for (let cm = 10; cm < depth; cm += 10) {
    const position = depth - cm;
    lines.push(tabletMode ? line(position, 0, position, widthCm, cm % 30 === 0)
      : line(0, position, widthCm, position, cm % 30 === 0));
  }
  return `<svg class="placement-grid" data-placement-grid aria-hidden="true"
    viewBox="0 0 ${tabletMode ? `${depth} ${widthCm}` : `${widthCm} ${depth}`}"
    preserveAspectRatio="none" hidden>${lines.join("")}</svg>`;
}

export function createDrillEditor({ dialog, root, service, getCalibration = async () => null, isTabletMode = () => false, onSaved, onExport, onDeleted, saveBuiltin, getCustomGroup = () => "A" }) {
  let stored = null;
  let draft = null;
  let level = 1;
  let activeStepId = null;
  let activeVariant = 0;
  let dirty = false;
  let editorTab = "placement";
  let tabletMode = false;
  let showPlacementGrid = false;
  let calibrationProfiles = {};
  let requestedPositions = new WeakMap();
  const aimFits = new WeakMap();
  function renderAimFit(ball) {
    const fit = requestedPositions.has(ball) && aimFits.get(ball);
    if (!fit || fit.reachable) return "";
    if (tabletMode) {
      // The flight badge already names misses such as Long, Wide, or Net.
      if (!fit.result.ok || !Number.isFinite(fit.errorCm)) return "";
      return `<span class="preview-outcome" role="status">Estimated bounce ${fit.errorCm.toFixed(1)} cm from aim</span>`;
    }
    const message = Number.isFinite(fit.errorCm)
      ? `Aim unreachable · closest estimate misses by ${fit.errorCm.toFixed(1)} cm`
      : "Aim unreachable · no landing estimate";
    return `<span class="preview-outcome warning" role="status">${message}</span>`;
  }
  let bulkEditing = false;
  let copyMessage = "";
  let copyFallback = "";
  let toast = "";
  let toastTimer;
  let writing = false;
  let builtinOrders;
  let editedOrders;
  const editingBuiltin = () => stored?.source === "builtin";
  const editableSavedDrill = () => !!stored && !editingBuiltin();
  const placementProfile = () => calibrationProfiles[draft.robotPosition];
  const ballPreview = (ball) => previewCalibratedBall(ball, draft.robotPosition, placementProfile());

  const currentProgram = () => draft?.programs?.[level] ?? null;
  const currentStep = () => currentProgram()?.steps.find((step) => step.id === activeStepId) ?? currentProgram()?.steps[0] ?? null;

  function setActiveFromProgram() {
    const step = currentProgram()?.steps[0] ?? null;
    activeStepId = step?.id ?? null;
    activeVariant = 0;
  }

  function markDirty() {
    dirty = true;
  }

  function assignTrayNumbers(program) {
    const saved = program.metadata?.tabletBallNumbers ?? {};
    const used = new Set();
    const numbers = new Map();
    for (const step of program.steps) {
      const number = saved[step.id];
      if (Number.isSafeInteger(number) && number > 0 && !used.has(number)) {
        used.add(number);
        numbers.set(step.id, number);
      }
    }
    let next = 1;
    for (const step of program.steps) {
      if (numbers.has(step.id)) continue;
      while (used.has(next)) next++;
      numbers.set(step.id, next);
      used.add(next);
    }
    program.metadata = { ...program.metadata, tabletBallNumbers: Object.fromEntries(numbers) };
  }

  function ballLabel(stepIndex, variantIndex, variantCount, stepId) {
    let suffix = "";
    if (variantCount > 1) {
      for (let n = variantIndex + 1; n > 0; n = Math.floor((n - 1) / 26)) {
        suffix = String.fromCharCode(97 + (n - 1) % 26) + suffix;
      }
    }
    const number = tabletMode && currentProgram()?.metadata?.tabletBallNumbers?.[stepId];
    return `${number || stepIndex + 1}${suffix}`;
  }

  function renderBallSelector(program, step, variant) {
    return `<div class="placement-picker">
      <button type="button" class="editor-icon-action" data-picker-scroll="-1" aria-label="Scroll to earlier balls" title="Earlier balls">${editorIcon("previous")}</button>
      <div class="variant-tabs placement-ball-selector" role="group" aria-label="Select ball" data-placement-picker>${program.steps.flatMap((entry, stepIndex) =>
      entry.variants.map((ball, index) => {
        const selected = entry.id === step.id && index === variant;
        const label = ballLabel(stepIndex, index, entry.variants.length, entry.id);
        const serve = tabletMode && isServeBall(ball);
        const inactive = tabletMode && !entry.enabled;
        const color = tabletMode ? (serve ? " tray-serve" : entry.variants.length > 1 ? " tray-variant" : " tray-ball") : "";
        return `<button type="button" data-preview-step="${escapeHtml(entry.id)}" data-preview-variant="${index}" class="${selected ? "selected" : ""}${color}" aria-pressed="${selected}" ${inactive ? 'data-inactive' : ""} aria-label="Ball ${label}${serve ? ", serve" : ""}${inactive ? ", inactive" : ""}">${label}${serve ? "<small>S</small>" : ""}</button>`;
      })).join("")}${tabletMode && program.steps.length < DRILL_STEP_LIMIT ? `<button class="tray-add-ball" type="button" data-editor-add-step aria-label="Add ball"><span aria-hidden="true">+</span> Ball</button>` : ""}</div>
      <button type="button" class="editor-icon-action" data-picker-scroll="1" aria-label="Scroll to later balls" title="Later balls">${editorIcon("next")}</button>
    </div>`;
  }

  const toDisplay = ({ x, y }) => tabletMode ? { x: y, y: 100 - x } : { x, y };
  const fromDisplay = ({ x, y }) => tabletMode ? { x: 100 - y, y: x } : { x, y };

  function renderRobotPositions() {
    return `<div class="placement-tool-group robot-position-tools ${tabletMode ? "tablet-robot-tools" : ""}" role="group" aria-label="Robot position">
          ${["left", "middle", "right"].map((position) => `<button type="button" class="editor-icon-action" data-robot-position="${position}" aria-pressed="${draft.robotPosition === position}" aria-label="Robot position: ${position}" title="${position === "middle" || calibrationProfiles[position]?.physicsModel?.kind === "trainer-side-v1" ? "Robot position: " + position : "Side position unavailable until calibrated"}" ${position === "middle" || calibrationProfiles[position]?.physicsModel?.kind === "trainer-side-v1" ? "" : "disabled"}>${positionIcon(position)}</button>`).join("")}
        </div>
    `;
  }

  function renderGridToggle() {
    return `<button class="editor-icon-action" type="button" data-grid-toggle aria-label="Player-side grid"
      aria-pressed="${showPlacementGrid}" title="Show or hide the player-side placement grid">${editorIcon("grid")}</button>`;
  }

  function renderPlacementTools(program, selectedStep) {
    const canDelete = selectedStep.variants.length > 1 || canDeleteStep(program, selectedStep);
    return `<div class="placement-tools">
        <div class="placement-tool-group" role="group" aria-label="Ball actions">
          <button class="editor-icon-action" type="button" data-editor-add-step aria-label="Add ball" title="Add ball" ${program.steps.length >= DRILL_STEP_LIMIT ? "disabled" : ""}>${editorIcon("ball")}</button>
          <button class="editor-icon-action" type="button" data-variant-duplicate aria-label="Add variant" title="Add variant">${editorIcon("variant")}</button>
          ${renderGridToggle()}
          <button class="editor-icon-action danger-button" type="button" data-placement-delete aria-label="Delete selected ball" title="Delete selected ball" ${canDelete ? "" : "disabled"}>${editorIcon("delete")}</button>
        </div>
        ${renderRobotPositions()}
      </div>`;
  }

  function renderTable(program, selectedStep, selectedVariant, valid) {
    const markers = [];
    let selectedPosition = { x: 50, y: 75 };
    let selectedServePosition = null;
    for (const [stepIndex, step] of program.steps.entries()) {
      for (const [variantIndex, ball] of step.variants.entries()) {
        const result = ballPreview(ball);
        const position = previewPosition(result);
        const selected = step.id === selectedStep?.id && variantIndex === selectedVariant;
        const markerPosition = toDisplay(requestedPositions.get(ball) ?? position);
        const label = ballLabel(stepIndex, variantIndex, step.variants.length, step.id);
        if (selected) {
          selectedPosition = requestedPositions.get(ball) ?? position;
          selectedServePosition = isServeBall(ball) && result.serveBounce ? toDisplay(previewPosition({ ok: true, ...result.serveBounce })) : null;
        }
        markers.push(`<button type="button" class="preview-marker ${ball.type === "back" ? "back" : "top"} ${isServeBall(ball) ? "serve" : ""} ${step.enabled ? "" : "disabled"} ${selected ? "selected" : ""} ${result.ok ? "" : "warning"}" style="left:${markerPosition.x}%;top:${markerPosition.y}%" data-preview-step="${escapeHtml(step.id)}" data-preview-variant="${variantIndex}" aria-pressed="${selected}" aria-label="Ball ${label}: ${escapeHtml(outcomeLabel(result))}">${label}${isServeBall(ball) ? "S" : ""}</button>`);
      }
    }
    const selectedBall = selectedStep.variants[selectedVariant];
    const serve = isServeBall(selectedBall);
    const requested = selectedPosition;
    const display = toDisplay(requested);
    const point = tablePointFromPosition(requested);
    const heading = `<h3 class="eyebrow placement-heading" id="preview-title">${placementProfile() ? "Calibrated Placement" : "Estimated Placement"}${tabletMode ? "" : " – Aim on the table"}</h3>`;
    return `
      <section class="preview-panel" ${tabletMode ? `aria-label="${placementProfile() ? "Calibrated Placement" : "Estimated Placement"}"` : 'aria-labelledby="preview-title"'}>
        ${tabletMode ? '<div class="editor-tablet-stage">' : heading}
        <div class="table-stage">
          ${tabletMode ? `${renderRobotPositions()}
            <div class="tablet-table-display-tools">${renderGridToggle()}
            <button type="button" role="switch" class="editor-icon-action tablet-spin-switch" data-spin-toggle
              aria-label="Backspin" aria-checked="${selectedBall.type === "back"}"
              title="${selectedBall.type === "back" ? "Backspin · switch to Topspin" : "Topspin · switch to Backspin"}">
              ${editorIcon(selectedBall.type === "back" ? "spinBack" : "spinTop")}
            </button></div>` : renderPlacementTools(program, selectedStep)}
          <div class="table-ruler-y" aria-hidden="true">${tabletMode ? landscapeWidthTicks : verticalTicks}<strong class="placement-coordinate-value coordinate-y" style="top:${display.y}%">${(tabletMode ? point.xCm : point.yCm).toFixed(0)}</strong></div>
          <div class="table-preview" data-placement-table role="group" aria-label="Interactive table. Drag a ball or tap the player half to choose a landing target.">
            <span class="table-landing-zone"><small>Tap or drag here</small></span><span class="table-net"></span><span class="table-label player">Player</span><span class="table-label robot">Robot</span>
            ${playerGrid(tabletMode)}
            <svg class="placement-path" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <g${tabletMode ? ' transform="translate(0 100) rotate(-90)"' : ""}>
                <line class="placement-direction" x1="50" y1="3" x2="${requested.x}" y2="${requested.y}" data-placement-line></line>
                <line class="placement-coordinate" x1="0" y1="${requested.y}" x2="${requested.x}" y2="${requested.y}"></line>
                <line class="placement-coordinate" x1="${requested.x}" y1="${requested.y}" x2="${requested.x}" y2="100"></line>
              </g>
            </svg>
            ${tabletMode ? `<svg class="tablet-placement-origin" aria-hidden="true" viewBox="0 0 20 16" shape-rendering="crispEdges">
              <path fill="#3c2c0c" d="M1 1h13v3h3v2h3v4h-3v2h-3v3H1z"/>
              <path fill="#c68a18" d="M2 2h11v3H2zm0 9h11v3H2z"/>
              <path fill="#ffe05c" d="M4 5h10v2h5v2h-5v2H4z"/>
              <path fill="#805511" d="M7 6h4v4H7z"/>
              <path fill="#fff3a8" d="M7 6h3v2H7z"/>
            </svg>` : ""}
            <span class="placement-target ${requestedPositions.has(selectedStep.variants[selectedVariant]) ? "requested" : ""}" style="left:${display.x}%;top:${display.y}%" data-placement-target aria-hidden="true"></span>
            ${selectedServePosition ? `<span class="serve-bounce" style="left:${selectedServePosition.x}%;top:${selectedServePosition.y}%" aria-label="Estimated first serve bounce"></span>` : ""}
            ${markers.join("")}
          </div>
          <div class="table-ruler-x" aria-hidden="true">${tabletMode ? landscapeDepthTicks : horizontalTicks}<strong class="placement-coordinate-value coordinate-x" style="left:${display.x}%">${(tabletMode ? point.yCm : point.xCm).toFixed(0)}</strong></div>
          ${tabletMode ? "" : `<div class="placement-height-tools">
            ${tabletMode ? "" : `<button class="editor-icon-action serve-toggle" type="button" data-placement-serve aria-pressed="${serve}" aria-label="Serve ball" title="${serve ? "Switch to normal ball" : "Switch to serve ball"}">${editorIcon("serve")}</button>`}
            <div class="height-adjuster"><label for="editor-placement-height">Height</label><input id="editor-placement-height" type="range" min="-50" max="100" step="1" value="${selectedStep.variants[selectedVariant].height}" data-ball-field="height"><output>${selectedStep.variants[selectedVariant].height}</output></div>
          </div>`}
        </div>
        ${tabletMode ? "</div>" : ""}
        ${tabletMode ? "" : `<div class="placement-bottom">
          ${renderPlacementReadout(point)}
          ${renderAimFit(selectedStep.variants[selectedVariant])}
          ${editorTab === "placement" ? renderEditorActions(valid, true) : ""}
        </div>`}

      </section>`;
  }

  function renderOrderToggle() {
    return `<button class="editor-icon-action order-toggle" type="button" data-editor-random aria-pressed="${draft.random}" aria-label="Random order" title="${draft.random ? "Random order · switch to sequential" : "Sequential order · switch to random"}">${editorIcon(draft.random ? "random" : "sequential")}</button>`;
  }

  function renderStepList(program, selectedStep) {
    return `
      <section class="step-panel" aria-labelledby="steps-title">
        <div class="editor-section-heading program-heading"><h3 class="eyebrow" id="steps-title">Program Order – Steps</h3><div class="program-options"><button class="editor-icon-action" type="button" data-editor-add-step aria-label="Add step" title="Add step" ${program.steps.length >= DRILL_STEP_LIMIT ? "disabled" : ""}>${editorIcon("ball")}</button>${renderOrderToggle()}</div></div>
        <div class="step-list" tabindex="0" role="group" aria-label="Balls in program order">${program.steps.map((step, index) => {
          const ball = step.variants[0];
          const serve = step.variants.every(isServeBall);
          return `<button type="button" class="step-row ${step.id === selectedStep?.id ? "selected" : ""} ${step.enabled ? "" : "disabled"} ${serve ? "serve" : ""}" data-editor-step="${escapeHtml(step.id)}" aria-pressed="${step.id === selectedStep?.id}"><span class="step-number">${index + 1}${serve ? "S" : ""}</span><span><strong>${serve ? "Serve · " : ""}${ball.type === "back" ? "Backspin" : "Topspin"}</strong><small>${step.enabled ? "Active" : "Inactive"} · ${step.variants.length} ball${step.variants.length === 1 ? "" : "s"} · ${ball.bpm} BPM · ${draft.random ? "RND" : "SEQ"}</small></span></button>`;
        }).join("")}</div>
      </section>`;
  }

  function renderBallControls(program, step) {
    const stepIndex = program.steps.findIndex((entry) => entry.id === step.id);
    activeVariant = Math.min(activeVariant, step.variants.length - 1);
    const ball = step.variants[activeVariant];
    const scatterMaximum = Math.min(...step.variants.map((entry) => 10 - Math.abs(entry.drop)));
    const scope = `<div class="parameter-scope-tabs" role="group" aria-label="Parameter editing scope"><button type="button" data-edit-scope="one" aria-pressed="${!bulkEditing}" class="${bulkEditing ? "" : "selected"}">This Ball</button><button type="button" data-edit-scope="all" aria-pressed="${bulkEditing}" class="${bulkEditing ? "selected" : ""}">All Balls</button></div>`;
    const scopeRow = `<div class="parameter-scope-row">${scope}<div class="level-selector editor-levels" role="group" aria-label="Program level">${[1, 2, 3].map((entry) => `<button type="button" data-editor-level="${entry}" aria-label="Difficulty level ${entry}" class="level-button ${entry === level ? "selected" : ""}" aria-pressed="${entry === level}">${entry}${draft.programs[entry] ? "" : "·"}</button>`).join("")}</div></div>`;
    if (bulkEditing) {
      return `<section class="ball-panel" aria-label="All ball parameters">${scopeRow}
        <form data-bulk-parameters>
          <div class="parameter-grid">
            <label>Speed change<input name="speed" type="number" min="-10" max="10" step="0.5" value="0" required></label>
            <label>Spin change<input name="spin" type="number" min="-10" max="10" step="0.5" value="0" required></label>
            <label>BPM change<input name="bpm" type="number" min="-60" max="60" step="1" value="0" required></label>
          </div>
          <button type="submit"${tabletMode ? ' class="primary-button"' : ""}>Apply to all balls in Level ${level}</button>
        </form></section>`;
    }
    const spinMaximum = spinLimitForSpeed(ball.speed);
    return `
      <section class="ball-panel" aria-labelledby="ball-title">
        <h3 class="eyebrow parameter-heading" id="ball-title">${tabletMode ? `Ball ${ballLabel(stepIndex, activeVariant, step.variants.length, step.id)}` : `Step ${stepIndex + 1}`} – Ball Parameters</h3>
        ${scopeRow}
        ${level !== 1 ? `<div class="editor-level-actions"><button type="button" data-editor-copy-level="1">Copy Level 1</button><button type="button" class="danger-button" data-editor-clear-level>Clear Level ${level}</button></div>` : ""}
        ${tabletMode ? "" : `<div class="step-actions">
          <button type="button" data-step-move="-1" ${stepIndex === 0 ? "disabled" : ""}>↑ Up</button>
          <button type="button" data-step-move="1" ${stepIndex === program.steps.length - 1 ? "disabled" : ""}>↓ Down</button>
          <button type="button" data-step-duplicate ${program.steps.length >= DRILL_STEP_LIMIT ? "disabled" : ""}>Duplicate</button>
          <button type="button" class="danger-button" data-step-delete ${canDeleteStep(program, step) ? "" : "disabled"}>Delete</button>
        </div>`}
        ${tabletMode ? "" : `<div class="editor-range"><span><label for="editor-step-scatter">Scatter</label><output>${step.scatter}</output></span><input id="editor-step-scatter" type="range" min="0" max="${scatterMaximum}" step="0.5" value="${Math.min(step.scatter, scatterMaximum)}" data-step-scatter></div>`}
        ${tabletMode ? "" : `<div class="variant-heading"><div class="variant-tabs" role="tablist" aria-label="Ball variants">${step.variants.map((_, index) => `<button type="button" role="tab" data-editor-variant="${index}" class="${index === activeVariant ? "selected" : ""}" aria-selected="${index === activeVariant}">Ball ${ballLabel(stepIndex, index, step.variants.length)}</button>`).join("")}</div>
        <div class="ball-kind" role="group" aria-label="Spin type"><button type="button" data-ball-type="top" class="${ball.type === "top" ? "selected" : ""}" aria-pressed="${ball.type === "top"}">Topspin</button><button type="button" data-ball-type="back" class="${ball.type === "back" ? "selected" : ""}" aria-pressed="${ball.type === "back"}">Backspin</button></div></div>`}
        ${tabletMode ? `<div class="tablet-single-ball-fields">
          ${tabletRange("Speed", "speed", ball.speed, 0, 10, 0.5)}
          ${tabletRange("Spin", "spin", ball.spin, 0, spinMaximum, 0.5)}
          ${tabletRange("Drop", "drop", ball.drop, -10, 10, 0.5)}
          ${tabletRange("Height", "height", ball.height, -50, 100)}
          ${tabletRange("Scatter", "scatter", step.scatter, 0, scatterMaximum, 0.5)}
          ${tabletRange("BPM", "bpm", ball.bpm, 30, 90)}
          ${tabletRange("Reps", "repetitions", ball.repetitions, 1, 100)}
        </div>` : `<div class="parameter-grid">
          ${rangeControl("Speed", "speed", ball.speed, 0, 10, 0.5)}
          ${rangeControl("Spin", "spin", ball.spin, 0, spinMaximum, 0.5, ` / ${spinMaximum}`)}
          ${rangeControl("Height", "height", ball.height, -50, 100, 1)}
          ${rangeControl("Drop", "drop", ball.drop, -10, 10, 0.5)}
          ${rangeControl("BPM", "bpm", ball.bpm, 30, 90, 1)}
          ${rangeControl("Reps", "repetitions", ball.repetitions, 1, 100, 1)}
        </div>`}
        <div class="ball-flags">
          <label class="editor-switch"><input type="checkbox" data-step-enabled ${step.enabled ? "checked" : ""}><span>Active</span></label>
          <label class="editor-switch" title="Serve: first bounce on the robot side"><input type="checkbox" data-ball-serve ${isServeBall(ball) ? "checked" : ""}><span>Serve</span></label>
          <div class="ball-actions" role="group" aria-label="Ball actions">
            <button type="button" disabled title="Test ball unavailable until physical verification passes" aria-label="Test ball unavailable until physical verification passes"><span aria-hidden="true">▶</span></button>
            ${tabletMode ? "" : `<button type="button" data-variant-duplicate title="Add a variant by copying this ball" aria-label="Add a variant by copying this ball">${editorIcon("variant")}</button>`}
            <button type="button" class="danger-button" data-variant-delete title="${step.variants.length === 1 ? "Cannot delete the only ball variant" : "Delete this ball variant"}" aria-label="Delete this ball variant" ${step.variants.length === 1 ? "disabled" : ""}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"/></svg></button>
          </div>
        </div>
        ${tabletMode ? "" : renderPreviewOutcome(ballPreview(ball))}
      </section>`;
  }

  function renderPlacementReadout(point, label = "") {
    const side = point.xCm < -1 ? "Backhand" : point.xCm > 1 ? "Forehand" : "Middle";
    const depth = point.yCm < 46 ? "Deep" : point.yCm > 91 ? "Short" : "Half-long";
    return `<div class="placement-readout"><strong>${label ? `${label} · ` : ""}${depth} · ${side}</strong><span>${Math.abs(point.xCm).toFixed(0)} cm ${point.xCm < -1 ? "left" : point.xCm > 1 ? "right" : "centre"} · ${point.yCm.toFixed(0)} cm from ${label ? "end" : "player end"}</span></div>`;
  }

  function renderPreviewOutcome(result, label = outcomeLabel(result)) {
    return `<p class="preview-outcome ${result.ok ? "ok" : "warning"}"><strong>${escapeHtml(label)}</strong>${Number.isFinite(result.netClearanceCm) ? ` · net ${result.netClearanceCm.toFixed(1)} cm` : ""}</p>`;
  }

  function renderTabletReadout(ball) {
    const result = ballPreview(ball);
    const target = requestedPositions.get(ball);
    const firstBounce = result.ok && Number.isFinite(result.xCm) && Number.isFinite(result.yCm);
    const flight = result.ok
      ? (result.secondBounce ? "2 player-side bounces" : "1 player-side bounce")
      : outcomeLabel(result);
    return `<div class="tablet-placement-readout" role="group" aria-label="Placement and predicted flight" tabindex="0">
      ${target ? renderPlacementReadout(tablePointFromPosition(target), "Aim")
        : firstBounce ? renderPlacementReadout(result, "First bounce") : ""}
      ${renderPreviewOutcome(result, flight)}
      ${renderAimFit(ball)}
    </div>`;
  }

  function renderEditorActions(valid, compact = false, readout = "") {
    return `<footer class="editor-footer">${readout || (compact ? "" : `<span>${dirty ? "Unsaved changes" : "No unsaved changes"}</span>`)}<div>
      <button class="${compact ? "editor-icon-action" : ""}" type="button" data-editor-cancel aria-label="Cancel" title="Cancel">${editorIcon("cancel")}${compact ? "" : "Cancel"}</button>
      ${tabletMode ? `<button type="button" data-editor-save-as ${valid ? "" : "disabled"}>Save Program As</button>` : ""}
      <button class="${compact ? "editor-icon-action " : ""}primary-button" type="button" data-editor-save aria-label="Save program" title="Save program" ${valid && dirty ? "" : "disabled"}>${editorIcon("save")}${compact ? "" : '<span data-save-label>Save program</span>'}</button>
    </div></footer>`;
  }

  function render() {
    if (!draft) return;
    const program = currentProgram();
    if (program && !program.steps.some((step) => step.id === activeStepId)) setActiveFromProgram();
    if (tabletMode && program) assignTrayNumbers(program);
    const step = currentStep();
    const validation = validateDrill(draft);
    const populatedLevels = [1, 2, 3].filter((entry) => draft.programs[entry]);
    const sourceLevel = populatedLevels[0] ?? 1;
    const stepScroll = root.querySelector(".step-list")?.scrollTop ?? 0;
    const parameterScroll = root.querySelector(".editor-tablet-parameters")?.scrollTop ?? 0;
    root.innerHTML = `
      <div class="editor-shell ${tabletMode ? "editor-shell-tablet" : ""} ${!tabletMode && program && editorTab === "placement" ? "editor-shell-placement" : ""}">
        <header class="editor-header">${tabletMode ? `
          <h2 class="tablet-drill-title">${editingBuiltin() ? `<span class="eyebrow">${escapeHtml(draft.name)}</span>` : `<button class="eyebrow" type="button" data-editor-rename aria-label="Rename drill: ${escapeHtml(draft.name)}" title="Hold to rename drill">${escapeHtml(draft.name)}</button>`}</h2>` : `<span class="eyebrow">VDrill Editor</span><h2>${escapeHtml(draft.name)}</h2>`}
        <button class="icon-button" type="button" data-editor-close aria-label="Close visual drill editor" title="${tabletMode && editableSavedDrill() ? "Close · hold to delete drill" : "Close"}">${tabletMode ? editorIcon("cancel") : "×"}</button>
        <div class="editor-msync-actions" role="group" aria-label="${tabletMode ? "Copy and export actions" : "MSYNC copy actions"}">
          <button type="button" data-msync-copy="inline" title="Copy as MSYNC Inline · current editor settings for this level" aria-label="Copy as MSYNC Inline" ${program ? "" : "disabled"}><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M8 4H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3M17 2l5 5-10 10-5 1 1-5z"/></svg></button>
          <button type="button" data-msync-copy="reference" title="Copy MSYNC Reference · saved drill ID" aria-label="Copy MSYNC Reference" ${editableSavedDrill() ? "" : "disabled"}><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg></button>
          ${tabletMode ? `<button class="editor-icon-action" type="button" data-editor-export aria-label="Export drill" title="Export saved drill" ${editableSavedDrill() ? "" : "disabled"}>${editorIcon("export")}</button>` : ""}
        </div></header>
        <div class="editor-navigation">${tabletMode ? "" : `<div class="editor-view-tabs" role="tablist" aria-label="Editor view">${["placement", "parameters"].map(tab => `<button type="button" role="tab" id="editor-tab-${tab}" aria-controls="editor-view-${tab}" aria-selected="${editorTab === tab}" tabindex="${editorTab === tab ? 0 : -1}" data-editor-tab="${tab}">${tab === "placement" ? "Placement" : "Parameters"}</button>`).join("")}</div>`}
          <span data-msync-copy-status role="status">${escapeHtml(copyMessage)}</span>
          <textarea data-msync-copy-fallback aria-label="MSYNC text to copy" readonly ${copyFallback ? "" : "hidden"}>${escapeHtml(copyFallback)}</textarea>
        </div>
        ${program && tabletMode ? `
          <div class="editor-workspace editor-tablet-workspace">
            <div class="editor-tablet-sequence">
              ${renderBallSelector(program, step, activeVariant)}
              <div class="tablet-tray-actions">
                <button class="editor-icon-action" type="button" data-variant-duplicate title="Add a variant by copying this ball" aria-label="Add variant">${editorIcon("variant")}</button>
                ${renderOrderToggle()}
                <button type="button" class="editor-icon-action" data-step-duplicate aria-label="Duplicate ball" title="Duplicate ball" ${program.steps.length >= DRILL_STEP_LIMIT ? "disabled" : ""}>${editorIcon("duplicate")}</button>
                <button type="button" class="editor-icon-action danger-button" data-step-delete aria-label="Delete ball" title="Delete ball" ${canDeleteStep(program, step) ? "" : "disabled"}>${editorIcon("delete")}</button>
              </div>
            </div>
            <div class="editor-placement-view">${renderTable(program, step, activeVariant, validation.valid)}</div>
            <div class="editor-parameters-view editor-tablet-parameters">${renderBallControls(program, step)}</div>
          </div>
        ` : program ? `
          <div class="editor-workspace editor-tabbed-workspace">
            <div id="editor-view-placement" class="editor-placement-view" role="tabpanel" aria-labelledby="editor-tab-placement" ${editorTab === "placement" ? "" : "hidden"}>${renderBallSelector(program, step, activeVariant)}${renderTable(program, step, activeVariant, validation.valid)}</div>
            <div id="editor-view-parameters" class="editor-parameters-view" role="tabpanel" aria-labelledby="editor-tab-parameters" ${editorTab === "parameters" ? "" : "hidden"}>${renderStepList(program, step)}${renderBallControls(program, step)}</div>
          </div>
        ` : `<section class="editor-empty"><span class="editor-empty-icon">${level}</span><h3>Level ${level} has no program yet</h3><p>Start from Level ${sourceLevel}, then adjust its steps and ball parameters.</p><button class="primary-button" type="button" data-editor-create-level="${sourceLevel}">Create from Level ${sourceLevel}</button></section>`}
        ${tabletMode ? `<div class="editor-toast" role="status" aria-atomic="true" ${toast ? "" : "hidden"}>${escapeHtml(toast)}</div>` : ""}
        <p class="dialog-result" role="alert">${validation.valid ? "" : escapeHtml(validation.issues[0]?.message ?? "Program is invalid")}</p>
        ${tabletMode || !program || editorTab === "parameters" ? renderEditorActions(validation.valid, false, tabletMode && step ? renderTabletReadout(step.variants[activeVariant]) : "") : ""}
      </div>`;
    bind();
    const tabletParameters = root.querySelector(".editor-tablet-parameters");
    if (tabletParameters) tabletParameters.scrollTop = parameterScroll;
    revealSelectedBall();
    if (editorTab === "parameters") {
      const list = root.querySelector(".step-list");
      const selected = list?.querySelector('[aria-pressed="true"]');
      if (selected) {
        list.scrollTop = stepScroll;
        const listBounds = list.getBoundingClientRect();
        const bounds = selected.getBoundingClientRect();
        if (bounds.top < listBounds.top) list.scrollTop += bounds.top - listBounds.top;
        else if (bounds.bottom > listBounds.bottom) list.scrollTop += bounds.bottom - listBounds.bottom;
      }
    }
  }

  function revealSelectedBall() {
    if (!tabletMode && editorTab !== "placement") return;
    const selected = root.querySelector('[data-placement-picker] [aria-pressed="true"]');
    selected?.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (tabletMode && selected?.nextElementSibling?.matches("[data-editor-add-step]")) {
      selected.nextElementSibling.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    updatePickerArrows();
  }

  function updatePickerArrows() {
    const picker = root.querySelector("[data-placement-picker]");
    if (!picker) return;
    const [previous, next] = root.querySelectorAll("[data-picker-scroll]");
    previous.disabled = picker.scrollLeft <= 1;
    next.disabled = picker.scrollLeft + picker.clientWidth >= picker.scrollWidth - 1;
  }

  function updateBall(field, value, redraw = true) {
    const step = currentStep();
    if (!step) return;
    const ball = step.variants[activeVariant];
    const ranges = { speed: [0, 10], spin: [0, spinLimitForSpeed(ball.speed)], height: [-50, 100], drop: [-10, 10], bpm: [30, 90], repetitions: [1, 100] };
    if (field === "scatter") {
      step.scatter = clamp(value, 0, Math.min(...step.variants.map(entry => 10 - Math.abs(entry.drop))));
      markDirty();
      if (redraw) render();
      return;
    }
    requestedPositions.delete(ball);
    ball[field] = clamp(value, ...ranges[field]);
    if (field === "speed") ball.spin = Math.min(ball.spin, spinLimitForSpeed(ball.speed));
    if (field === "drop") step.scatter = Math.min(step.scatter, Math.max(0, Math.min(...step.variants.map((entry) => 10 - Math.abs(entry.drop)))));
    if (["bpm", "repetitions", "height"].includes(field)) ball[field] = Math.round(ball[field]);
    markDirty();
    if (redraw) render();
  }

  function placeActiveBall(position) {
    const step = currentStep();
    if (!step) return;
    const target = { x: clamp(position.x, 2, 98), y: clamp(position.y, 52, 98) };
    const point = tablePointFromPosition(target);
    const fit = fitBallToTarget(step.variants[activeVariant], point, draft.robotPosition, { scatter: step.scatter, calibration: placementProfile() });
    step.variants[activeVariant] = mutableBall(fit.ball);
    requestedPositions.set(step.variants[activeVariant], target);
    aimFits.set(step.variants[activeVariant], fit);
    markDirty();
    render();
  }

  function clearToast() {
    clearTimeout(toastTimer);
    toast = "";
  }

  function showToast(message) {
    clearToast();
    toast = message;
    const popup = root.querySelector(".editor-toast");
    popup.hidden = false;
    popup.textContent = message;
    toastTimer = setTimeout(() => {
      toast = "";
      const current = root.querySelector(".editor-toast");
      if (current) { current.hidden = true; current.textContent = ""; }
    }, 3000);
  }

  function bindHold(button, onHold, onClick) {
    let timer;
    let held = false;
    let start;
    const cancel = () => { clearTimeout(timer); start = null; };
    const hold = () => {
      cancel();
      if (held || !button.isConnected || !dialog.open) return;
      held = true;
      onHold();
    };
    button.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0) return;
      held = false;
      start = [event.clientX, event.clientY];
      timer = setTimeout(hold, 550);
    });
    button.addEventListener("pointermove", event => {
      if (start && Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 10) cancel();
    });
    for (const type of ["pointerup", "pointerleave", "pointercancel"]) button.addEventListener(type, cancel);
    button.addEventListener("contextmenu", event => { event.preventDefault(); hold(); });
    button.addEventListener("keydown", event => {
      if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
      event.preventDefault();
      held = false;
      hold();
    });
    button.addEventListener("click", event => {
      if (held && event.detail) { held = false; event.preventDefault(); return; }
      onClick?.(event);
    });
  }


  function openNameDialog(title, initialName, submitLabel, onSubmit) {
    if (writing) return;
    const prompt = document.createElement("dialog");
    prompt.className = "drill-dialog editor-name-prompt";
    prompt.setAttribute("aria-label", title);
    prompt.innerHTML = `<form>
      <div class="dialog-heading"><h2>${title}</h2><button class="icon-button" type="button" data-name-cancel aria-label="Close">${editorIcon("cancel")}</button></div>
      <label>Name<input name="name" maxlength="40" required autofocus value="${escapeHtml(initialName)}"></label>
      <p class="dialog-result" role="alert"></p>
      <div class="dialog-actions">
        <button type="button" data-name-cancel>Cancel</button>
        <button class="primary-button" type="submit">${submitLabel}</button>
      </div>
    </form>`;
    const form = prompt.querySelector("form");
    prompt.querySelectorAll("[data-name-cancel]").forEach(button => button.addEventListener("click", () => prompt.close()));
    prompt.addEventListener("cancel", event => { if (writing) event.preventDefault(); });
    prompt.addEventListener("close", () => prompt.remove());
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (writing) return;
      const name = form.elements.name.value.trim();
      if (!name) { form.elements.name.focus(); return; }
      writing = true;
      for (const button of form.querySelectorAll("button")) button.disabled = true;
      try {
        const afterClose = await onSubmit(name);
        prompt.close();
        await afterClose?.();
      } catch (error) {
        prompt.querySelector("[role=alert]").textContent = error.message;
        for (const button of form.querySelectorAll("button")) button.disabled = false;
      } finally { writing = false; }
    });
    dialog.append(prompt);
    prompt.showModal();
    form.elements.name.select();
  }

  function renameDrill() {
    openNameDialog("Rename drill", draft.name, "Rename", name => () => {
      if (name === draft.name) return;
      draft.name = name;
      markDirty();
      render();
      root.querySelector("[data-editor-rename]")?.focus();
    });
  }

  function saveProgramAs() {
    openNameDialog("Save Program As", `${draft.name.slice(0, 35)} copy`, "Save as", async name => {
      const changes = { name, programs: draft.programs, random: draft.random, robotPosition: draft.robotPosition };
      const saved = editingBuiltin()
        ? await service.copyBuiltin({ ...draft, ...changes }, getCustomGroup(), name)
        : stored ? await service.saveEditorAs(stored.id, changes) : await service.create({ ...changes, group: draft.group });
      return async () => {
        dirty = false;
        dialog.close();
        await onSaved?.(saved);
      };
    });
  }

  async function deleteDrill() {
    if (!editableSavedDrill() || writing || !await confirmAction(`Delete “${stored.name}”? This deletes the drill and discards any unsaved changes.`, { title: "Delete drill", confirmLabel: "Delete", danger: true })) return;
    writing = true;
    try {
      await service.delete(stored.id);
      dirty = false;
      dialog.close();
      await onDeleted?.(stored.id);
    } catch (error) {
      root.querySelector("[role=alert]").textContent = error.message;
    } finally { writing = false; }
  }

  async function requestClose() {
    if (writing) return;
    if (!dirty) { dialog.close(); return; }
    if (!tabletMode) {
      if (await confirmAction("Close the visual editor without saving your changes?", { title: "Unsaved changes", confirmLabel: "Discard", danger: true })) {
        dirty = false;
        dialog.close();
      }
      return;
    }
    const save = root.querySelector("[data-editor-save]");
    const prompt = document.createElement("dialog");
    prompt.className = "drill-dialog editor-close-prompt";
    prompt.setAttribute("aria-label", "Unsaved drill changes");
    prompt.innerHTML = `<form method="dialog">
      <h2>Save changes?</h2>
      <p>${save.disabled ? "Fix the validation issue before saving, or discard your changes." : "Choose what to do with your unsaved drill changes."}</p>
      <div class="dialog-actions">
        <button value="cancel" autofocus>Cancel</button>
        <button value="discard">Discard</button>
        <button value="save" class="primary-button" ${save.disabled ? "disabled" : ""}>Save</button>
      </div>
    </form>`;
    prompt.addEventListener("close", () => {
      const choice = prompt.returnValue;
      prompt.remove();
      if (choice === "save") save.click();
      if (choice === "discard") { dirty = false; dialog.close(); }
    });
    dialog.append(prompt);
    prompt.showModal();
  }

  function canDeleteStep(program, step) {
    return program.steps.length > 1
      && (!step.enabled || program.steps.some((entry) => entry !== step && entry.enabled));
  }

  function deleteSelection(wholeStep) {
    const program = currentProgram();
    const step = currentStep();
    if (!wholeStep && step.variants.length > 1) {
      step.variants.splice(activeVariant, 1);
      activeVariant = Math.min(activeVariant, step.variants.length - 1);
    } else {
      if (!canDeleteStep(program, step)) return;
      const index = program.steps.indexOf(step);
      program.steps.splice(index, 1);
      activeStepId = program.steps[Math.min(index, program.steps.length - 1)].id;
      activeVariant = 0;
    }
    markDirty();
    render();
  }

  function moveStep(stepId, targetIndex) {
    const { steps } = currentProgram();
    const sourceIndex = steps.findIndex(step => step.id === stepId);
    if (sourceIndex < 0 || targetIndex < 0 || targetIndex >= steps.length || targetIndex === sourceIndex) return false;
    const [step] = steps.splice(sourceIndex, 1);
    steps.splice(targetIndex, 0, step);
    markDirty();
    render();
    if (tabletMode) showToast(`Ball ${currentProgram().metadata.tabletBallNumbers[stepId]} moved to position ${targetIndex + 1}.`);
    return true;
  }

  function bindTrayReordering(picker) {
    let drag;
    let suppressClick = false;
    picker.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0) return;
      suppressClick = false;
      const ball = event.target.closest("[data-preview-step]");
      if (!ball) return;
      drag = { ball, pointerId: event.pointerId, startX: event.clientX, target: null };
      ball.setPointerCapture(event.pointerId);
    });
    picker.addEventListener("pointermove", event => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      if (!suppressClick && Math.abs(event.clientX - drag.startX) < 8) return;
      if (!suppressClick) {
        suppressClick = true;
        drag.ball.classList.add("tray-dragging");
      }
      const bounds = picker.getBoundingClientRect();
      if (event.clientX < bounds.left + 18) picker.scrollLeft -= 16;
      if (event.clientX > bounds.right - 18) picker.scrollLeft += 16;
      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-preview-step]");
      drag.target?.classList.remove("tray-drop-target");
      drag.target = target && picker.contains(target) && target.dataset.previewStep !== drag.ball.dataset.previewStep ? target : null;
      drag.target?.classList.add("tray-drop-target");
    });
    const finishDrag = event => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const { ball, target } = drag;
      drag = null;
      ball.classList.remove("tray-dragging");
      target?.classList.remove("tray-drop-target");
      if (event.type !== "pointerup" || !target) return;
      const index = currentProgram().steps.findIndex(step => step.id === target.dataset.previewStep);
      moveStep(ball.dataset.previewStep, index);
    };
    picker.addEventListener("pointerup", finishDrag);
    picker.addEventListener("pointercancel", finishDrag);
    picker.addEventListener("lostpointercapture", event => {
      if (event.target === drag?.ball) finishDrag(event);
    });
    picker.addEventListener("click", event => {
      if (suppressClick && event.detail) {
        event.preventDefault();
        event.stopPropagation();
        suppressClick = false;
      }
    }, true);
  }

  function bind() {
    const picker = root.querySelector("[data-placement-picker]");
    const arrows = root.querySelectorAll("[data-picker-scroll]");
    if (picker) {
      if (tabletMode) bindTrayReordering(picker);
      picker.addEventListener("scroll", updatePickerArrows, { passive: true });
      arrows.forEach((button) => button.addEventListener("click", () => {
        picker.scrollBy({ left: Number(button.dataset.pickerScroll) * picker.clientWidth, behavior: "smooth" });
      }));
    }
    root.querySelectorAll("[data-editor-tab]").forEach(button => {
      button.addEventListener("click", () => { editorTab = button.dataset.editorTab; render(); root.querySelector(`[data-editor-tab="${editorTab}"]`)?.focus(); });
      button.addEventListener("keydown", event => {
        if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
        event.preventDefault(); editorTab = editorTab === "placement" ? "parameters" : "placement"; render(); root.querySelector(`[data-editor-tab="${editorTab}"]`)?.focus();
      });
    });
    root.querySelectorAll("[data-msync-copy]").forEach((button) => button.addEventListener("click", async () => {
      const sourceDraft = draft;
      try {
        const text = button.dataset.msyncCopy === "inline" ? createMsyncInlineBlock(draft, level) : createMsyncReference(stored);
        try {
          if (!globalThis.navigator?.clipboard?.writeText) throw new Error("Clipboard unavailable");
          await globalThis.navigator.clipboard.writeText(text);
          if (draft !== sourceDraft || !dialog.open) return;
          copyMessage = tabletMode ? "" : "Copied to clipboard";
          copyFallback = "";
          if (tabletMode) {
            const fallback = root.querySelector("[data-msync-copy-fallback]");
            fallback.hidden = true;
            root.querySelector("[data-msync-copy-status]").textContent = "";
            showToast("Copied to clipboard");
            return;
          }
        } catch {
          if (draft !== sourceDraft || !dialog.open) return;
          copyFallback = text; copyMessage = "Select and copy the text below";
        }
      } catch (error) { copyMessage = error.message; copyFallback = ""; }
      render();
      const fallback = root.querySelector("[data-msync-copy-fallback]");
      if (copyFallback && fallback) { fallback.focus(); fallback.select(); }
    }));
    root.querySelector("[data-editor-export]")?.addEventListener("click", async () => {
      if (!editableSavedDrill()) return;
      const id = stored.id;
      try {
        await onExport?.(id);
        if (dialog.open && stored.id === id) showToast("Saved drill exported");
      } catch (error) {
        root.querySelector("[role=alert]").textContent = error.message;
      }
    });
    const closeButton = root.querySelector("[data-editor-close]");
    if (tabletMode) {
      const title = root.querySelector("[data-editor-rename]");
      if (title) bindHold(title, renameDrill, event => { if (!event.detail) renameDrill(); });
      if (closeButton && editableSavedDrill()) bindHold(closeButton, deleteDrill, requestClose);
      else closeButton?.addEventListener("click", requestClose);
      root.querySelector("[data-editor-save-as]")?.addEventListener("click", saveProgramAs);
    } else {
      closeButton?.addEventListener("click", requestClose);
    }
    root.querySelector("[data-editor-cancel]")?.addEventListener("click", requestClose);
    root.querySelectorAll("[data-editor-level]").forEach((button) => button.addEventListener("click", () => { level = Number(button.dataset.editorLevel); if (editingBuiltin()) draft.random = editedOrders[level] ?? builtinOrders[level] ?? stored.random; setActiveFromProgram(); render(); }));
    root.querySelector("[data-editor-random]")?.addEventListener("click", () => {
      draft.random = !draft.random;
      if (editingBuiltin()) editedOrders[level] = draft.random;
      markDirty();
      render();
      root.querySelector("[data-editor-random]")?.focus?.();
    });
    root.querySelectorAll("[data-robot-position]:not(:disabled)").forEach((button) => button.addEventListener("click", () => { draft.robotPosition = button.dataset.robotPosition; requestedPositions = new WeakMap(); markDirty(); render(); }));
    root.querySelector("[data-editor-create-level]")?.addEventListener("click", (event) => { draft.programs[level] = programCopy(draft.programs[Number(event.currentTarget.dataset.editorCreateLevel)]); markDirty(); setActiveFromProgram(); render(); });
    root.querySelector("[data-editor-copy-level]")?.addEventListener("click", async (event) => {
      const sourceLevel = Number(event.currentTarget.dataset.editorCopyLevel);
      if (!await confirmAction(`Replace Level ${level} with a copy of Level ${sourceLevel}?`, { title: "Copy level", confirmLabel: "Replace" })) return;
      draft.programs[level] = programCopy(draft.programs[sourceLevel]);
      markDirty(); setActiveFromProgram(); render();
    });
    root.querySelector("[data-editor-clear-level]")?.addEventListener("click", async () => {
      if (!await confirmAction(`Clear the Level ${level} program?`, { title: "Clear level", confirmLabel: "Clear", danger: true })) return;
      draft.programs[level] = null;
      markDirty(); setActiveFromProgram(); render();
    });
    root.querySelectorAll("[data-edit-scope]").forEach((button) => button.addEventListener("click", () => {
      bulkEditing = button.dataset.editScope === "all";
      render();
      root.querySelector(`[data-edit-scope="${button.dataset.editScope}"]`)?.focus();
    }));
    root.querySelector("[data-bulk-parameters]")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      const speed = Number(fields.get("speed"));
      const spin = Number(fields.get("spin"));
      const bpm = Number(fields.get("bpm"));
      if (speed || spin || bpm) {
        for (const step of currentProgram().steps) {
          for (const ball of step.variants) {
            if (speed || spin) requestedPositions.delete(ball);
            ball.speed = clamp(ball.speed + speed, 0, 10);
            ball.spin = clamp(ball.spin + spin, 0, spinLimitForSpeed(ball.speed));
            ball.bpm = clamp(ball.bpm + bpm, 30, 90);
          }
        }
        markDirty();
      }
      bulkEditing = false;
      render();
    });
    root.querySelectorAll("[data-editor-step]").forEach((button) => button.addEventListener("click", () => { activeStepId = button.dataset.editorStep; activeVariant = 0; render(); }));
    root.querySelectorAll("[data-preview-step]").forEach((button) => {
      button.addEventListener("click", () => { activeStepId = button.dataset.previewStep; activeVariant = Number(button.dataset.previewVariant); render(); });
      button.addEventListener("keydown", (event) => {
        if (button.dataset.previewStep !== activeStepId || Number(button.dataset.previewVariant) !== activeVariant || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
        event.preventDefault();
        const result = ballPreview(currentStep().variants[activeVariant]);
        const requested = requestedPositions.get(currentStep().variants[activeVariant]) ?? previewPosition(result);
        const position = toDisplay(requested);
        const delta = event.shiftKey ? 5 : 2;
        if (event.key === "ArrowLeft") position.x -= delta;
        if (event.key === "ArrowRight") position.x += delta;
        if (event.key === "ArrowUp") position.y -= delta;
        if (event.key === "ArrowDown") position.y += delta;
        placeActiveBall(fromDisplay(position));
        root.querySelector(`.preview-marker.selected`)?.focus();
      });
    });
    const grid = root.querySelector("[data-placement-grid]");
    const gridToggle = root.querySelector("[data-grid-toggle]");
    if (grid) grid.toggleAttribute("hidden", !showPlacementGrid);
    gridToggle?.addEventListener("click", () => {
      showPlacementGrid = !showPlacementGrid;
      gridToggle.setAttribute("aria-pressed", String(showPlacementGrid));
      grid.toggleAttribute("hidden", !showPlacementGrid);
    });
    const table = root.querySelector("[data-placement-table]");
    if (table) {
      let drag = null;
      const positionFromEvent = (event) => {
        const bounds = table.getBoundingClientRect();
        return fromDisplay({ x: ((event.clientX - bounds.left) / bounds.width) * 100, y: ((event.clientY - bounds.top) / bounds.height) * 100 });
      };
      const showTarget = (position) => {
        const x = Math.min(98, Math.max(2, position.x));
        const y = Math.min(98, Math.max(52, position.y));
        const display = toDisplay({ x, y });
        const target = table.querySelector("[data-placement-target]");
        const line = table.querySelector("[data-placement-line]");
        if (target) { target.style.left = `${display.x}%`; target.style.top = `${display.y}%`; target.classList.add("requested"); }
        line?.setAttribute("x2", x); line?.setAttribute("y2", y);
        const [horizontal, vertical] = table.querySelectorAll(".placement-coordinate");
        horizontal?.setAttribute("y1", y); horizontal?.setAttribute("y2", y); horizontal?.setAttribute("x2", x);
        vertical?.setAttribute("x1", x); vertical?.setAttribute("x2", x); vertical?.setAttribute("y1", y);
        const point = tablePointFromPosition({ x, y });
        const xValue = root.querySelector(".coordinate-x");
        const yValue = root.querySelector(".coordinate-y");
        if (xValue) { xValue.style.left = `${display.x}%`; xValue.textContent = (tabletMode ? point.yCm : point.xCm).toFixed(0); }
        if (yValue) { yValue.style.top = `${display.y}%`; yValue.textContent = (tabletMode ? point.xCm : point.yCm).toFixed(0); }
        return display;
      };
      table.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        const marker = event.target.closest?.("[data-preview-step]");
        if (drag) return;
        event.preventDefault();
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, marker, moved: false };
        table.setPointerCapture(event.pointerId);
        if (!marker) showTarget(positionFromEvent(event));
      });
      table.addEventListener("pointermove", (event) => {
        if (drag?.id !== event.pointerId) return;
        drag.moved ||= Math.hypot(event.clientX - drag.x, event.clientY - drag.y) >= 4;
        if (!drag.moved && drag.marker) return;
        const { x, y } = showTarget(positionFromEvent(event));
        if (drag.marker) {
          drag.marker.style.left = `${x}%`;
          drag.marker.style.top = `${y}%`;
        }
      });
      table.addEventListener("pointerup", (event) => {
        if (drag?.id !== event.pointerId) return;
        const { marker, moved } = drag;
        drag = null;
        event.preventDefault();
        if (marker) {
          activeStepId = marker.dataset.previewStep;
          activeVariant = Number(marker.dataset.previewVariant);
        }
        if (!marker || moved) placeActiveBall(positionFromEvent(event));
        else render();
      });
      for (const type of ["pointercancel", "lostpointercapture"]) {
        table.addEventListener(type, (event) => {
          if (drag?.id !== event.pointerId) return;
          drag = null;
          render();
        });
      }
    }
    root.querySelectorAll("[data-editor-add-step]").forEach((button) => button.addEventListener("click", () => {
      const program = currentProgram();
      const step = inheritedStep(program.steps.at(-1));
      program.steps.push(step); activeStepId = step.id; activeVariant = 0; markDirty(); render();
    }));
    root.querySelector("[data-step-enabled]")?.addEventListener("change", (event) => { currentStep().enabled = event.target.checked; markDirty(); render(); });
    const setServe = (serve) => {
      const ball = currentStep().variants[activeVariant];
      requestedPositions.delete(ball);
      ball.height = serve ? -30 : 35;
      markDirty();
      render();
    };
    root.querySelector("[data-ball-serve]")?.addEventListener("change", (event) => setServe(event.target.checked));
    root.querySelector("[data-placement-serve]")?.addEventListener("click", () => {
      setServe(!isServeBall(currentStep().variants[activeVariant]));
      root.querySelector("[data-placement-serve]")?.focus?.();
    });
    root.querySelector("[data-step-scatter]")?.addEventListener(tabletMode ? "change" : "input", event => updateBall("scatter", event.target.value));
    root.querySelectorAll("[data-range-value]").forEach(input => {
      const field = input.dataset.rangeValue;
      const original = input.value;
      const commit = (redraw = true) => {
        if (!Number.isFinite(input.valueAsNumber)) {
          input.value = original;
          return;
        }
        if (input.value === original) return false;
        updateBall(field, input.valueAsNumber, redraw);
        return true;
      };
      input.addEventListener("change", () => {
        if (!commit(false)) return;
        // Let a click that caused the blur finish before replacing its target.
        const redraw = () => {
          clearTimeout(timer);
          document.removeEventListener("click", redraw);
          if (!input.isConnected) return;
          const focusedField = document.activeElement?.dataset.rangeValue;
          render();
          if (focusedField) root.querySelector(`[data-range-value="${focusedField}"]`)?.focus({ preventScroll: true });
        };
        const timer = setTimeout(redraw, 350);
        document.addEventListener("click", redraw, { once: true });
      });
      input.addEventListener("keydown", event => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        commit();
        root.querySelector(`[data-range-value="${field}"]`)?.focus({ preventScroll: true });
      });
    });
    if (tabletMode) root.querySelectorAll(".tablet-range input[type=range]").forEach(slider => {
      slider.addEventListener("input", () => { slider.nextElementSibling.value = slider.value; });
    });
    root.querySelectorAll("[data-step-move]").forEach((button) => button.addEventListener("click", () => {
      const program = currentProgram();
      const index = program.steps.findIndex((step) => step.id === activeStepId);
      if (moveStep(activeStepId, index + Number(button.dataset.stepMove))) {
        const repeat = root.querySelector(`[data-step-move="${button.dataset.stepMove}"]:not(:disabled)`);
        (repeat ?? root.querySelector("[data-step-move]:not(:disabled)"))?.focus();
      }
    }));
    root.querySelector("[data-step-duplicate]")?.addEventListener("click", () => {
      const program = currentProgram();
      const index = program.steps.findIndex((step) => step.id === activeStepId);
      const copy = { ...clone(program.steps[index]), id: createId("step") };
      program.steps.splice(index + 1, 0, copy); activeStepId = copy.id; markDirty(); render();
    });
    root.querySelector("[data-step-delete]")?.addEventListener("click", () => deleteSelection(true));
    root.querySelector("[data-placement-delete]")?.addEventListener("click", () => deleteSelection(false));
    root.querySelectorAll("[data-editor-variant]").forEach((button) => button.addEventListener("click", () => { activeVariant = Number(button.dataset.editorVariant); render(); }));
    root.querySelector("[data-variant-add]")?.addEventListener("click", () => { const step = currentStep(); step.variants.push(mutableBall()); activeVariant = step.variants.length - 1; markDirty(); render(); });
    root.querySelectorAll("[data-variant-duplicate]").forEach((button) => button.addEventListener("click", () => {
      const step = currentStep();
      step.variants.push(clone(step.variants[activeVariant]));
      activeVariant = step.variants.length - 1;
      markDirty();
      render();
    }));
    root.querySelector("[data-variant-delete]")?.addEventListener("click", () => deleteSelection(false));
    const setSpinType = type => {
      const ball = currentStep().variants[activeVariant];
      requestedPositions.delete(ball);
      ball.type = type;
      markDirty();
      render();
    };
    root.querySelectorAll("[data-ball-type]").forEach(button => {
      button.addEventListener("click", () => setSpinType(button.dataset.ballType));
    });
    root.querySelector("[data-spin-toggle]")?.addEventListener("click", () => {
      setSpinType(currentStep().variants[activeVariant].type === "top" ? "back" : "top");
      root.querySelector("[data-spin-toggle]")?.focus({ preventScroll: true });
    });
    root.querySelectorAll("[data-ball-field]").forEach(input => {
      const field = input.dataset.ballField;
      input.addEventListener("change", () => {
        if (tabletMode && dialog.querySelector(".editor-value-prompt[open]")) return;
        updateBall(field, input.value);
        const view = root.querySelector(tabletMode ? ".editor-tablet-workspace" : `#editor-view-${editorTab}`);
        view?.querySelector(`[data-ball-field="${field}"]`)?.focus();
      });
    });
    root.querySelector("[data-editor-save]")?.addEventListener("click", async () => {
      if (writing) return;
      writing = true;
      const button = root.querySelector("[data-editor-save]");
      button.disabled = true; button.setAttribute?.("aria-busy", "true");
      const label = button.querySelector?.("[data-save-label]");
      if (label) label.textContent = "Saving…";
      try {
        const changes = { programs: draft.programs, random: draft.random, robotPosition: draft.robotPosition };
        const saved = editingBuiltin()
          ? await saveBuiltin(stored, { ...changes, randomByLevel: editedOrders })
          : stored ? await service.saveEditor(stored.id, { ...changes, name: draft.name === stored.name ? undefined : draft.name })
          : await service.create({ ...changes, name: draft.name, group: draft.group });
        stored = saved; draft = clone(saved); dirty = false; dialog.close(); await onSaved?.(saved);
      } catch (error) {
        button.disabled = false; button.removeAttribute?.("aria-busy");
        if (label) label.textContent = "Save program";
        root.querySelector("[role=alert]").textContent = error.message;
      } finally { writing = false; }
    });
  }

  dialog.addEventListener("close", clearToast);
  dialog.addEventListener("cancel", (event) => { event.preventDefault(); requestClose(); });

  async function openDraft(programDraft, savedDrill, initialLevel, randomByLevel = {}) {
    const positions = ["middle", "left", "right"];
    const profiles = await Promise.all(positions.map(position => getCalibration(position)));
    calibrationProfiles = Object.fromEntries(positions.map((position, index) => [
      position, profiles[index]?.tableSetup?.robotPosition === position || position === "middle" ? profiles[index] : null,
    ]));
    tabletMode = isTabletMode();
    stored = savedDrill;
    draft = programDraft;
    level = initialLevel;
    builtinOrders = randomByLevel;
    editedOrders = {};
    if (editingBuiltin()) draft.random = builtinOrders[level] ?? stored.random;
    requestedPositions = new WeakMap();
    bulkEditing = false;
    copyMessage = "";
    copyFallback = "";
    clearToast();
    dirty = !stored;
    setActiveFromProgram();
    render();
    dialog.showModal();
    revealSelectedBall();
  }

  return Object.freeze({
    async open(id, initialLevel = 1) {
      const savedDrill = await service.get(id);
      if (!savedDrill) throw new Error("Custom drill was not found");
      await openDraft(clone(savedDrill), savedDrill, initialLevel);
    },
    async openBuiltin(drill, initialLevel, randomByLevel) {
      await openDraft(clone(drill), drill, initialLevel, randomByLevel);
    },
    async openNew(details) {
      await openDraft(service.newEditorDraft(details), null, 1);
    },
  });
}
