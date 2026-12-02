import { expect, test } from "@playwright/test";

test("calibration defaults to manual and keeps automatic calibration unavailable", async ({ page }, testInfo) => {
  await page.addInitScript(tablet => localStorage.setItem("nova-prime-tablet-mode", String(tablet)), testInfo.project.name === "tablet");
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
  const tablet = testInfo.project.name === "tablet";
  if (tablet) {
    const setup = wizard.locator(".calibration-setup");
    const width = await setup.evaluate(el => el.querySelector(".calibration-method").offsetWidth / el.clientWidth);
    expect(width).toBeGreaterThan(.95);
    await wizard.screenshot({ path: testInfo.outputPath("tablet-setup.png") });
  }
  await wizard.getByRole("button", { name: /Start Standard/ }).click();
  await expect(wizard.getByText("STANDARD CALIBRATION", { exact: true })).toBeVisible();
  if (tablet) {
    const layout = await wizard.locator(".calibration-observation").evaluate(el => ({
      width: el.querySelector(".calibration-table").offsetWidth,
      scroll: el.scrollHeight - el.clientHeight,
    }));
    expect(layout.width).toBeGreaterThan(570);
    expect(layout.scroll).toBeLessThanOrEqual(1);
    await wizard.screenshot({ path: testInfo.outputPath("tablet-grid.png") });
  }
});

test("the wizard defaults to Middle and offers a deliberate side setup", async ({ page }) => {
  await page.goto("/#calibration");
  await page.getByRole("button", { name: "Calibrate", exact: true }).click();
  const wizard = page.getByRole("dialog", { name: "Guided calibration" });
  const position = wizard.getByLabel("Robot position");
  await expect(position).toHaveValue("middle");
  await position.selectOption("left");
  await expect(wizard.getByText(/60 cm left of the centre line/)).toBeVisible();
  await position.selectOption("right");
  await wizard.getByRole("button", { name: /Start Standard/ }).click();
  await expect(wizard.getByText(/60 cm right of the centre line/)).toBeVisible();
  await expect(wizard.getByRole("button", { name: "Fire one ball" })).toBeEnabled();
});
