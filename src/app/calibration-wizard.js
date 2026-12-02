import { confirmAction } from "./themed-dialog.js";
import { AdaptiveCalibrationPlan } from "../domain/calibration/adaptive-plan.js";
import { CALIBRATION_SETUPS } from "../domain/calibration/trainer-physics.js";
import { createBall } from "../domain/drills/schema.js";
import { STANDARD_CALIBRATION_PLAN, summarizeQuickCheck } from "../domain/calibration/calculation.js";
import { previewCalibratedBall } from "../domain/drills/preview.js";
import { BATCH_SIZE, gridForLanding, plannerResult, quadrantCenter, summarizeBatch, validLanding } from "../domain/calibration/manual-grid.js";
import { createId } from "../domain/shared/id.js";

const clone = (value) => structuredClone(value);
const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));
const escapeHtml = (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
const xPercent = (x) => clamp(((x + 76.25) / 152.5) * 100, 0, 100);
const yPercent = (y) => clamp(((137 - y) / 137) * 100, 0, 100);

function predictedPoint(test, robotPosition, profile = null) {
  const result = previewCalibratedBall(test.ball, robotPosition, profile);
  if (result.ok && Number.isFinite(result.xCm) && Number.isFinite(result.yCm)) return { xCm: result.xCm, yCm: result.yCm };
  return null;
}

function tableHtml(predicted, enabled) {
  return `<div class="calibration-table" aria-label="Player half, viewed from your end line">
    <div class="calibration-zones">${Array.from({ length: 64 }, (_, index) => {
      const zone = index + 1;
      return `<div class="calibration-zone" data-zone="${zone}"><button class="cal-zone-picker" data-cal-zone="${zone}" aria-label="Zone ${zone}" ${enabled ? "" : "disabled"}>${zone}</button>
        <span class="cal-zone-number" aria-hidden="true">${zone}</span>
        <div class="cal-direct-quadrants">${quadrantButtons(zone, enabled)}</div></div>`;
    }).join("")}</div>
    ${predicted ? `<span class="calibration-target" style="left:${xPercent(predicted.xCm)}%;top:${yPercent(predicted.yCm)}%" title="Predicted landing"></span>` : ""}
    <span class="calibration-actual" hidden title="Observed landing"></span>
  </div>`;
}

function quadrantButtons(zone, enabled) {
  return Array.from({ length: 4 }, (_, index) => `<button type="button" data-cal-quadrant="${index + 1}" data-quadrant-zone="${zone}" aria-label="Zone ${zone}, quadrant ${index + 1}" ${enabled ? "" : "disabled"}>${index + 1}</button>`).join("");
}

const placementInstructions = position => position === "middle"
  ? "Place the robot centered and flush with the end line, facing straight ahead with its head at 0°."
  : "Viewed from your end, place the robot 60 cm " + position + " of the centre line, flush with the opposite end line. Aim toward the centre of your end line.";

const outcomeLabels = {
  landed: "Landed", net: "Net", long: "Long", "wide-left": "Wide L", "wide-right": "Wide R", unseen: "Not seen",
};
const asResult = entry => ({ result: plannerResult(entry.outcome), x: entry.actual?.xCm, y: entry.actual?.yCm, second: entry.secondBounce });

export function createCalibrationWizard({ dialog, root, service, onFire, onStop, onSaved, isTabletMode = () => false }) {
  let profile = null;
  let quick = false;
  let stage = "setup";
  let mode = "standard";
  let setup = { name: "Default calibration", robotPosition: "middle", ballNotes: "", headOffset: 0 };
  let tests = [];
  let planner = null;
  let pending = null;
  let saving = false;
  let shotState = "ready";
  let shotMessage = "";
  let index = 0;
  let observations = [];
  let actual = null;
  let outcome = "landed";
  let dirty = false;
  let batchId, batchStart, source, secondBounce, edge, skips, history;
  let predictionVisible = false;
  let fireToken = 0;
  let closing = false;

  function resetMeasurement() {
    actual = null;
    outcome = "landed";
    source = "manual";
    secondBounce = null;
    edge = false;
  }
  function beginBatch() {
    batchId = createId("batch");
    batchStart = observations.length;
    nextObservation();
  }
  function remember(action, advanced) {
    history.push({ action, advanced, index, batchId, batchStart, shotState, actual, outcome, source, secondBounce, edge });
  }

  function current() {
    if (!planner) return tests[index];
    return { id: `trainer-${pending.step}-${pending.n}`, name: pending.label,
      ball: createBall({ ...pending.ball, bpm: 60 }), kind: pending.kind };
  }
  function currentPrediction() {
    if (!planner) {
      const test = current();
      const prediction = predictedPoint(test, setup.robotPosition, profile);
      return profile?.physicsModel ? prediction : prediction ?? clone(test.target);
    }
    return pending.pred.ok ? { xCm: pending.pred.x, yCm: pending.pred.y } : null;
  }
  function nextObservation() {
    shotState = "ready";
    shotMessage = "";
    if (planner) pending = planner.next();
    stage = (planner ? pending : tests[index]) ? "observe" : "review";
    render();
  }
  function undoObservation() {
    if (shotState !== "ready") return;
    const previous = history.pop();
    if (!previous) return;
    if (previous.action === "record") observations.pop();
    else skips.pop();
    if (planner && previous.advanced) pending = planner.undo();
    ({ index, batchId, batchStart, shotState, actual, outcome, source, secondBounce, edge } = previous);
    dirty = Boolean(history.length) || shotState === "observe";
    stage = "observe";
    shotMessage = "";
    render();
  }

  async function requestClose() {
    if (saving || closing || shotState === "stopping") return;
    closing = true;
    try {
      if (["firing", "stop-failed"].includes(shotState) && !(await stopShot())) return;
      if (dirty && !await confirmAction("Close calibration without saving these observations?", { title: "Unsaved calibration", confirmLabel: "Discard", danger: true })) return;
      dirty = false;
      dialog.close();
    } finally { closing = false; }
  }

  function renderSetup() {
    root.innerHTML = `<div class="calibration-shell ${isTabletMode() ? "calibration-tablet" : ""}">
      <header class="editor-header"><div><span class="eyebrow">GUIDED CALIBRATION</span><h2>Set up the table</h2><p>One ball per tap</p></div><button class="icon-button" type="button" data-cal-close aria-label="Close calibration">×</button></header>
      <main class="calibration-setup">
        <fieldset class="calibration-method">
          <legend>Calibration method</legend>
          <div class="calibration-method-options">
            <label><input type="radio" name="calibration-method" checked> Manual Calibration</label>
            <div>
              <label><input type="radio" name="calibration-method" aria-describedby="calibration-auto-status" disabled> Auto Calibration</label>
              <p id="calibration-auto-status">Coming soon. Automatic calibration is pending validation.</p>
            </div>
          </div>
        </fieldset>
        <section class="calibration-intro"><strong>Nova Prime will guide the measurements.</strong><p>Connect your Nova S Pro before opening calibration. Match the robot position and aim to the setup below, and use the same setup for training.</p></section>
        <div class="calibration-form-grid">
          <label><span>Profile name</span><input data-cal-name maxlength="50" value="${escapeHtml(setup.name)}"></label>
          <label><span>Serve tests</span><select data-cal-serves><option value="include">Include serves</option><option value="skip">Skip serves</option></select></label>
          <label><span>Robot position</span><select data-cal-position><option value="middle" selected>Middle</option><option value="left">Left</option><option value="right">Right</option></select></label>
          <p data-cal-placement>${placementInstructions("middle")}</p>
          <label class="calibration-notes"><span>Ball notes</span><input data-cal-notes maxlength="160" value="${escapeHtml(setup.ballNotes)}" placeholder="Brand, material, size, condition"></label>
        </div>
        <aside class="calibration-safety"><strong>Before starting</strong><span>Clear the table area, keep the physical power control reachable, and stop immediately if ball delivery is unexpected.</span></aside>
        <div class="calibration-mode-grid">
          <button type="button" data-cal-mode="standard"><strong>Start Standard</strong><span>Alignment, net and long limits, loops, and center targets</span></button>
          <button type="button" data-cal-mode="complete"><strong>Start Complete</strong><span>Standard plus up to 15 tests across a wider range</span></button>
        </div>
      </main>
      <footer class="editor-footer"><span>Stored locally on this device</span><div><button type="button" data-cal-cancel>Cancel</button></div></footer>
    </div>`;
    bind();
  }

  function renderObservation(preserveScroll) {
    const scrollTop = preserveScroll ? (root.querySelector(".calibration-observation")?.scrollTop ?? 0) : 0;
    const test = current();
    const predicted = currentPrediction();
    const ball = test.ball;
    const canRecord = shotState === "observe";
    const disabled = canRecord ? "" : "disabled";
    root.innerHTML = `<div class="calibration-shell manual-v2 ${isTabletMode() ? "calibration-tablet" : ""}">
      <header class="editor-header"><div><span class="eyebrow">${quick ? "QUICK CHECK" : mode.toUpperCase() + " CALIBRATION"}</span><h2>${escapeHtml(test.name)}</h2><p>Test ${planner ? pending.step : index + 1} of ${planner ? pending.of : tests.length} · Ball ${observations.length - batchStart + 1} of ${BATCH_SIZE}</p></div><button class="icon-button" type="button" data-cal-close aria-label="Close calibration">×</button></header>
      <div class="calibration-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${planner ? pending.of : tests.length}" aria-valuenow="${planner ? pending.step - 1 : index}"><span style="width:${(planner ? (pending.step - 1) / pending.of : index / tests.length) * 100}%"></span></div>
      <main class="calibration-observation">
        <section class="calibration-landing"><div class="cal-table-label"><span>Net</span>${predicted ? `<label><input type="checkbox" data-cal-prediction ${predictionVisible ? "checked" : ""}> Predicted landing</label>` : ""}</div>
          ${tableHtml(predictionVisible ? predicted : null, canRecord)}
          <div class="cal-table-label"><span>Your end line</span><span data-cal-grid-label></span></div>
          <div class="cal-quadrant-overlay" hidden role="group" aria-label="Select quadrant">
            <div><strong data-cal-zone-label></strong><button type="button" data-cal-dismiss-zone aria-label="Close quadrant selector">×</button></div>
            <div data-cal-overlay-buttons></div>
          </div>
        </section>
        <section class="calibration-controls">
          ${setup.robotPosition === "middle" ? "" : `<p class="calibration-batch-summary">${placementInstructions(setup.robotPosition)}</p>`}
          <div class="calibration-ball-values"><span><b>${ball.speed}</b> Speed</span><span><b>${ball.spin}</b> ${ball.type === "back" ? "Backspin" : ball.spin ? "Topspin" : "Spin"}</span><span><b>${ball.height}</b> Height</span><span><b>${ball.drop}</b> Drop</span></div>
          <div class="calibration-coordinate-grid"><label><span>X from centre (cm)</span><input data-cal-x ${disabled} type="number" inputmode="decimal" min="-76.25" max="76.25" step="any" value="${actual?.xCm ?? ""}"></label><label><span>Y from end line (cm)</span><input data-cal-y ${disabled} ${edge ? "readonly" : ""} type="number" inputmode="decimal" min="0" max="137" step="any" value="${edge ? 0 : actual?.yCm ?? ""}"></label></div>
          <div class="calibration-outcomes"><div>${Object.entries(outcomeLabels).map(([value, label]) => `<button type="button" data-cal-outcome="${value}" ${disabled}>${label}</button>`).join("")}
            <button type="button" data-cal-edge ${disabled}>Edge</button></div></div>
          <label class="cal-second">Second bounce on table <select data-cal-second ${disabled}><option value="">Unknown</option><option value="yes">Yes</option><option value="no">No</option></select></label>
          <p class="dialog-result" role="status">${escapeHtml(shotMessage)}</p>
        </section>
      </main>
      <footer class="editor-footer"><div><button type="button" data-cal-undo ${history.length && shotState === "ready" ? "" : "disabled"}>Undo</button><button type="button" data-cal-skip ${shotState === "ready" ? "" : "disabled"}>Skip test</button></div><div>${canRecord
      ? '<button class="primary-button" type="button" data-cal-record>Save observation</button>'
      : shotState === "ready"
        ? '<button class="primary-button" type="button" data-cal-fire>Fire one ball</button>'
        : `<button class="danger-button" type="button" data-cal-stop ${shotState === "stopping" ? "disabled" : ""}>${shotState === "stopping" ? "Stopping…" : shotState === "stop-failed" ? "Retry Stop" : "Stop"}</button>`}</div></footer>
    </div>`;
    root.querySelector(".calibration-observation").scrollTop = scrollTop;
    root.querySelector("[data-cal-second]").value = secondBounce === null ? "" : secondBounce ? "yes" : "no";
    updateMeasurement();
    bind();
  }

  function renderReview() {
    const batches = new Map();
    for (const entry of observations) {
      if (!batches.has(entry.batchId)) batches.set(entry.batchId, []);
      batches.get(entry.batchId).push(entry);
    }
    const canRefine = quick && profile.physicsModel && profile.observations.some(entry => entry.ball && entry.outcome === "landed")
      && [...batches.values()].some(group => group.length === BATCH_SIZE && group.some(entry => entry.outcome === "landed"));
    const summary = quick ? summarizeQuickCheck(observations) : null;
    const landed = observations.filter((entry) => entry.outcome === "landed").length;
    root.innerHTML = `<div class="calibration-shell">
      <header class="editor-header"><div><span class="eyebrow">${quick ? "QUICK CHECK COMPLETE" : "CALIBRATION REVIEW"}</span><h2>${quick ? (summary.landedCount ? `${summary.meanErrorCm} cm mean error` : "No comparable landings") : "Save this profile"}</h2><p>${landed} of ${observations.length} observations landed</p></div><button class="icon-button" type="button" data-cal-close aria-label="Close calibration">×</button></header>
      <main class="calibration-review">
        <div class="calibration-review-grid">${observations.map((entry, entryIndex) => `<article><span>${entryIndex + 1}</span><div><strong>${escapeHtml(entry.label)}</strong><small>${entry.outcome === "landed" && Number.isFinite(entry.predicted?.xCm) ? `${Math.round(Math.hypot(entry.actual.xCm - entry.predicted.xCm, entry.actual.yCm - entry.predicted.yCm))} cm from prediction` : entry.outcome}</small></div></article>`).join("")}</div>
        ${quick ? `<section class="calibration-suggestions"><h3>Quick Check guidance</h3>${summary.comparison ? `<p>${summary.comparison.paired} paired landings of ${summary.comparison.measured} measured${summary.comparison.paired ? ` · mean error ${summary.comparison.baselineMeanCm} cm baseline, ${summary.comparison.calibratedMeanCm} cm calibrated` : ""}.</p><p>Baseline predicted a miss on ${summary.comparison.baselineMisses} measured landings. Calibrated physics predicted a miss on ${summary.comparison.calibratedMisses}.</p>` : ""}${summary.suggestions.map((item) => `<p>${escapeHtml(item)}</p>`).join("")}</section>` : `<section class="calibration-intro"><strong>What saving changes</strong><p>The fitted physics will update the Visual Editor landing marker and target placement for this robot position. Run Quick Check afterward with fresh shots.</p></section>`}
        ${[...batches.values()].filter(group => group.length === BATCH_SIZE).map(group => {
          const { dispersionCm, counts } = summarizeBatch(group.map(asResult));
          return `<p class="calibration-batch-summary"><strong>${escapeHtml(group[0].label)}</strong> · ${Object.entries(counts).map(([result, count]) => `${count} ${{ ok: "landed", "side-left": "wide L", "side-right": "wide R", unseen: "not seen" }[result] ?? result}`).join(", ")}${dispersionCm === null ? "" : ` · RMS spread ${dispersionCm.toFixed(1)} cm`}</p>`;
        }).join("")}
        ${skips.map(entry => `<p>Skipped ${escapeHtml(entry.label)} · ${entry.completedShots}/3 recorded</p>`).join("")}
        ${canRefine ? '<label><input type="checkbox" data-cal-refine> Refine the model using this check and keep the previous profile for recovery</label>' : ""}
        <p class="dialog-result" role="alert"></p>
      </main>
      <footer class="editor-footer"><span>${quick ? "Verification by default" : "One validated local write"}</span><div><button type="button" data-cal-back>Back</button><button class="primary-button" type="button" data-cal-save>${quick ? "Save Quick Check" : "Save calibration"}</button></div></footer>
    </div>`;
    bind();
  }

  function render(preserveScroll = false) {
    if (stage === "setup") renderSetup();
    else if (stage === "observe") renderObservation(preserveScroll);
    else renderReview();
  }

  function updateMeasurement() {
    const grid = outcome === "landed" && actual ? gridForLanding(actual.xCm, actual.yCm) : null;
    const marker = root.querySelector(".calibration-actual");
    marker.hidden = !grid;
    if (grid) {
      marker.style.left = `${xPercent(actual.xCm)}%`;
      marker.style.top = `${yPercent(actual.yCm)}%`;
    }
    root.querySelector("[data-cal-grid-label]").textContent = grid ? `Zone ${grid.zone} · ${grid.quadrant}` : "";
    root.querySelectorAll("[data-cal-outcome]").forEach(button => {
      const selected = !edge && button.dataset.calOutcome === outcome;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-pressed", selected);
    });
    root.querySelector("[data-cal-edge]").setAttribute("aria-pressed", edge);
    root.querySelector("[data-cal-second]").disabled = shotState !== "observe" || outcome !== "landed";
    const status = root.querySelector("[role=status]");
    if ((grid || outcome !== "landed") && status.hasAttribute("data-invalid-landing")) {
      status.removeAttribute("data-invalid-landing");
      status.textContent = "";
    }
  }

  function setActualFromFields() {
    const xValue = root.querySelector("[data-cal-x]").value;
    const yValue = root.querySelector("[data-cal-y]").value;
    const x = Number(xValue), y = Number(yValue);
    actual = xValue !== "" && yValue !== "" && validLanding(x, y) ? { xCm: x, yCm: y } : null;
    outcome = "landed";
    source = edge ? "edge" : "manual";
    updateMeasurement();
  }

  function recordObservation() {
    if (shotState !== "observe") return;
    if (outcome === "landed" && !actual) {
      const status = root.querySelector("[role=status]");
      status.setAttribute("data-invalid-landing", "");
      status.textContent = "Select a quadrant or enter coordinates within the table bounds.";
      return;
    }
    const test = current();
    const predicted = currentPrediction();
    const batchShot = observations.length - batchStart + 1;
    const complete = batchShot === BATCH_SIZE;
    remember("record", complete);
    const landing = outcome === "landed" ? clone(actual) : null;
    const baseline = quick && profile.physicsModel ? { baseline: predictedPoint(test, setup.robotPosition) } : {};
    observations.push({ id: createId("observation"), testId: test.id, label: test.name, kind: test.kind,
      batchId, batchShot, ball: clone(test.ball), predicted, ...baseline, actual: landing, outcome,
      source: landing ? source : "outcome", grid: landing ? gridForLanding(landing.xCm, landing.yCm) : null,
      secondBounce: landing ? secondBounce : null, recordedAt: new Date().toISOString() });
    dirty = true;
    resetMeasurement();
    if (complete) {
      if (planner) planner.recordBatch(observations.slice(batchStart).map(asResult));
      index++;
      beginBatch();
    } else {
      shotState = "ready";
      shotMessage = "";
      render(true);
    }
  }

  function skipTest() {
    if (shotState !== "ready") return;
    remember("skip", true);
    const test = current();
    skips.push({ testId: test.id, label: test.name, batchId, completedShots: observations.length - batchStart });
    if (planner) planner.skipTask();
    index++;
    dirty = true;
    resetMeasurement();
    beginBatch();
  }

  async function fireShot() {
    if (closing || shotState !== "ready") return;
    const token = ++fireToken;
    const ball = current().ball;
    shotState = "firing";
    shotMessage = "Firing one ball. Watch for the first bounce.";
    render(true);
    try {
      const completed = await onFire(ball);
      if (token !== fireToken || shotState !== "firing") return;
      shotState = completed ? "observe" : "ready";
      if (completed) dirty = true;
      shotMessage = completed ? "" : "Shot interrupted. Check the robot before retrying.";
    } catch (error) {
      if (token !== fireToken || shotState !== "firing") return;
      shotState = "ready";
      shotMessage = error.message;
    }
    render(true);
  }

  async function stopShot() {
    ++fireToken;
    shotState = "stopping";
    shotMessage = "Sending Stop…";
    render(true);
    try {
      const result = await onStop();
      if (result?.status !== "EXECUTED") throw new Error("Stop could not be verified.");
      shotMessage = "Stop sent. Check that the robot is stationary.";
      shotState = "ready";
      return true;
    } catch (error) {
      shotMessage = `${error.message} Check the robot before retrying.`;
      shotState = "stop-failed";
      return false;
    } finally {
      render(true);
    }
  }

  function bind() {
    root.querySelector("[data-cal-close]")?.addEventListener("click", requestClose);
    root.querySelector("[data-cal-cancel]")?.addEventListener("click", requestClose);
    root.querySelector("[data-cal-position]")?.addEventListener("change", event => {
      const position = event.currentTarget.value;
      root.querySelector("[data-cal-placement]").textContent = placementInstructions(position);
    });
    root.querySelectorAll("[data-cal-mode]").forEach((button) => button.addEventListener("click", async () => {
      if (saving) return;
      saving = true;
      try {
        mode = button.dataset.calMode;
        setup.name = root.querySelector("[data-cal-name]").value;
        const serves = root.querySelector("[data-cal-serves]").value === "include";
        setup.ballNotes = root.querySelector("[data-cal-notes]").value;
        setup.serves = serves;
        setup.robotPosition = root.querySelector("[data-cal-position]").value;
        if (profile?.tableSetup.robotPosition !== setup.robotPosition) {
          profile = await service.active(setup.robotPosition);
        }
        planner = new AdaptiveCalibrationPlan({ setup: CALIBRATION_SETUPS[setup.robotPosition], serves,
          cover: mode === "complete" ? 15 : 0 });
        beginBatch();
      } catch (error) {
        root.querySelector("[data-cal-placement]").textContent = error.message;
      } finally { saving = false; }
    }));
    root.querySelector("[data-cal-fire]")?.addEventListener("click", fireShot);
    root.querySelector("[data-cal-stop]")?.addEventListener("click", stopShot);
    const overlay = root.querySelector(".cal-quadrant-overlay");
    const selectQuadrant = (button) => {
      actual = quadrantCenter(Number(button.dataset.quadrantZone), Number(button.dataset.calQuadrant));
      outcome = "landed";
      source = "zone";
      edge = false;
      render(true);
      root.querySelector("[data-cal-record]").focus({ preventScroll: true });
    };
    root.querySelectorAll("[data-cal-zone]").forEach(button => button.addEventListener("click", () => {
      const zone = Number(button.dataset.calZone);
      overlay.hidden = false;
      overlay.querySelector("[data-cal-zone-label]").textContent = `Zone ${zone}`;
      overlay.querySelector("[data-cal-overlay-buttons]").innerHTML = quadrantButtons(zone, true);
      overlay.querySelectorAll("[data-cal-quadrant]").forEach(choice => choice.addEventListener("click", () => selectQuadrant(choice)));
      overlay.querySelector("[data-cal-quadrant]").focus({ preventScroll: true });
      root.querySelector("[data-cal-dismiss-zone]").onclick = () => {
        overlay.hidden = true;
        button.focus({ preventScroll: true });
      };
      overlay.onkeydown = event => {
        if (event.key === "Escape") {
          event.preventDefault();
          root.querySelector("[data-cal-dismiss-zone]").click();
        }
      };
    }));
    root.querySelectorAll(".cal-direct-quadrants button").forEach(button => button.addEventListener("click", () => selectQuadrant(button)));
    root.querySelector("[data-cal-prediction]")?.addEventListener("change", event => {
      predictionVisible = event.currentTarget.checked;
      const predicted = currentPrediction();
      const table = root.querySelector(".calibration-table");
      table.querySelector(".calibration-target")?.remove();
      if (predictionVisible && predicted) {
        const marker = document.createElement("span");
        marker.className = "calibration-target";
        marker.style.left = `${xPercent(predicted.xCm)}%`;
        marker.style.top = `${yPercent(predicted.yCm)}%`;
        marker.title = "Predicted landing";
        table.append(marker);
      }
    });
    root.querySelectorAll("[data-cal-x], [data-cal-y]").forEach(input => input.addEventListener("input", setActualFromFields));
    root.querySelector("[data-cal-second]")?.addEventListener("change", event => {
      const { value } = event.currentTarget;
      secondBounce = value === "" ? null : value === "yes";
    });
    root.querySelectorAll("[data-cal-outcome]").forEach(button => button.addEventListener("click", () => {
      outcome = button.dataset.calOutcome;
      edge = false;
      root.querySelector("[data-cal-y]").readOnly = false;
      if (outcome === "landed") setActualFromFields();
      else {
        secondBounce = null;
        root.querySelector("[data-cal-second]").value = "";
        updateMeasurement();
      }
    }));
    root.querySelector("[data-cal-edge]")?.addEventListener("click", () => {
      edge = true;
      const y = root.querySelector("[data-cal-y]");
      y.value = "0";
      y.readOnly = true;
      setActualFromFields();
      root.querySelector("[data-cal-x]").focus();
    });
    root.querySelector("[data-cal-skip]")?.addEventListener("click", skipTest);
    root.querySelector("[data-cal-record]")?.addEventListener("click", recordObservation);
    root.querySelector("[data-cal-undo]")?.addEventListener("click", undoObservation);
    root.querySelector("[data-cal-back]")?.addEventListener("click", undoObservation);
    root.querySelector("[data-cal-save]")?.addEventListener("click", async () => {
      const button = root.querySelector("[data-cal-save]");
      saving = true;
      button.disabled = true;
      button.textContent = quick ? "Saving…" : "Fitting physics…";
      root.querySelector("[data-cal-back]").disabled = true;
      try {
        if (!quick && new Set(observations.filter(entry => entry.outcome === "landed" && !skips.some(skip => skip.batchId === entry.batchId)).map(entry => entry.batchId)).size < 3) {
          throw new Error("Record a landing in at least three completed configurations before saving");
        }
        await new Promise(resolve => setTimeout(resolve, 32));
        const saved = quick
          ? await service.saveQuickCheck(profile.id, observations, { refine: root.querySelector("[data-cal-refine]")?.checked, skippedTests: skips, expected: profile })
          : await service.save({ id: profile?.physicsModel ? profile.id : null, name: setup.name, mode, tableSetup: setup, observations, skippedTests: skips, physicsParameters: planner.finish() });
        dirty = false; dialog.close(); await onSaved?.(saved, quick);
      } catch (error) { button.disabled = false; button.textContent = quick ? "Save Quick Check" : "Save calibration"; root.querySelector("[role=alert]").textContent = error.message; }
      finally { saving = false; root.querySelector("[data-cal-back]").disabled = false; }
    });
  }

  dialog.addEventListener("cancel", (event) => { event.preventDefault(); requestClose(); });

  return Object.freeze({
    open(activeProfile = null, isQuick = false) {
      profile = activeProfile ? clone(activeProfile) : null;
      quick = Boolean(isQuick);
      planner = null; pending = null;
      shotState = "ready"; shotMessage = "";
      ++fireToken;
      dirty = false; observations = []; skips = []; history = []; index = 0;
      predictionVisible = false;
      resetMeasurement();
      batchId = createId("batch");
      batchStart = 0;
      if (quick) {
        if (!profile) throw new Error("Save a calibration before running Quick Check");
        setup = { name: profile.name, ...clone(profile.tableSetup) };
        mode = profile.mode;
        tests = STANDARD_CALIBRATION_PLAN.slice(0, 3).map(test => ({ ...test, ball: createBall({ ...test.ball, bpm: 60 }) }));
        if (profile.physicsModel) {
          // Precompute all Quick Check settings against the same saved model.
          const verification = new AdaptiveCalibrationPlan({ setup: CALIBRATION_SETUPS[setup.robotPosition], start: profile.physicsModel.parameters,
            quick: true, serves: setup.serves !== false });
          tests = [];
          for (let candidate = verification.next(); candidate; candidate = verification.next()) {
            tests.push({ id: "quick-" + candidate.step, name: candidate.label, kind: candidate.kind, ball: createBall({ ...candidate.ball, bpm: 60 }) });
            verification.skipTask();
          }
        }
        stage = "observe";
      } else {
        mode = profile?.mode ?? "standard";
        setup = { name: profile?.name ?? "Default calibration", robotPosition: "middle", ballNotes: profile?.tableSetup?.ballNotes ?? "", headOffset: 0 };
        stage = "setup";
      }
      render(); dialog.showModal();
    },
  });
}
