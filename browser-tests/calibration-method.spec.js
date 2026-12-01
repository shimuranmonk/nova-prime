import { expect, test } from "@playwright/test";

test("calibration defaults to manual and keeps automatic calibration unavailable", async ({ page }, testInfo) => {
  await page.addInitScript(tablet => localStorage.setItem("nova-prime-tablet-mode", String(tablet)), testInfo.project.name === "tablet");
  await page.addInitScript(() => {
    window.calibrationCameraRequests = 0;
    navigator.mediaDevices.getUserMedia = () => {
      window.calibrationCameraRequests += 1;
      return Promise.reject(new Error("Unexpected camera request"));
    };
  });
  const harnessRequests = [];
  page.on("request", request => {
    if (/(vision-calibration-controller|frame-vision-detector)\.js/.test(request.url())) {
      harnessRequests.push(request.url());
    }
  });
  await page.goto("/#calibration");
  await page.getByRole("button", { name: "Calibrate", exact: true }).click();

  const wizard = page.getByRole("dialog", { name: "Guided calibration" });
  const methods = wizard.getByRole("group", { name: "Calibration method" });
  const manual = methods.getByRole("radio", { name: "Manual Calibration" });
  const auto = methods.getByRole("radio", { name: "Auto Calibration" });
  await expect(manual).toBeChecked();
  await expect(auto).toBeVisible();
  await expect(auto).toBeDisabled();
  await expect(auto).toHaveAccessibleDescription("Coming soon. Automatic calibration is pending validation.");
  await expect(methods.getByText(/pending validation/)).toBeVisible();

  await manual.focus();
  await page.keyboard.press("ArrowRight");
  await expect(manual).toBeChecked();
  await expect(auto).not.toBeChecked();
  await expect(wizard.getByRole("button", { name: /Start Complete/ })).toBeEnabled();
  await wizard.getByRole("button", { name: /Start Standard/ }).click();
  await expect(wizard.getByText("STANDARD CALIBRATION", { exact: true })).toBeVisible();
  await expect(wizard.getByRole("button", { name: "Close calibration" })).toBeVisible();
  await wizard.getByRole("button", { name: "Close calibration" }).click();
  await page.getByRole("button", { name: "Calibrate", exact: true }).click();
  await wizard.getByRole("button", { name: /Start Complete/ }).click();
  await expect(wizard.getByText("COMPLETE CALIBRATION", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.calibrationCameraRequests)).toBe(0);
  expect(harnessRequests).toEqual([]);
});
