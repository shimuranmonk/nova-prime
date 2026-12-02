export const HALF_WIDTH = 76.25;
export const HALF_LENGTH = 137;
export const BATCH_SIZE = 3;

export function validLanding(x, y) {
  return Number.isFinite(x) && Math.abs(x) <= HALF_WIDTH &&
    Number.isFinite(y) && y >= 0 && y <= HALF_LENGTH;
}

export function gridForLanding(x, y) {
  if (!validLanding(x, y)) return null;
  const col = Math.min(15, Math.floor((x + HALF_WIDTH) / (2 * HALF_WIDTH) * 16));
  const row = Math.min(15, Math.floor((HALF_LENGTH - y) / HALF_LENGTH * 16));
  return { zone: Math.floor(row / 2) * 8 + Math.floor(col / 2) + 1,
    quadrant: (row % 2) * 2 + col % 2 + 1 };
}

export function quadrantCenter(zone, quadrant) {
  if (!Number.isInteger(zone) || zone < 1 || zone > 64 ||
      !Number.isInteger(quadrant) || quadrant < 1 || quadrant > 4) return null;
  const row = Math.floor((zone - 1) / 8) * 2 + Math.floor((quadrant - 1) / 2);
  const col = ((zone - 1) % 8) * 2 + (quadrant - 1) % 2;
  return {
    xCm: Number(((col + .5) * (2 * HALF_WIDTH) / 16 - HALF_WIDTH).toFixed(2)),
    yCm: Number((HALF_LENGTH - (row + .5) * HALF_LENGTH / 16).toFixed(2)),
  };
}

export const plannerResult = (outcome) => ({
  landed: "ok", wide: "side", "wide-left": "side-left", "wide-right": "side-right",
})[outcome] ?? outcome;

export function fitObservations(observations) {
  const groups = new Map();
  for (const entry of observations) {
    const key = entry.batchId ?? Symbol();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  }
  return [...groups.values()].flatMap(group => {
    if (group[0].batchId && group.length !== BATCH_SIZE) return [];
    return group.filter(entry => entry.outcome !== "unseen").map(entry => ({
      ball: entry.ball, result: plannerResult(entry.outcome), x: entry.actual?.xCm,
      y: entry.actual?.yCm, second: entry.secondBounce ?? null, weight: 1 / group.length,
    }));
  });
}

export function summarizeBatch(results) {
  const counts = Object.create(null);
  for (const { result } of results) counts[result] = (counts[result] ?? 0) + 1;
  const majority = Object.keys(counts).find(result => counts[result] > results.length / 2);
  const landed = results.filter(entry => entry.result === "ok");
  const mean = axis => landed.reduce((sum, entry) => sum + entry[axis], 0) / landed.length;
  const x = landed.length ? mean("x") : null;
  const y = landed.length ? mean("y") : null;
  const dispersionCm = landed.length < 2 ? null :
    Math.sqrt(landed.reduce((sum, entry) => sum + (entry.x - x) ** 2 + (entry.y - y) ** 2, 0) / landed.length);
  return { result: majority ?? "unseen", x, y, counts, dispersionCm };
}
