import { expect, test } from "@playwright/test";

async function mockRobot(page) {
  await page.waitForFunction(() => typeof window.NOVA_PRIME_CALIBRATION_FIRE === "function");
  await page.evaluate(() => {
    window.calibrationShots = [];
    window.NOVA_PRIME_CALIBRATION_FIRE = async ball => {
      window.calibrationShots.push([ball.speed, ball.spin, ball.height, ball.drop, ball.type, ball.bpm]);
      if (window.delayCalibrationShot) return new Promise(resolve => { window.finishCalibrationShot = resolve; });
      return true;
    };
    window.NOVA_PRIME_LIVE_COMMAND = async () => ({ status: window.failCalibrationStop ? "FAILED" : "EXECUTED" });
  });
}

async function start(page, tablet, viewport) {
  await page.setViewportSize(viewport);
  await page.addInitScript(flag => localStorage.setItem("nova-prime-tablet-mode", String(flag)), tablet);
  await page.goto("/#calibration");
  await mockRobot(page);
  await page.getByRole("button", { name: "Calibrate", exact: true }).click();
  const wizard = page.getByRole("dialog", { name: "Guided calibration" });
  await wizard.getByRole("button", { name: /Start Standard/ }).click();
  return wizard;
}

test("three supervised shots, two-way coordinates, skip and undo", async ({ page }, info) => {
  const tablet = info.project.name === "tablet";
  const wizard = await start(page, tablet, tablet ? { width: 960, height: 600 } : { width: 390, height: 760 });
  const fire = wizard.getByRole("button", { name: "Fire one ball" });
  const save = wizard.getByRole("button", { name: "Save observation" });
  const skip = wizard.getByRole("button", { name: "Skip test" });
  const undo = wizard.getByRole("button", { name: "Undo" });
  const x = wizard.locator("[data-cal-x]");
  const y = wizard.locator("[data-cal-y]");
  await expect(wizard.getByText(/Test 1 of .*Ball 1 of 3/)).toBeVisible();
  await fire.click();
  await expect(fire).toHaveCount(0);
  await expect(skip).toBeDisabled();
  await expect(undo).toBeDisabled();
  const layout = await wizard.locator(".calibration-observation").evaluate(el => ({
    table: el.querySelector(".calibration-landing").getBoundingClientRect().x,
    controls: el.querySelector(".calibration-controls").getBoundingClientRect().x,
    scroll: el.scrollHeight - el.clientHeight,
  }));
  expect(layout.scroll).toBeLessThanOrEqual(1);
  if (tablet) {
    expect(layout.controls).toBeLessThan(layout.table);
    await wizard.locator(".cal-direct-quadrants").getByRole("button", { name: "Zone 1, quadrant 1", exact: true }).click();
  } else {
    await wizard.getByRole("button", { name: "Zone 1", exact: true }).click();
    const overlay = wizard.getByRole("group", { name: "Select quadrant" });
    await expect(overlay).toBeInViewport();
    await expect(overlay.getByRole("button", { name: "Zone 1, quadrant 1" })).toBeInViewport();
    await wizard.screenshot({ path: info.outputPath("phone-quadrants.png") });
    await overlay.getByRole("button", { name: "Zone 1, quadrant 1" }).click();
  }
  await expect(wizard.locator("[data-cal-grid-label]")).toHaveText("Zone 1 · 1");
  await expect(x).toHaveValue("-71.48");
  await expect(y).toHaveValue("132.72");
  await x.fill("76.26");
  await save.click();
  await expect(wizard.getByRole("status")).toContainText("within the table bounds");
  await expect(wizard.locator(".calibration-actual")).toBeHidden();
  await x.fill("76.25");
  await y.fill("0");
  await expect(wizard.locator("[data-cal-grid-label]")).toHaveText("Zone 64 · 4");
  await expect(wizard.locator(".calibration-actual")).toBeVisible();
  await wizard.locator("[data-cal-second]").selectOption("yes");
  await wizard.screenshot({ path: info.outputPath("landing.png") });
  await save.click();
  await expect(wizard.getByText(/Test 1 of .*Ball 2 of 3/)).toBeVisible();
  await fire.click();
  await wizard.getByRole("button", { name: "Wide L", exact: true }).click();
  await expect(wizard.locator("[data-cal-second]")).toBeDisabled();
  await save.click();
  await expect(wizard.getByText(/Test 1 of .*Ball 3 of 3/)).toBeVisible();
  await fire.click();
  await wizard.getByRole("button", { name: "Edge", exact: true }).click();
  await x.fill("-25");
  await expect(y).toHaveValue("0");
  await expect(y).not.toBeEditable();
  await wizard.locator("[data-cal-second]").selectOption("no");
  await save.click();
  await expect(wizard.getByText(/Test 2 of .*Ball 1 of 3/)).toBeVisible();
  const shots = await page.evaluate(() => window.calibrationShots);
  expect(shots).toEqual([shots[0], shots[0], shots[0]]);

  await undo.click();
  await expect(wizard.getByText(/Test 1 of .*Ball 3 of 3/)).toBeVisible();
  await expect(x).toHaveValue("-25");
  await expect(wizard.locator("[data-cal-second]")).toHaveValue("no");
  await expect(fire).toHaveCount(0);
  await save.click();
  await skip.click();
  await expect(wizard.getByText(/Test 3 of .*Ball 1 of 3/)).toBeVisible();
  await undo.click();
  await expect(wizard.getByText(/Test 2 of .*Ball 1 of 3/)).toBeVisible();
  expect(await page.evaluate(() => window.calibrationShots.length)).toBe(3);
});

