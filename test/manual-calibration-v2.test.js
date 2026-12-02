import assert from "node:assert/strict";
import test from "node:test";
import { AdaptiveCalibrationPlan } from "../src/domain/calibration/adaptive-plan.js";
import { fitObservations, gridForLanding, quadrantCenter, summarizeBatch } from "../src/domain/calibration/manual-grid.js";
import { CALIBRATION_SETUPS, CENTERED_SETUP, PRIOR, objective, simulate } from "../src/domain/calibration/trainer-physics.js";
import { createCalibrationProfile, validateCalibrationProfile } from "../src/domain/calibration/schema.js";
import { CalibrationService } from "../src/application/calibration/calibration-service.js";
import { MemoryStore } from "../src/infrastructure/storage/memory-store.js";

test("all 256 quadrant centres map back to the physical grid", () => {
  for (let zone = 1; zone <= 64; zone++) {
    for (let quadrant = 1; quadrant <= 4; quadrant++) {
      const { xCm, yCm } = quadrantCenter(zone, quadrant);
      assert.deepEqual(gridForLanding(xCm, yCm), { zone, quadrant });
    }
  }
  assert.deepEqual(gridForLanding(-76.25, 137), { zone: 1, quadrant: 1 });
  assert.deepEqual(gridForLanding(76.25, 0), { zone: 64, quadrant: 4 });
  assert.equal(gridForLanding(-76.251, 50), null);
  assert.equal(gridForLanding(10, 137.1), null);
});

test("complete mixed batch advances once, and undo restores the exact pending configuration", () => {
  const plan = new AdaptiveCalibrationPlan({ setup: CENTERED_SETUP, serves: false });
  const first = plan.next();
  const landed = [{ result: "ok", x: -8, y: 70, second: true },
    { result: "net" }, { result: "ok", x: 8, y: 70, second: false }];
  assert.throws(() => plan.recordBatch(landed.slice(0, 2)), /three observations/);
  assert.equal(plan.next(), first);
  const summary = plan.recordBatch(landed);
  assert.equal(summary.result, "ok");
  assert.equal(summary.dispersionCm, 8);
  assert.equal(plan.all().length, 3);
  assert.deepEqual(plan.all().map(entry => entry.second), [true, null, false]);
  assert.equal(plan.all().reduce((total, entry) => total + entry.weight, 0), 1);
  const next = plan.next();
  assert.equal(next.step, first.step + 1);
  assert.deepEqual(plan.undo(), first);
  assert.equal(plan.all().length, 0);
  plan.skipTask();
  assert.equal(plan.next().step, first.step + 1);
  assert.deepEqual(plan.undo(), first);
  assert.equal(plan.all().length, 0);
});

test("inconclusive mixtures never become an invented majority or fit miss", () => {
  const data = [{ result: "net" }, { result: "long" }, { result: "ok", x: 2, y: 30 }];
  const summary = summarizeBatch(data);
  assert.equal(summary.result, "unseen");
  assert.deepEqual({ ...summary.counts }, { net: 1, long: 1, ok: 1 });
  assert.equal(summary.dispersionCm, null);
  assert.deepEqual(fitObservations([{ batchId: "skipped", outcome: "net" }]), []);
});

test("identical repeat readings contribute unit total loss and wide constraints retain direction", () => {
  const ball = { speed: 3, spin: 3, type: "top", height: 45, drop: 8 };
  const flight = simulate(ball, PRIOR, CENTERED_SETUP);
  assert.ok(flight.x > 0);
  const shot = { result: "ok", ball, x: 10, y: 30 };
  const single = objective(PRIOR, [shot], CENTERED_SETUP);
  const repeated = objective(PRIOR, Array(3).fill({ ...shot, weight: 1 / 3 }), CENTERED_SETUP);
  assert.ok(Math.abs(single - repeated) < 1e-8);
  const left = objective(PRIOR, [{ ball, result: "side-left" }], CENTERED_SETUP);
  const right = objective(PRIOR, [{ ball, result: "side-right" }], CENTERED_SETUP);
  assert.ok(left > right);
  assert.ok(Number.isFinite(objective(PRIOR, [{ ball, result: "side" }], CENTERED_SETUP)));
});

