import { createFrameVisionDetector } from "./frame-vision-detector.js";

const SAMPLE_STEP = 2;
const MAX_BOUNCE_CONFIDENCE = 0.85;

function ballMask({ data, width }, columns, rows) {
  const mask = new Uint8Array(columns * rows);
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const pixel = 4 * (row * SAMPLE_STEP * width + column * SAMPLE_STEP);
      const red = data[pixel];
      const green = data[pixel + 1];
      const blue = data[pixel + 2];
      const white = Math.min(red, green, blue) >= 185 && Math.max(red, green, blue) - Math.min(red, green, blue) <= 45;
      const orange = red >= 175 && green >= 65 && red - green >= 30 && green - blue >= 25;
      mask[row * columns + column] = Number(white || orange);
    }
  }
  return mask;
}

function movingCandidates(mask, previous, columns, rows) {
  const visited = new Uint8Array(mask.length);
  const candidates = [];
  for (let index = 0; index < mask.length; index += 1) {
    if (!mask[index] || visited[index]) continue;
    const stack = [index];
    visited[index] = 1;
    let count = 0;
    let changed = 0;
    let sumX = 0;
    let sumY = 0;
    while (stack.length) {
      const current = stack.pop();
      const x = current % columns;
      const y = Math.floor(current / columns);
      count += 1;
      changed += 1 - previous[current];
      sumX += x;
      sumY += y;
      const neighbors = [
        x > 0 ? current - 1 : -1,
        x + 1 < columns ? current + 1 : -1,
        y > 0 ? current - columns : -1,
        y + 1 < rows ? current + columns : -1,
      ];
      for (const neighbor of neighbors) {
        if (mask[neighbor] && !visited[neighbor]) {
          visited[neighbor] = 1;
          stack.push(neighbor);
        }
      }
    }
    if (count >= 3 && count <= 150 && changed / count >= 0.25) {
      candidates.push({ x: SAMPLE_STEP * sumX / count, y: SAMPLE_STEP * sumY / count });
    }
  }
  return candidates;
}

function estimateBounce(points, mapper) {
  if (!mapper || points.length < 5) return null;
  const [early, before, peak, after, late] = points.slice(-5);
  if (before.y - early.y < 2 || peak.y - before.y < 2 ||
      peak.y - after.y < 2 || after.y - late.y < 2) return null;

  // Fit a local parabola using frame timestamps, with time zero at the peak sample.
  const leftTime = before.time - peak.time;
  const rightTime = after.time - peak.time;
  const leftSlope = (before.y - peak.y) / leftTime;
  const rightSlope = (after.y - peak.y) / rightTime;
  const curvature = (rightSlope - leftSlope) / (rightTime - leftTime);
  const slope = leftSlope - curvature * leftTime;
  const offset = -slope / (2 * curvature);
  const adjacent = offset < 0 ? before : after;
  const fraction = offset / (adjacent.time - peak.time);
  const bouncePixel = {
    x: peak.x + (adjacent.x - peak.x) * fraction,
    y: peak.y + (curvature * offset + slope) * offset,
  };
  const table = mapper.mapPixel(bouncePixel);
  if (!Number.isFinite(table?.xCm) || !Number.isFinite(table?.yCm) ||
      Math.abs(table.xCm) > 76.25 || table.yCm < 0 || table.yCm > 137) return null;
  return { outcome: "landed", bouncePixel, confidence: MAX_BOUNCE_CONFIDENCE };
}

export function createA55FrameAnalyzer() {
  let previous = null;
  let currentShot = null;
  let dimensions = "";
  let lastTime = -Infinity;
  let points = [];

  return ({ shotId, frame, imageData, tableMapper }) => {
    const { width, height } = imageData;
    const frameDimensions = `${width}x${height}`;
    if (currentShot !== shotId || dimensions !== frameDimensions) {
      currentShot = shotId;
      dimensions = frameDimensions;
      previous = null;
      lastTime = -Infinity;
      points = [];
    }
    const time = frame.mediaTime * 1000;
    if (!Number.isFinite(time) || time <= lastTime) return null;
    if (time - lastTime > 65) points = [];
    lastTime = time;
    const columns = Math.ceil(width / SAMPLE_STEP);
    const rows = Math.ceil(height / SAMPLE_STEP);
    const mask = ballMask(imageData, columns, rows);
    const candidates = previous ? movingCandidates(mask, previous, columns, rows) : [];
    previous = mask;

    const latest = points.at(-1);
    const earlier = points.at(-2);
    const expected = earlier ? {
      x: latest.x + (latest.x - earlier.x) * (time - latest.time) / (latest.time - earlier.time),
      y: latest.y + (latest.y - earlier.y) * (time - latest.time) / (latest.time - earlier.time),
    } : latest;
    const distance = candidate => Math.hypot(candidate.x - expected.x, candidate.y - expected.y);
    const maxDistance = Math.hypot(width, height) * 0.2;
    let candidate = candidates.length === 1 ? candidates[0] : null;
    if (expected) {
      const ranked = candidates
        .map(point => ({ point, distance: distance(point) }))
        .filter(entry => entry.distance <= maxDistance)
        .sort((a, b) => a.distance - b.distance);
      candidate = ranked[0]?.distance + 6 < (ranked[1]?.distance ?? Infinity) ? ranked[0].point : null;
    }
    if (!candidate) {
      points = [];
      return null;
    }
    points.push({ ...candidate, time });
    points = points.slice(-5);
    return estimateBounce(points, tableMapper);
  };
}

export function createA55BallTracker({ findTableCorners } = {}) {
  return createFrameVisionDetector({ analyzeFrame: createA55FrameAnalyzer(), findTableCorners });
}
