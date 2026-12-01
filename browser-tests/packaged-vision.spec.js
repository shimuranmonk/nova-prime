import {test,expect} from "@playwright/test";
test.skip(!process.env.NOVA_VISION_TEST_DIRECTORY, "Build a vision ZIP and set NOVA_VISION_TEST_DIRECTORY to its build directory.");
test.use({launchOptions:{args:["--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream"]}});
test("packaged camera setup, one reviewed shot and cleanup",async({page})=>{
  await page.goto("/" + process.env.NOVA_VISION_TEST_DIRECTORY + "/index.html#calibration");
  await page.getByRole("button",{name:"Calibrate",exact:true}).click();
  await page.getByRole("radio",{name:"Auto Calibration"}).check();
  const panel=page.locator("[data-camera-panel]");
  await expect(panel.getByRole("status")).toContainText("Tap player end, left");
  const image=panel.locator("canvas");
  const box=await image.boundingBox();
  for(const [x,y] of [[.1,.85],[.9,.85],[.8,.15],[.2,.15],[.5,.5]]) {
    await image.click({position:{x:x*box.width,y:y*box.height}});
  }
  await panel.getByRole("button",{name:"Confirm marker check"}).click();
  await page.evaluate(()=>{window.fireCount=0;window.NOVA_PRIME_CALIBRATION_FIRE=async()=>{window.fireCount++;return true;};});
  await page.getByRole("button",{name:/Start Standard/}).click();
  await page.getByRole("button",{name:"Fire one ball"}).click();
  await expect(page.getByRole("button",{name:"Record & continue"})).toBeVisible({timeout:10000});
  expect(await page.evaluate(()=>window.fireCount)).toBe(1);
  await expect(page.getByRole("button",{name:"Export session evidence"})).toBeVisible();
  await page.getByRole("button",{name:"Discard and repeat shot"}).click();
  await expect(page.getByRole("button",{name:"Fire one ball"})).toBeVisible();
  await page.getByRole("button",{name:"Close calibration"}).click();
});