const actual = { xCm: 10, yCm: 0 };
const legacy = {
  outcome: "landed", actual, predicted: { xCm: 12, yCm: 4 },
  ball: { speed: 3, spin: 3, type: "top", height: 45, drop: 2 },
};
const batch = [1, 2, 3].map(batchShot => ({
  ...legacy, batchId: "check-batch", batchShot, source: "edge",
  grid: gridForLanding(actual.xCm, actual.yCm), secondBounce: batchShot === 1 ? null : batchShot === 2,
}));

test("v1 import preserves legacy data and validates added measurement fields", async () => {
  const store = new MemoryStore();
  const service = new CalibrationService(store);
  const profile = createCalibrationProfile({ observations: [legacy, { outcome: "wide" }, ...batch] });
  const loaded = await service.import({ format: "nova-prime-calibrations", version: 1, calibrations: [profile] });
  assert.deepEqual(loaded.profiles[0], profile);
  const invalid = { ...profile, observations: [{ ...batch[0], actual: { xCm: 76.26, yCm: 0 } }] };
  assert.equal(validateCalibrationProfile(invalid).valid, false);
  assert.equal(validateCalibrationProfile({ ...profile, observations: [batch[0], batch[0]] }).valid, false);
  assert.equal(validateCalibrationProfile({ ...profile, observations: [batch[0], { ...batch[1], ball: { ...legacy.ball, height: 23 } }] }).valid, false);
  assert.equal(validateCalibrationProfile({ ...profile, observations: [{ ...batch[0], grid: { zone: 1, quadrant: 1 } }] }).valid, false);
});

test("Quick Check verifies by default, refines on opt-in and restores an exportable backup", async () => {
  const store = new MemoryStore();
  const service = new CalibrationService(store);
  const profile = createCalibrationProfile({ status: "complete", physicsModel: { kind: "trainer-v1", parameters: PRIOR }, observations: [legacy] });
  await store.put("calibrations", profile);
  const verified = await service.saveQuickCheck(profile.id, batch);
  assert.deepEqual(verified.physicsModel, profile.physicsModel);
  assert.deepEqual(verified.quickCheck.observations, batch);
  assert.equal(verified.previousCalibration, undefined);
  await assert.rejects(service.saveQuickCheck(profile.id, batch.slice(0, 1), { refine: true }), /complete Quick Check batch/);
  const refined = await service.saveQuickCheck(profile.id, batch, { refine: true, expected: verified });
  assert.equal(refined.quickCheck.refined, true);
  assert.deepEqual(refined.previousCalibration, verified);
  assert.equal(refined.observations.length, 4);
  const imported = new CalibrationService(new MemoryStore());
  await imported.import(await service.export());
  const restored = await imported.restorePrevious(profile.id);
  assert.deepEqual(restored.physicsModel, profile.physicsModel);
  assert.deepEqual(restored.observations, profile.observations);
  assert.equal(restored.quickCheck.refined, false);
  assert.equal(restored.previousCalibration, undefined);
});

test("side fits stay separate and never replace or affect a Middle calibration", async () => {
  const { previewBall, previewCalibratedBall } = await import("../src/domain/drills/preview.js");
  const service = new CalibrationService(new MemoryStore());
  const save = (robotPosition, id = null) => service.save({
    id, name: robotPosition, mode: "standard", tableSetup: { robotPosition, headOffset: 0 },
    physicsParameters: PRIOR, observations: batch,
  });
  const middle = await save("middle");
  const expected = previewCalibratedBall(legacy.ball, "middle", middle);
  const left = await save("left");
  const right = await save("right");
  assert.equal(CALIBRATION_SETUPS.middle, CENTERED_SETUP);
  assert.equal(middle.physicsModel.kind, "trainer-v1");
  assert.equal(left.physicsModel.kind, "trainer-side-v1");
  assert.equal(right.physicsModel.kind, "trainer-side-v1");
  for (const [position, profile] of [["left", left], ["right", right]]) {
    assert.deepEqual(await service.active(position), profile);
    assert.equal(previewCalibratedBall(legacy.ball, position, profile).xCm,
      simulate(legacy.ball, PRIOR, CALIBRATION_SETUPS[position]).x);
    assert.deepEqual(previewCalibratedBall(legacy.ball, "middle", profile), previewBall(legacy.ball, "middle"));
  }
  await assert.rejects(save("left", middle.id), /another robot position/);
  assert.deepEqual(await service.active(), middle);
  assert.deepEqual(previewCalibratedBall(legacy.ball, "middle", await service.active()), expected);
});
