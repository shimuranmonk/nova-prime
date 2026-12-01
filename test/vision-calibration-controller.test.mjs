import assert from "node:assert/strict";
import {
  VisionCalibrationController,
  createTableMapper,
  gateVisionResult,
  normalizeVisionResult,
} from "../experimental/vision-calibration/vision-calibration-controller.js";

function close(actual, expected, epsilon = 1e-6) {
  assert.ok(Math.abs(actual - expected) < epsilon, `${actual} should be close to ${expected}`);
}

const mapper = createTableMapper({
  nearLeft: { x: 100, y: 900 },
  nearRight: { x: 1100, y: 900 },
  netRight: { x: 900, y: 300 },
  netLeft: { x: 300, y: 300 },
});

for (const [pixel, table] of [
  [{ x: 100, y: 900 }, { xCm: -76.25, yCm: 0 }],
  [{ x: 1100, y: 900 }, { xCm: 76.25, yCm: 0 }],
  [{ x: 900, y: 300 }, { xCm: 76.25, yCm: 137 }],
  [{ x: 300, y: 300 }, { xCm: -76.25, yCm: 137 }],
]) {
  const mapped = mapper.mapPixel(pixel);
  close(mapped.xCm, table.xCm);
  close(mapped.yCm, table.yCm);
}

const normalized = normalizeVisionResult({
  shotId: "shot-7",
  outcome: "ok",
  bouncePixel: { x: 600, y: 900 },
  confidence: 0.96,
}, { shotId: "shot-7", mapper, now: () => "2026-12-01T06:00:00.000Z" });
close(normalized.actual.xCm, 0);
close(normalized.actual.yCm, 0);
assert.equal(normalized.outcome, "landed");
assert.equal(gateVisionResult(normalized), "accept");
assert.equal(gateVisionResult({ confidence: 0.80 }), "confirm");
assert.equal(gateVisionResult({ confidence: 0.69 }), "reject");
assert.throws(() => normalizeVisionResult({ shotId: "wrong", outcome: "net", confidence: 1 }, { shotId: "shot-7" }), /different shot/);
assert.throws(() => normalizeVisionResult({ shotId: "shot-7", outcome: "landed", x: 90, y: 80, confidence: 1 }, { shotId: "shot-7" }), /outside/);

const track = { stopped: false, stop() { this.stopped = true; } };
const stream = { getVideoTracks: () => [track], getTracks: () => [track] };
const detector = {
  armed: null,
  async arm(context) { this.armed = context.shotId; },
  async detectShot({ shotId }) { return { shotId, outcome: "landed", x: 20, y: 80, confidence: 0.93 }; },
};
const controller = new VisionCalibrationController({
  detector,
  mediaDevices: { async getUserMedia() { return stream; } },
  now: () => "2026-12-01T06:00:00.000Z",
});
assert.equal(controller.supported, true);
await controller.start();
await controller.prepare({ shotId: "shot-8", ball: { speed: 3, spin: 5, type: "top", height: 40, drop: 0 } });
const result = await controller.observe({ shotId: "shot-8", timeoutMs: 100 });
assert.equal(result.decision, "accept");
assert.deepEqual(result.actual, { xCm: 20, yCm: 80 });
await controller.stop();
assert.equal(track.stopped, true);

console.log("vision calibration tests passed");
