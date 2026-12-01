import assert from "node:assert/strict";
import { test } from "node:test";
import { createA55BallTracker, createA55FrameAnalyzer } from "../experimental/vision-calibration/a55-ball-tracker.js";

const width = 160;
const height = 120;
const tableMapper = { mapPixel: ({ x, y }) => ({ xCm: x - 80, yCm: 120 - y }) };

function frameWithBall(x, y, color) {
  const data = new Uint8ClampedArray(width * height * 4);
  // Include a static bright line to exercise motion filtering.
  for (let column = 0; column < width; column += 1) data.set([240, 240, 240], (10 * width + column) * 4);
  for (let row = y - 3; row <= y + 3; row += 1) {
    for (let column = x - 3; column <= x + 3; column += 1) {
      data.set(color, (row * width + column) * 4);
    }
  }
  return { data, width, height };
}

function runFrames(analyze, positions, { color = [240, 240, 240], shotId = () => "one", mapper = tableMapper } = {}) {
  return positions.map((y, index) => analyze({
    shotId: shotId(index),
    frame: { mediaTime: index / 60 },
    imageData: frameWithBall(20 + index * 10, y, color),
    tableMapper: mapper,
  }));
}

for (const color of [[240, 240, 240], [235, 145, 35]]) {
  test(`detects a mapped bounce for RGB ${color.join(", ")}`, () => {
    const results = runFrames(createA55FrameAnalyzer(), [34, 44, 62, 78, 69, 56], { color });
    assert.deepEqual(results.slice(0, -1), Array(5).fill(null));
    const bounce = results.at(-1);
    assert.equal(bounce.outcome, "landed");
    assert.ok(bounce.bouncePixel.x > 50 && bounce.bouncePixel.x < 60);
    assert.ok(bounce.bouncePixel.y >= 78 && bounce.bouncePixel.y < 82);
    assert.ok(bounce.confidence < 0.90);
  });
}

test("requires a reversal, one continuous shot, and a player-side mapping", () => {
  const bounce = [34, 44, 62, 78, 69, 56];
  const results = [
    runFrames(createA55FrameAnalyzer(), [34, 44, 54, 64, 74, 84]),
    runFrames(createA55FrameAnalyzer(), bounce, { shotId: index => index < 4 ? "one" : "two" }),
    runFrames(createA55FrameAnalyzer(), bounce, { mapper: null }),
    runFrames(createA55FrameAnalyzer(), bounce, { mapper: { mapPixel: () => ({ xCm: 0, yCm: -10 }) } }),
  ];
  for (const observations of results) assert.ok(observations.every(result => result === null));
  assert.equal(typeof createA55BallTracker().detectShot, "function");
});
