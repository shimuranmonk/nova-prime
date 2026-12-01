import { test, expect } from "@playwright/test";

// Encode real VP8 keyframes in a short WebM so replay exercises Chrome's decoder.
async function makeClip(page) {
  const encoded = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 160; canvas.height = 120;
    const ctx = canvas.getContext("2d");
    return [28,28,28,28,28,28,28,28,34,44,62,78,69,56,48,40,32].map((y,i) => {
      ctx.fillStyle = "#184839"; ctx.fillRect(0,0,160,120);
      ctx.fillStyle = "white"; ctx.fillRect(20+Math.max(0,i-7)*10-3,y-3,7,7);
      return canvas.toDataURL("image/webp",0.95).split(",")[1];
    });
  });
  function element(id, ...parts) {
    const data = Buffer.concat(parts);
    let length = data.length, bytes = 1;
    while (length >= 2 ** (7 * bytes) - 1) bytes++;
    const size = Buffer.alloc(bytes);
    size.writeUIntBE(length,0,bytes); size[0] |= 1 << (8-bytes);
    return Buffer.concat([Buffer.from(id,"hex"),size,data]);
  }
  const number = (id,n) => element(id,Buffer.from([n]));
  const str = (id,s) => element(id,Buffer.from(s));
  const header = element("1a45dfa3",number("4286",1),number("42f7",1),number("42f2",4),number("42f3",8),str("4282","webm"),number("4287",2),number("4285",2));
  const duration = Buffer.alloc(8); duration.writeDoubleBE(850);
  const info = element("1549a966",element("2ad7b1",Buffer.from([15,66,64])),str("4d80","Prime"),str("5741","Prime"),element("4489",duration));
  const tracks = element("1654ae6b",element("ae",number("d7",1),number("73c5",1),number("83",1),str("86","V_VP8"),element("e0",number("b0",160),number("ba",120))));
  const blocks = encoded.map((data,i) => {
    const webp = Buffer.from(data,"base64"), offset = webp.indexOf("VP8 ");
    if (offset < 0) throw new Error("Missing VP8 keyframe");
    const block = Buffer.from([129,0,0,128]); block.writeInt16BE(i*50,1);
    return element("a3",block,webp.subarray(offset+8,offset+8+webp.readUInt32LE(offset+4)));
  });
  return Buffer.concat([header, element("18538067",info,tracks,element("1f43b675",number("e7",0),...blocks))]);
}

test("known VP8 clip decodes and replays a reviewed table bounce", async ({ page }) => {
  await page.goto("/experimental/vision-calibration/replay.html");
  const bytes = await makeClip(page);
  await page.getByLabel("Recorded clip").setInputFiles({ name:"bounce.webm",mimeType:"video/webm",buffer:bytes });
  await expect(page.getByRole("status")).toHaveText("Mark the near left corner.");
  const video = page.locator("video");
  // Disable native media controls while marking this tiny fixture.
  await video.evaluate(v => { v.controls = false; v.playbackRate = 0.5; });
  for (const [x,y] of [[5,110],[155,110],[155,8],[5,8]]) await video.click({ position:{x,y} });
  await page.getByRole("button",{name:"Analyze from current position"}).click();
  await expect(page.getByRole("status")).toContainText("Estimated bounce");
});

test("wizard waits for a processed camera frame before a simulated single fire", async ({ page }) => {
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const { createCalibrationWizard } = await import("/src/app/calibration-wizard.js");
    const dialog = document.createElement("dialog"), root = document.createElement("div");
    dialog.append(root); document.body.append(dialog);
    const events = [];
    let firstFrame;
    const session = {
      setup(panel, ready) { ready(true); },
      capture() {
        events.push("capture");
        return {first:new Promise(resolve => { firstFrame=resolve; }),result:Promise.resolve({estimate:{xCm:2,yCm:18},reason:"Candidate",shotId:"a",photo:null})};
      }, cancel(){}, close(){}
    };
    const wizard = createCalibrationWizard({dialog,root,createCamera:()=>session,onFire:async()=>{events.push("fire");return true;}});
    wizard.open(); root.querySelector("[data-cal-auto]").click();
    root.querySelector("[data-cal-mode]").click(); root.querySelector("[data-cal-fire]").click();
    const before = events.slice(); firstFrame(); await new Promise(resolve=>setTimeout(resolve,0));
    return {before,events,x:root.querySelector("[data-cal-x]").value,review:!!root.querySelector("[data-cal-record]")};
  });
  expect(result).toEqual({before:["capture"],events:["capture","fire"],x:"2",review:true});
});
