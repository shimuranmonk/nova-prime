const DEFAULT_THRESHOLDS = Object.freeze({ autoAccept: 0.90, confirm: 0.70 });
const TABLE_WIDTH_CM = 152.5;
const PLAYER_HALF_LENGTH_CM = 137;

const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));
const finite = (value) => Number.isFinite(Number(value));

function solveLinearSystem(matrix, values) {
  const size = values.length;
  const augmented = matrix.map((row, index) => [...row, values[index]]);
  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(augmented[row][column]) > Math.abs(augmented[pivot][column])) pivot = row;
    }
    if (Math.abs(augmented[pivot][column]) < 1e-10) throw new Error("Table corner mapping is degenerate");
    [augmented[column], augmented[pivot]] = [augmented[pivot], augmented[column]];
    const divisor = augmented[column][column];
    for (let cell = column; cell <= size; cell += 1) augmented[column][cell] /= divisor;
    for (let row = 0; row < size; row += 1) {
      if (row === column) continue;
      const factor = augmented[row][column];
      for (let cell = column; cell <= size; cell += 1) augmented[row][cell] -= factor * augmented[column][cell];
    }
  }
  return augmented.map((row) => row[size]);
}

function homographyFromPairs(pairs) {
  const matrix = [];
  const values = [];
  for (const { source, target } of pairs) {
    const { x, y } = source;
    const { x: u, y: v } = target;
    matrix.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    values.push(u);
    matrix.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    values.push(v);
  }
  const h = solveLinearSystem(matrix, values);
  return Object.freeze([...h, 1]);
}

export function createTableMapper(corners, {
  widthCm = TABLE_WIDTH_CM,
  lengthCm = PLAYER_HALF_LENGTH_CM,
} = {}) {
  const required = ["nearLeft", "nearRight", "netRight", "netLeft"];
  if (!corners || required.some((name) => !finite(corners[name]?.x) || !finite(corners[name]?.y))) {
    throw new Error("Four table corners are required: nearLeft, nearRight, netRight, and netLeft");
  }
  const halfWidth = widthCm / 2;
  const targets = {
    nearLeft: { x: -halfWidth, y: 0 },
    nearRight: { x: halfWidth, y: 0 },
    netRight: { x: halfWidth, y: lengthCm },
    netLeft: { x: -halfWidth, y: lengthCm },
  };
  const homography = homographyFromPairs(required.map((name) => ({ source: corners[name], target: targets[name] })));
  return Object.freeze({
    corners: structuredClone(corners),
    homography,
    mapPixel(point) {
      if (!finite(point?.x) || !finite(point?.y)) throw new Error("A finite image point is required");
      const x = Number(point.x), y = Number(point.y);
      const denominator = homography[6] * x + homography[7] * y + homography[8];
      if (Math.abs(denominator) < 1e-10) throw new Error("Image point cannot be mapped to the table");
      return Object.freeze({
        xCm: (homography[0] * x + homography[1] * y + homography[2]) / denominator,
        yCm: (homography[3] * x + homography[4] * y + homography[5]) / denominator,
      });
    },
  });
}

export function normalizeVisionResult(raw, { shotId, mapper = null, now = () => new Date().toISOString() } = {}) {
  if (!raw || typeof raw !== "object") throw new Error("Vision detector returned no result");
  if (raw.shotId != null && String(raw.shotId) !== String(shotId)) throw new Error("Vision result belongs to a different shot");
  const outcomeMap = Object.freeze({ ok: "landed", landed: "landed", side: "wide", wide: "wide", net: "net", long: "long", unseen: "unseen" });
  const outcome = outcomeMap[raw.outcome ?? raw.result];
  if (!outcome) throw new Error(`Unsupported vision outcome: ${raw.outcome ?? raw.result ?? "missing"}`);
  const confidence = clamp(Number(raw.confidence) || 0, 0, 1);
  let actual = null;
  if (outcome === "landed") {
    if (finite(raw.xCm ?? raw.x) && finite(raw.yCm ?? raw.y)) {
      actual = { xCm: Number(raw.xCm ?? raw.x), yCm: Number(raw.yCm ?? raw.y) };
    } else if (mapper && raw.bouncePixel) {
      actual = mapper.mapPixel(raw.bouncePixel);
    } else {
      throw new Error("A landed vision result requires table coordinates or a mapped bounce pixel");
    }
    const toleranceCm = 3;
    if (Math.abs(actual.xCm) > TABLE_WIDTH_CM / 2 + toleranceCm || actual.yCm < -toleranceCm || actual.yCm > PLAYER_HALF_LENGTH_CM + toleranceCm) {
      throw new Error("A landed vision result is outside the player-side table");
    }
    actual = Object.freeze({
      xCm: clamp(actual.xCm, -TABLE_WIDTH_CM / 2, TABLE_WIDTH_CM / 2),
      yCm: clamp(actual.yCm, 0, PLAYER_HALF_LENGTH_CM),
    });
  }
  return Object.freeze({
    shotId: String(shotId), outcome, actual, confidence,
    detectedAt: raw.detectedAt ?? now(),
    frameTimeMs: finite(raw.frameTimeMs) ? Number(raw.frameTimeMs) : null,
    diagnostics: raw.diagnostics ? structuredClone(raw.diagnostics) : null,
  });
}

