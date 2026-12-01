import { createTableMapper } from "./vision-calibration-controller.js";
import { createA55FrameAnalyzer } from "./a55-ball-tracker.js";

const keys = ["nearLeft", "nearRight", "netRight", "netLeft"];
const names = ["player end, left", "player end, right", "net, right", "net, left"];

export function createCameraSession() {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  let stream, mapper, dimensions, check, cancelShot;
  let closed = false;
  let ready = false;

  function draw() {
    if (!stream?.getVideoTracks()[0]?.enabled || stream.getVideoTracks()[0].readyState !== "live" ||
        video.readyState < 2 || dimensions !== video.videoWidth + "x" + video.videoHeight) {
      throw new Error("Camera framing changed or the stream ended. Reopen camera setup.");
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  }

  async function setup(panel, onReady) {
    panel.hidden = false;
    panel.innerHTML = '<p role="status">Opening rear camera…</p><canvas aria-label="Tap the four table corners on the camera image"></canvas><button type="button" data-reset>Retake camera setup</button> <button type="button" data-confirm disabled>Confirm marker check</button>';
    const status = panel.querySelector("p");
    const image = panel.querySelector("canvas");
    const confirm = panel.querySelector("[data-confirm]");
    image.style.cssText = "display:block;width:100%;height:auto;touch-action:manipulation";
    const imageCtx = image.getContext("2d");
    const points = [];
    if (!navigator.mediaDevices?.getUserMedia || !video.requestVideoFrameCallback) throw new Error("Use Chrome on localhost or HTTPS with camera access.");
    const acquired = await navigator.mediaDevices.getUserMedia({ audio:false, video:{ facingMode:{ideal:"environment"}, width:{ideal:1280}, height:{ideal:720}, frameRate:{ideal:60} } });
    if (closed) { acquired.getTracks().forEach(track => track.stop()); return; }
    stream = acquired;
    video.srcObject = stream;
    await video.play();
    if (closed) return;
    dimensions = video.videoWidth + "x" + video.videoHeight;
    canvas.width = Math.min(960, video.videoWidth);
    canvas.height = Math.round(canvas.width * video.videoHeight / video.videoWidth);
    image.width = canvas.width;
    image.height = canvas.height;
    function reset() {
      ready = false; mapper = null; check = null; points.length = 0;
      confirm.disabled = true; onReady(false);
      draw();
      imageCtx.drawImage(canvas, 0, 0);
      status.textContent = "Tap " + names[0] + ".";
    }
    panel.querySelector("[data-reset]").onclick = () => { try { reset(); } catch (e) { status.textContent = e.message; } };
    image.onclick = event => {
      if (ready) return;
      const rect = image.getBoundingClientRect();
      const point = { x:(event.clientX-rect.left)*image.width/rect.width, y:(event.clientY-rect.top)*image.height/rect.height };
      if (points.length === 4 && mapper) {
        check = mapper.mapPixel(point);
        const inside = Math.abs(check.xCm) < 76.25 && check.yCm > 0 && check.yCm < 137;
        confirm.disabled = !inside;
        status.textContent = inside ? "Marker reads x " + check.xCm.toFixed(1) + " cm, y " + check.yCm.toFixed(1) + " cm. Confirm only if it matches your measured position." : "Marker must be inside the player half.";
        return;
      }
      points.push(point);
      imageCtx.strokeStyle = "#ffdf00"; imageCtx.lineWidth = 3;
      imageCtx.beginPath(); points.forEach((p,i) => i ? imageCtx.lineTo(p.x,p.y) : imageCtx.moveTo(p.x,p.y));
      if (points.length === 4) imageCtx.closePath();
      imageCtx.stroke(); imageCtx.fillStyle = "#ffdf00"; imageCtx.fillRect(point.x-3,point.y-3,6,6);
      if (points.length < 4) { status.textContent = "Tap " + names[points.length] + "."; return; }
      const turns = points.map((a,i) => {
        const b = points[(i+1)%4], c = points[(i+2)%4];
        return (b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x);
      });
      if (!(turns.every(v=>v>1) || turns.every(v=>v< -1))) { reset(); status.textContent = "Corners crossed or overlapped. Tap " + names[0] + "."; return; }
      mapper = createTableMapper(Object.fromEntries(keys.map((k,i)=>[k,points[i]])));
      status.textContent = "Tap an interior marker whose table coordinates you measured.";
    };
    confirm.onclick = () => { ready = true; confirm.disabled = true; onReady(true); status.textContent = "Camera map confirmed. Keep the mount fixed."; };
    reset();
  }

  function capture(shotId) {
    if (!ready || closed) throw new Error("Complete the camera setup first.");
    const analyze = createA55FrameAnalyzer();
    let firstResolve, firstReject, finish, handle, frames = 0;
    const first = new Promise((resolve,reject) => { firstResolve=resolve; firstReject=reject; });
    const result = new Promise(resolve => { finish=resolve; });
    const history = [];
    function end(estimate=null, photo=null, reason="No candidate") {
      clearTimeout(timeout);
      video.cancelVideoFrameCallback(handle);
      if (!frames) firstReject(new Error(reason));
      finish({ shotId, estimate, photo, frames, reason, corners:mapper.corners, marker:check, dimensions });
      cancelShot = null;
    }
    const timeout = setTimeout(()=>end(null,null,"Camera observation timed out"), 5000);
    cancelShot = () => end(null,null,"Observation cancelled");
    function frame(_, metadata) {
      try {
        draw();
        const pixels = ctx.getImageData(0,0,canvas.width,canvas.height);
        history.push(pixels); if (history.length > 3) history.shift();
        const hit = analyze({ shotId, frame:metadata, imageData:pixels, tableMapper:mapper });
        frames++; firstResolve();
        if (hit) {
          ctx.putImageData(history[0],0,0);
          ctx.strokeStyle="#ffdf00"; ctx.lineWidth=2; ctx.beginPath();
          ctx.arc(hit.bouncePixel.x, hit.bouncePixel.y, 10, 0, Math.PI*2); ctx.stroke();
          end(mapper.mapPixel(hit.bouncePixel),canvas.toDataURL("image/jpeg",0.7),"Candidate"); return;
        }
        handle = video.requestVideoFrameCallback(frame);
      } catch (e) { end(null,null,e.message); }
    }
    handle = video.requestVideoFrameCallback(frame);
    return { first, result };
  }
  return { setup, capture, cancel:()=>cancelShot?.(), close() { closed=true; cancelShot?.(); stream?.getTracks().forEach(track=>track.stop()); video.srcObject=null; } };
}
