import { createA55FrameAnalyzer } from "./a55-ball-tracker.js";
import { createTableMapper } from "./vision-calibration-controller.js";

const video = document.querySelector("video");
const file = document.querySelector("input");
const analyzeButton = document.querySelector("#analyze");
const resetButton = document.querySelector("#reset");
const status = document.querySelector("#status");
const canvas = document.createElement("canvas");
const context = canvas.getContext("2d", { willReadFrequently: true });
const order = ["nearLeft", "nearRight", "netRight", "netLeft"];
const labels = ["near left", "near right", "net right", "net left"];
let corners = [];
let clipUrl;

function updateCorners() {
  analyzeButton.disabled = corners.length !== order.length || !video.requestVideoFrameCallback;
  status.textContent = !video.requestVideoFrameCallback ? "This browser does not support video frame callbacks."
    : corners.length === order.length ? "Corners marked. Ready to analyze."
      : `Mark the ${labels[corners.length]} corner.`;
}

file.addEventListener("change", () => {
  if (!file.files[0]) return;
  if (clipUrl) URL.revokeObjectURL(clipUrl);
  clipUrl = URL.createObjectURL(file.files[0]);
  corners = [];
  analyzeButton.disabled = true;
  video.src = clipUrl;
  status.textContent = "Loading clip.";
});
video.addEventListener("loadeddata", updateCorners);
video.addEventListener("error", () => { status.textContent = "The browser could not play this clip."; });
resetButton.addEventListener("click", () => {
  corners = [];
  updateCorners();
});
video.addEventListener("click", event => {
  if (!video.paused || !video.videoWidth || corners.length === order.length) return;
  const rect = video.getBoundingClientRect();
  corners.push({
    x: (event.clientX - rect.left) * video.videoWidth / rect.width,
    y: (event.clientY - rect.top) * video.videoHeight / rect.height,
  });
  updateCorners();
});

analyzeButton.addEventListener("click", async () => {
  let mapper;
  try {
    mapper = createTableMapper(Object.fromEntries(order.map((key, index) => [key, corners[index]])));
  } catch (error) {
    status.textContent = error.message;
    return;
  }
  file.disabled = true;
  resetButton.disabled = true;
  analyzeButton.disabled = true;
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const analyze = createA55FrameAnalyzer();
  let frames = 0;
  let missedFrames = 0;
  let previousPresented;
  let callback;
  function finish(message) {
    video.cancelVideoFrameCallback(callback);
    video.removeEventListener("ended", onEnd);
    video.removeEventListener("pause", onPause);
    video.pause();
    file.disabled = false;
    resetButton.disabled = false;
    analyzeButton.disabled = false;
    status.textContent = `${message} Analyzed ${frames} frames, with ${missedFrames} missed callbacks.`;
  }
  function onEnd() { finish("No mapped bounce found."); }
  function onPause() { finish(video.ended ? "No mapped bounce found." : "Analysis paused."); }
  function processFrame(_, frame) {
    if (previousPresented !== undefined) missedFrames += Math.max(0, frame.presentedFrames - previousPresented - 1);
    previousPresented = frame.presentedFrames;
    frames += 1;
    try {
      context.drawImage(video, 0, 0);
      const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
      const result = analyze({ shotId: "replay", frame, imageData, tableMapper: mapper });
      if (result) {
        const { xCm, yCm } = mapper.mapPixel(result.bouncePixel);
        finish(`Estimated bounce at x ${xCm.toFixed(1)} cm, y ${yCm.toFixed(1)} cm. Review against the clip.`);
        return;
      }
      callback = video.requestVideoFrameCallback(processFrame);
    } catch (error) {
      finish(error.message);
    }
  }
  status.textContent = "Analyzing clip.";
  video.addEventListener("ended", onEnd);
  video.addEventListener("pause", onPause);
  callback = video.requestVideoFrameCallback(processFrame);
  try {
    await video.play();
  } catch (error) {
    finish(error.message);
  }
});
