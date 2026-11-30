import assert from "node:assert/strict";
import test from "node:test";
import { LIVE_TRAINING_MAX_AMOUNT, usesTrainerSeries } from "../src/application/live-training-options.js";

test("live pause availability follows Trainer packet dispatch", () => {
  const program = { steps: [{ enabled: true, scatter: 0, variants: [{}] }, { enabled: false, scatter: 1, variants: [{}, {}] }] };
  assert.equal(LIVE_TRAINING_MAX_AMOUNT, 255);
  assert.equal(usesTrainerSeries(program, { trainer: false, randomOrder: true }), false);
  assert.equal(usesTrainerSeries(program, { trainer: true, randomOrder: false }), false);
  assert.equal(usesTrainerSeries(program, { trainer: true, randomOrder: true }), true);
  program.steps[0].variants.push({});
  assert.equal(usesTrainerSeries(program, { trainer: true, randomOrder: false }), true);
});
