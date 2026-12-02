import { fitObservations } from "../../domain/calibration/manual-grid.js";
import { CALIBRATION_SETUPS, fitParams, landingError } from "../../domain/calibration/trainer-physics.js";
import { calculateCalibration, summarizeQuickCheck } from "../../domain/calibration/calculation.js";
import { CALIBRATION_SCHEMA_VERSION, createCalibrationProfile, validateCalibrationProfile } from "../../domain/calibration/schema.js";
import { createId } from "../../domain/shared/id.js";

export const CALIBRATION_FORMAT = "nova-prime-calibrations";
export const CALIBRATION_FORMAT_VERSION = 1;
const clone = (value) => structuredClone(value);

export class CalibrationService {
  constructor(store, { idFactory = (prefix) => createId(prefix), now = () => new Date().toISOString() } = {}) {
    this.store = store;
    this.idFactory = idFactory;
    this.now = now;
  }

  async list() {
    return (await this.store.getAll("calibrations")).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  }

  async active(position = "middle") {
    return (await this.list()).find((profile) => profile.status === "complete" && profile.tableSetup.robotPosition === position) ?? null;
  }

  async save({ id = null, name, mode, tableSetup, observations, physicsParameters = null, skippedTests = [] }) {
    const derived = physicsParameters ? null : calculateCalibration(observations);
    const landed = physicsParameters ? fitObservations(observations).filter(entry => entry.result === "ok") : [];
    if (physicsParameters && landed.length < 3) throw new Error("Record at least three measured landings before saving");
    const physicsSetup = CALIBRATION_SETUPS[tableSetup.robotPosition];
    if (physicsParameters && !physicsSetup) throw new Error("Unsupported robot position");
    const fit = physicsParameters ? landingError(physicsParameters, landed, physicsSetup) : null;
    const previous = id ? await this.store.get("calibrations", id) : null;
    if (previous && previous.tableSetup.robotPosition !== tableSetup.robotPosition) {
      throw new Error("A calibration cannot replace a profile for another robot position.");
    }
    const timestamp = this.now();
    const profile = createCalibrationProfile({
      schemaVersion: CALIBRATION_SCHEMA_VERSION,
      id: previous?.id ?? this.idFactory("calibration"),
      name: String(name || "Default calibration").trim().slice(0, 50) || "Default calibration",
      mode,
      status: "complete",
      tableSetup: { standardTable: true, robotPosition: tableSetup.robotPosition, headOffset: Number(tableSetup.headOffset) || 0, ballNotes: String(tableSetup.ballNotes || "").trim().slice(0, 160), ...(typeof tableSetup.serves === "boolean" ? { serves: tableSetup.serves } : {}) },
      ...(derived ? { modelParameters: derived.modelParameters } : {
        physicsModel: { kind: tableSetup.robotPosition === "middle" ? "trainer-v1" : "trainer-side-v1", parameters: clone(physicsParameters) },
      }),
      observations: clone(observations),
      skippedTests: clone(skippedTests),
      scatterEstimate: derived?.scatterEstimate ?? null,
      accuracy: derived?.accuracy ?? Math.min(200, Math.round(fit.meanErrorCm)),
      quickCheck: null,
      createdAt: previous?.createdAt ?? timestamp,
      updatedAt: timestamp,
    });
    await this.#put(profile);
    return profile;
  }

  async saveQuickCheck(id, observations, { refine = false, skippedTests = [], expected } = {}) {
    const profile = await this.store.get("calibrations", id);
    if (!profile) throw new Error("Calibration profile was not found");
    if (expected && JSON.stringify(profile) !== JSON.stringify(expected)) throw new Error("The active profile changed. Open Quick Check again.");
    const updated = { ...profile, quickCheck: { ...summarizeQuickCheck(observations),
      observations: clone(observations), skippedTests: clone(skippedTests), refined: refine }, updatedAt: this.now() };
    if (refine) {
      const start = profile.physicsModel?.parameters;
      const earlier = fitObservations(profile.observations).filter(entry => entry.ball);
      const fresh = fitObservations(observations);
      if (!start || !fresh.some(entry => entry.result === "ok") || !earlier.some(entry => entry.result === "ok")) {
        throw new Error("Refinement requires a physics profile and measured landings in the original calibration and a complete Quick Check batch.");
      }
      const shots = earlier.concat(fresh);
      const physicsSetup = CALIBRATION_SETUPS[profile.tableSetup.robotPosition];
      const fit = fitParams(shots, physicsSetup, start, 30, undefined, start);
      const { previousCalibration, ...backup } = profile;
      updated.previousCalibration = clone(backup);
      updated.physicsModel = { ...profile.physicsModel, parameters: fit.params };
      updated.observations = clone(profile.observations.concat(observations));
      updated.accuracy = Math.min(200, Math.round(landingError(fit.params, shots, physicsSetup).meanErrorCm));
    }
    await this.#replaceCurrent(profile, updated);
    return updated;
  }

  async restorePrevious(id) {
    const profile = await this.store.get("calibrations", id);
    if (!profile?.previousCalibration) throw new Error("Previous calibration was not found");
    const restored = { ...profile.previousCalibration, updatedAt: this.now() };
    await this.#replaceCurrent(profile, restored);
    return restored;
  }

  async export() {
    return { format: CALIBRATION_FORMAT, version: CALIBRATION_FORMAT_VERSION, createdAt: this.now(), calibrations: clone(await this.list()) };
  }

  async import(payload) {
    if (!payload || payload.format !== CALIBRATION_FORMAT || payload.version !== CALIBRATION_FORMAT_VERSION || !Array.isArray(payload.calibrations)) throw new Error("Unsupported Nova Prime calibration file");
    const profiles = clone(payload.calibrations);
    const ids = new Set();
    for (const profile of profiles) {
      if (!profile.id || ids.has(profile.id)) {
        profile.id = this.idFactory("calibration");
        if (profile.previousCalibration) profile.previousCalibration.id = profile.id;
      }
      ids.add(profile.id);
      const result = validateCalibrationProfile(profile);
      if (!result.valid) throw new Error(`Invalid calibration: ${result.issues[0]?.message ?? "validation failed"}`);
    }
    await this.store.replaceAll({ calibrations: profiles });
    return { imported: profiles.length, profiles };
  }

  async #replaceCurrent(previous, replacement) {
    this.#validate(replacement);
    await this.store.mutateCollections(["calibrations"], ({ calibrations }) => {
      const index = calibrations.findIndex(profile => profile.id === previous.id);
      if (index < 0 || JSON.stringify(calibrations[index]) !== JSON.stringify(previous)) {
        throw new Error("The active profile changed. Open calibration again.");
      }
      calibrations[index] = replacement;
    });
  }

  #validate(profile) {
    const result = validateCalibrationProfile(profile);
    if (!result.valid) throw new Error(result.issues[0]?.message ?? "Calibration validation failed");
  }

  async #put(profile) {
    this.#validate(profile);
    await this.store.put("calibrations", profile);
  }
}
