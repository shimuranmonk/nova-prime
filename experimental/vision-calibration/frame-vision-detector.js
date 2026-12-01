// Browser camera adapter for a separately tested ball and bounce detector.
// analyzeFrame() owns the computer-vision algorithm and returns null until a shot result exists.
export function createFrameVisionDetector({ analyzeFrame, findTableCorners = null, onStart = null, onStop = null } = {}) {
  if (typeof analyzeFrame !== "function") throw new Error("analyzeFrame must be a function");
  let canvas = null;
  let context = null;
  let armed = null;
  let cancelledShotId = null;
  let tableMapper = null;

  function ensureCanvas(video) {
    const width = video.videoWidth || 1920;
    const height = video.videoHeight || 1080;
    if (!canvas) {
      canvas = document.createElement("canvas");
      context = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
    }
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  }

  async function nextFrame(video, signal) {
    if (signal.aborted) throw new DOMException("Observation cancelled", "AbortError");
    if (typeof video.requestVideoFrameCallback === "function") {
      return new Promise((resolve, reject) => {
        const onAbort = () => reject(new DOMException("Observation cancelled", "AbortError"));
        signal.addEventListener("abort", onAbort, { once: true });
        video.requestVideoFrameCallback((now, metadata) => {
          signal.removeEventListener("abort", onAbort);
          resolve({ now, mediaTime: metadata.mediaTime, presentedFrames: metadata.presentedFrames });
        });
      });
    }
    await new Promise((resolve, reject) => {
      const frame = requestAnimationFrame(resolve);
      signal.addEventListener("abort", () => { cancelAnimationFrame(frame); reject(new DOMException("Observation cancelled", "AbortError")); }, { once: true });
    });
    return { now: performance.now(), mediaTime: video.currentTime, presentedFrames: null };
  }

  return Object.freeze({
    async start(context2) {
      await onStart?.(context2);
    },
    setTableMapper(mapper) {
      tableMapper = mapper;
    },
    async calibrateTable(context2) {
      if (!findTableCorners) return null;
      return findTableCorners(context2);
    },
    async arm(context2) {
      armed = context2;
      cancelledShotId = null;
    },
    cancel({ shotId }) {
      cancelledShotId = String(shotId);
    },
    async detectShot({ shotId, video, ball, predicted, signal }) {
      if (!video) throw new Error("Camera preview is not attached");
      if (!armed || String(armed.shotId) !== String(shotId)) throw new Error("Detector is not armed for this shot");
      ensureCanvas(video);
      while (!signal.aborted && cancelledShotId !== String(shotId)) {
        const frame = await nextFrame(video, signal);
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
        const result = await analyzeFrame({
          shotId: String(shotId), ball, predicted, frame,
          imageData, width: canvas.width, height: canvas.height,
          tableMapper,
        });
        if (result) return { shotId: String(shotId), ...result };
      }
      throw new DOMException("Observation cancelled", "AbortError");
    },
    async stop() {
      armed = null;
      cancelledShotId = null;
      await onStop?.();
    },
  });
}

/*
Load the detector before bootstrap.js:

import { createFrameVisionDetector } from "./frame-vision-detector.js";
import { analyzeCalibrationFrame } from "./a55-ball-tracker.js";

globalThis.NOVA_PRIME_VISION_DETECTOR = createFrameVisionDetector({
  analyzeFrame: analyzeCalibrationFrame,
});

analyzeCalibrationFrame() should return one of:

{ outcome: "landed", bouncePixel: { x: 1042, y: 611 }, confidence: 0.96 }
{ outcome: "net", confidence: 0.94 }
{ outcome: "long", confidence: 0.91 }
{ outcome: "wide", confidence: 0.92 }

It should return null while the shot is still being tracked.
*/