test("failed Stop blocks firing and stale completion cannot resume a shot", async ({ page }, info) => {
  const wizard = await start(page, info.project.name === "tablet", { width: 960, height: 600 });
  const fire = wizard.getByRole("button", { name: "Fire one ball" });
  await page.evaluate(() => { window.delayCalibrationShot = true; window.failCalibrationStop = true; });
  await fire.click();
  await wizard.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(fire).toHaveCount(0);
  await page.evaluate(() => { window.finishCalibrationShot(true); window.failCalibrationStop = false; });
  const retry = wizard.getByRole("button", { name: "Retry Stop" });
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(fire).toBeVisible();
  await expect(wizard.getByText(/Test 1 of .*Ball 1 of 3/)).toBeVisible();
  await expect(wizard.getByRole("button", { name: "Save observation" })).toHaveCount(0);
});

test("Quick Check writes verification and offers explicit refinement and restore", async ({ page }, info) => {
  await page.addInitScript(tablet => localStorage.setItem("nova-prime-tablet-mode", String(tablet)), info.project.name === "tablet");
  await page.goto("/#calibration");
  await page.evaluate(async () => {
    const { openNovaDatabase, IndexedDbStore } = await import("/src/infrastructure/storage/indexed-db-store.js");
    const { createCalibrationProfile } = await import("/src/domain/calibration/schema.js");
    const { PRIOR } = await import("/src/domain/calibration/trainer-physics.js");
    const store = new IndexedDbStore(await openNovaDatabase());
    await store.put("calibrations", createCalibrationProfile({
      status: "complete", physicsModel: { kind: "trainer-v1", parameters: PRIOR },
      observations: [{ outcome: "landed", actual: { xCm: 0, yCm: 55 }, predicted: { xCm: 0, yCm: 60 },
        ball: { speed: 3, spin: 3, height: 45, drop: 0, type: "top" } }],
    }));
  });
  await page.reload();
  await mockRobot(page);
  const quick = page.getByRole("button", { name: "Quick Check", exact: true });
  const wizard = page.getByRole("dialog", { name: "Guided calibration" });
  async function collect() {
    await quick.click();
    for (let shot = 0; shot < 3; shot++) {
      await wizard.getByRole("button", { name: "Fire one ball" }).click();
      await wizard.locator("[data-cal-x]").fill("0");
      await wizard.locator("[data-cal-y]").fill("65");
      await wizard.getByRole("button", { name: "Save observation" }).click();
    }
    for (let objective = 0; objective < 4; objective++) {
      await wizard.getByRole("button", { name: "Skip test" }).click();
    }
    await expect(wizard.getByText("QUICK CHECK COMPLETE")).toBeVisible();
    await expect(wizard.locator("[data-cal-refine]")).not.toBeChecked();
  }
  await collect();
  await wizard.getByRole("button", { name: "Save Quick Check" }).click();
  await expect(page.getByText("Quick Check saved.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Restore previous profile" })).toHaveCount(0);
  await collect();
  await wizard.locator("[data-cal-refine]").check();
  await wizard.getByRole("button", { name: "Save Quick Check" }).click();
  await expect(page.getByText("Quick Check saved and profile refined.")).toBeVisible();
  await page.getByRole("button", { name: "Restore previous profile" }).click();
  await page.getByRole("button", { name: "Restore", exact: true }).click();
  await expect(page.getByText("Previous calibration restored.")).toBeVisible();
});
