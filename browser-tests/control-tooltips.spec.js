import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }, testInfo) => {
  await page.addInitScript(tablet => localStorage.setItem("nova-prime-tablet-mode", String(tablet)), testInfo.project.name === "tablet");
});

test("buttons and dynamically rendered icon controls show tooltips", async ({ page }) => {
  await page.goto("/#train");
  const tooltip = page.getByRole("tooltip");
  await page.getByRole("button", { name: "Open application menu" }).hover();
  await expect(tooltip).toHaveText("Open application menu");
  await page.getByRole("button", { name: "Start robot training" }).hover();
  await expect(tooltip).toHaveText("Start robot training");
  await page.getByRole("button", { name: "Time", exact: true }).click();
  await page.getByRole("button", { name: /Voice commands/ }).hover();
  await expect(tooltip).toContainText("Voice commands");
  await page.keyboard.press("Escape");
  await expect(tooltip).toBeHidden();
});

for (const [theme, surface] of [
  ["light", "rgb(255, 255, 255)"],
  ["dark", "rgb(23, 39, 49)"],
  ["court", "rgb(248, 251, 244)"],
  ["auto", "rgb(23, 39, 49)"],
]) {
  test(`long-press drill dialog and its tooltips follow ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.addInitScript(value => localStorage.setItem("nova-prime-theme", value), theme);
    await page.goto("/#train");
    await page.getByRole("button", { name: "Push BH", exact: true }).click({ delay: 700 });
    const modal = page.getByRole("dialog", { name: "Push BH", exact: true });
    await expect(modal).toBeVisible();
    await expect(modal).toHaveCSS("background-color", surface);
    await modal.getByRole("button", { name: "Save to My Drills" }).hover();
    await expect(modal.getByRole("tooltip")).toHaveText("Save a copy in your current My Drills group");
    await expect(modal.getByRole("tooltip")).toHaveCSS("background-color", surface);
    await modal.getByRole("button", { name: "Cancel" }).click();
    await expect(modal).toBeHidden();
  });
}