export function gateVisionResult(result, thresholds = DEFAULT_THRESHOLDS) {
  if (result.confidence >= thresholds.autoAccept) return "accept";
  if (result.confidence >= thresholds.confirm) return "confirm";
  return "reject";
}

function withTimeout(promise, milliseconds, controller) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller?.abort("Vision observation timed out");
      reject(new Error("Vision observation timed out"));
    }, milliseconds);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export class VisionCalibrationController {
  constructor({
    detector,
    mediaDevices = globalThis.navigator?.mediaDevices,
    thresholds = DEFAULT_THRESHOLDS,
    now = () => new Date().toISOString(),
  } = {}) {
    this.detector = detector;
    this.mediaDevices = mediaDevices;
    this.thresholds = Object.freeze({ ...DEFAULT_THRESHOLDS, ...thresholds });
    this.now = now;
    this.stream = null;
    this.video = null;
    this.mapper = null;
    this.activeShotId = null;
    this.abortController = null;
  }

  get supported() {
    return Boolean(this.detector?.detectShot && this.mediaDevices?.getUserMedia);
  }

  get active() {
    return Boolean(this.stream);
  }

  async start() {
    if (this.stream) return this.stream;
    if (!this.supported) throw new Error("Camera calibration is unavailable in this build");
    this.stream = await this.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 60, min: 30 },
      },
    });
    await this.detector.start?.({ stream: this.stream, track: this.stream.getVideoTracks?.()[0] ?? null });
    return this.stream;
  }

  async attach(video) {
    if (!video || !this.stream) return;
    this.video = video;
    video.srcObject = this.stream;
    video.muted = true;
    video.playsInline = true;
    await video.play?.().catch(() => {});
  }

  setTableCorners(corners) {
    this.mapper = createTableMapper(corners);
    this.detector.setTableMapper?.(this.mapper);
    return this.mapper;
  }

  async calibrateTable() {
    if (!this.stream) await this.start();
    if (!this.detector.calibrateTable) return this.mapper;
    const corners = await this.detector.calibrateTable({ stream: this.stream, video: this.video });
    return corners ? this.setTableCorners(corners) : this.mapper;
  }

  async prepare({ shotId, ball, predicted = null }) {
    if (!this.stream) await this.start();
    this.cancelObservation();
    this.activeShotId = String(shotId);
    if (!this.mapper && this.detector.calibrateTable) await this.calibrateTable();
    await this.detector.arm?.({ shotId: this.activeShotId, ball: structuredClone(ball), predicted, video: this.video, mapper: this.mapper });
  }

  async observe({ shotId, ball, predicted = null, timeoutMs = 4500 } = {}) {
    const expected = String(shotId);
    if (expected !== this.activeShotId) throw new Error("Vision was not armed for this shot");
    this.abortController = new AbortController();
    const raw = await withTimeout(Promise.resolve(this.detector.detectShot({
      shotId: expected,
      ball: structuredClone(ball),
      predicted,
      stream: this.stream,
      video: this.video,
      mapper: this.mapper,
      signal: this.abortController.signal,
    })), timeoutMs, this.abortController);
    if (expected !== this.activeShotId) throw new Error("Stale vision result was discarded");
    const result = normalizeVisionResult(raw, { shotId: expected, mapper: this.mapper, now: this.now });
    return Object.freeze({ ...result, decision: gateVisionResult(result, this.thresholds) });
  }

  cancelObservation() {
    this.abortController?.abort("Observation cancelled");
    this.abortController = null;
    if (this.activeShotId != null) this.detector.cancel?.({ shotId: this.activeShotId });
    this.activeShotId = null;
  }

  async stop() {
    this.cancelObservation();
    await this.detector?.stop?.();
    this.stream?.getTracks?.().forEach((track) => track.stop());
    if (this.video) this.video.srcObject = null;
    this.video = null;
    this.stream = null;
  }
}

export const VISION_CONFIDENCE_THRESHOLDS = DEFAULT_THRESHOLDS;
