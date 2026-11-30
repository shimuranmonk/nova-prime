import { expect, test } from "@playwright/test";

test("Ball picker reports both modes and returns focus after OK", async ({ page }, testInfo) => {
  await page.addInitScript(tablet => {
    localStorage.setItem("nova-prime-tablet-mode", String(tablet));
  }, testInfo.project.name === "tablet");
  await page.goto("/#train");

  const toggle = page.getByRole("button", { name: "Use Trainer repetition logic" });
  const popup = page.getByRole("dialog", { name: "Ball picker" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(popup).toBeHidden();
  for (const [mode, pressed] of [["Trainer", "true"], ["Plus", "false"]]) {
    await toggle.click();
    await expect(popup).toContainText(`Ball picker is now in ${mode} Mode.`);
    await expect(popup.getByRole("button")).toHaveCount(1);
    const ok = popup.getByRole("button", { name: "OK", exact: true });
    await expect(ok).toBeFocused();
    await ok.click();
    await expect(popup).toBeHidden();
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAttribute("aria-pressed", pressed);
  }
});
