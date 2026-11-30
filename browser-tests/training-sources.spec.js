import { expect, test } from "@playwright/test";

test("playlist selection, scroll and focus survive Training Mode refreshes", async ({ page }) => {
  await page.goto("/test/browser/training-sources.html");
  const result = page.locator("#result");
  await expect(result).toHaveText(/^(PASS|FAIL)\b/, { timeout: 20_000 });
  expect(await result.textContent()).toMatch(/^PASS\b/);
});
