import { BATCH_SIZE, gridForLanding } from "./manual-grid.js";
import { BOUNDS, CALIBRATION_SETUPS } from "./trainer-physics.js";
import { createId } from "../shared/id.js";
import { issue, validationResult } from "../shared/errors.js";

export const CALIBRATION_SCHEMA_VERSION = 1;
export const CALIBRATION_MODES = Object.freeze(["standard", "complete"]);
export const CALIBRATION_OUTCOMES = Object.freeze(["landed", "net", "long", "wide", "wide-left", "wide-right", "unseen"]);

export function createCalibrationProfile(overrides = {}) {
  const now = new Date().toISOString();
  return Object.freeze({
    schemaVersion: CALIBRATION_SCHEMA_VERSION,
    id: createId("calibration"),
    name: "Default calibration",
    mode: "standard",
    status: "draft",
    robotDescriptor: Object.freeze({ model: "Nova S Pro", label: "" }),
    tableSetup: Object.freeze({ standardTable: true, robotPosition: "middle", headOffset: 0, ballNotes: "" }),
    modelParameters: Object.freeze({ xOffsetCm: 0, yOffsetCm: 0 }),
    observations: Object.freeze([]),
    scatterEstimate: null,
    accuracy: null,
    quickCheck: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  });
}

export function validateCalibrationProfile(profile) {
  const issues = [];
  if (!profile || typeof profile !== "object") return validationResult([issue("CALIBRATION_REQUIRED", "Calibration profile is required", "calibration")]);
  if (profile.schemaVersion !== CALIBRATION_SCHEMA_VERSION) issues.push(issue("CALIBRATION_VERSION", "Unsupported calibration schema", "schemaVersion"));
  if (typeof profile.id !== "string" || !profile.id) issues.push(issue("CALIBRATION_ID", "Calibration requires an identity", "id"));
  if (typeof profile.name !== "string" || !profile.name.trim()) issues.push(issue("CALIBRATION_NAME", "Calibration name is required", "name"));
  if (!CALIBRATION_MODES.includes(profile.mode)) issues.push(issue("CALIBRATION_MODE", "Calibration mode is unsupported", "mode"));
  if (!["draft", "complete"].includes(profile.status)) issues.push(issue("CALIBRATION_STATUS", "Calibration status is unsupported", "status"));
  if (!profile.tableSetup || !["left", "middle", "right"].includes(profile.tableSetup.robotPosition)) issues.push(issue("CALIBRATION_POSITION", "Calibration requires a robot position", "tableSetup.robotPosition"));
  for (const field of ["xOffsetCm", "yOffsetCm"]) {
    if (!Number.isFinite(profile.modelParameters?.[field]) || Math.abs(profile.modelParameters[field]) > 100) issues.push(issue("CALIBRATION_OFFSET", `${field} is outside the supported range`, `modelParameters.${field}`));
  }
  for (const [modelName, fields] of [["xModel", ["intercept", "drop"]], ["yModel", ["intercept", "speed", "height", "spin"]]]) {
    const model = profile.modelParameters?.[modelName];
    if (model == null) continue;
    for (const field of fields) if (!Number.isFinite(model[field]) || Math.abs(model[field]) > 200) issues.push(issue("CALIBRATION_MODEL", `${modelName}.${field} is outside the supported range`, `modelParameters.${modelName}.${field}`));
  }
  if (profile.physicsModel != null) {
    const { kind, parameters } = profile.physicsModel;
    const position = profile.tableSetup?.robotPosition;
    const supported = kind === "trainer-v1" ? position === "middle" :
      kind === "trainer-side-v1" && ["left", "right"].includes(position);
    if (!supported || !Object.hasOwn(CALIBRATION_SETUPS, position) ||
        profile.tableSetup.headOffset !== 0 || Object.entries(BOUNDS).some(([key, [min, max]]) =>
          !Number.isFinite(parameters?.[key]) || parameters[key] < min || parameters[key] > max)) {
      issues.push(issue("CALIBRATION_PHYSICS", "Invalid Trainer physics profile", "physicsModel"));
    }
  }
  if (!Array.isArray(profile.observations)) issues.push(issue("CALIBRATION_OBSERVATIONS", "Observations must be an array", "observations"));
  const checkObservations = (entries, prefix) => {
    const groups = new Map();
    entries.forEach((observation, index) => {
      const path = prefix + `observations[${index}]`;
      if (!CALIBRATION_OUTCOMES.includes(observation?.outcome)) issues.push(issue("CALIBRATION_OUTCOME", "Observation outcome is unsupported", `${path}.outcome`));
      if (observation?.outcome === "landed" && (!["xCm", "yCm"].every((field) => Number.isFinite(observation.actual?.[field])) || ((!profile.physicsModel || observation.predicted != null) && !["xCm", "yCm"].every((field) => Number.isFinite(observation.predicted?.[field]))))) issues.push(issue("CALIBRATION_LANDING", "Landed observations require predicted and actual coordinates", path));
      if (observation?.batchId != null) {
        const { batchId, batchShot, secondBounce, source, actual, outcome, grid } = observation;
        if (typeof batchId !== "string" || !batchId || !Number.isInteger(batchShot) || batchShot < 1 || batchShot > BATCH_SIZE) {
          issues.push(issue("CALIBRATION_BATCH", "Invalid batch metadata", path));
        }
        const settings = ["speed", "spin", "height", "drop", "type", "bpm"].map(key => observation.ball?.[key]);
        const signature = JSON.stringify(settings);
        if (!groups.has(batchId)) groups.set(batchId, { signature, count: 0 });
        const group = groups.get(batchId);
        group.count++;
        if (group.count !== batchShot || group.signature !== signature) {
          issues.push(issue("CALIBRATION_BATCH", "Batch measurements must be ordered and share a configuration", path));
        }
        const expected = gridForLanding(actual?.xCm, actual?.yCm);
        const valid = outcome === "landed"
          ? expected && grid?.zone === expected.zone && grid?.quadrant === expected.quadrant &&
            ["zone", "manual", "edge"].includes(source) && (source !== "edge" || actual.yCm === 0) &&
            (secondBounce === null || typeof secondBounce === "boolean")
          : actual === null && grid === null && secondBounce === null && source === "outcome";
        if (!valid) issues.push(issue("CALIBRATION_MEASUREMENT", "Invalid landing metadata", path));
      }
    });
  };
  if (Array.isArray(profile.observations)) checkObservations(profile.observations, "");
  if (profile.quickCheck?.observations != null) {
    if (Array.isArray(profile.quickCheck.observations)) checkObservations(profile.quickCheck.observations, "quickCheck.");
    else issues.push(issue("CALIBRATION_OBSERVATIONS", "Quick Check observations must be an array", "quickCheck.observations"));
  }
  if (profile.previousCalibration != null) {
    const previous = profile.previousCalibration;
    if (previous.id !== profile.id || previous.previousCalibration != null || !validateCalibrationProfile(previous).valid) {
      issues.push(issue("CALIBRATION_BACKUP", "Invalid previous calibration", "previousCalibration"));
    }
  }
  if (profile.accuracy != null && (!Number.isFinite(profile.accuracy) || profile.accuracy < 0 || profile.accuracy > 200)) issues.push(issue("CALIBRATION_ACCURACY", "Calibration accuracy is outside the supported range", "accuracy"));
  if (profile.quickCheck != null && (!Number.isFinite(profile.quickCheck.meanErrorCm) || profile.quickCheck.meanErrorCm < 0)) issues.push(issue("CALIBRATION_QUICK_CHECK", "Quick Check result is invalid", "quickCheck"));
  return validationResult(issues, profile);
}
