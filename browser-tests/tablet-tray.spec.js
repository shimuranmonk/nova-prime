import { expect, test } from "@playwright/test";

test("tablet table rulers, robot controls and tray reordering", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "tablet", "Tablet landscape editor");
  await page.addInitScript(() => localStorage.setItem("nova-prime-tablet-mode", "true"));
  await page.goto("/#train");
  await page.locator("#tablet-editor-tab").click();
  const setup = page.getByRole("dialog", { name: "New drill" });
  await setup.getByLabel("Drill title").fill("Tray reorder regression");
  await setup.getByRole("button", { name: "OK", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Visual drill editor" });

  const table = await editor.locator(".table-preview").boundingBox();
  const ruler = await editor.locator(".table-ruler-y").boundingBox();
  const height = await editor.locator(".height-adjuster").boundingBox();
  const middle = await editor.getByRole("button", { name: "Robot position: middle" }).boundingBox();
  expect(ruler.x).toBeGreaterThanOrEqual(table.x + table.width - 1);
  expect(height.x).toBeGreaterThanOrEqual(ruler.x + ruler.width);
  expect(middle.x + middle.width).toBeLessThan(table.x);
  expect(Math.abs(middle.y + middle.height / 2 - (table.y + table.height / 2))).toBeLessThan(2);
  await expect(editor.locator(".tablet-placement-origin")).toBeVisible();
  expect(table.width / table.height).toBeCloseTo(2.74 / 1.525, 1);
  await expect(editor.locator(".tablet-tray-actions button")).toHaveCount(4);
  await expect(editor.locator(".tablet-tray-actions [data-step-duplicate]")).toBeVisible();
  await expect(editor.locator(".tablet-tray-actions [data-step-delete]")).toBeVisible();
  await expect(editor.getByRole("button", { name: "Move L", exact: true })).toBeVisible();

  const tray = editor.locator("[data-placement-picker]");
  await tray.getByRole("button", { name: "Add ball" }).click();
  await tray.getByRole("button", { name: "Add ball" }).click();
  const first = await tray.getByRole("button", { name: "Ball 1", exact: true }).getAttribute("data-preview-step");
  await tray.getByRole("button", { name: "Ball 1", exact: true }).click();
  await editor.getByRole("button", { name: "Add variant", exact: true }).click();
  const firstVariant = tray.locator(`[data-preview-step="${first}"][data-preview-variant="0"]`);
  const last = tray.getByRole("button", { name: "Ball 3", exact: true });
  const end = await last.boundingBox();
  const start = await firstVariant.boundingBox();
  const client = await page.context().newCDPSession(page);
  await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: start.x + start.width / 2, y: start.y + start.height / 2 }] });
  await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: end.x + end.width / 2, y: end.y + end.height / 2 }] });
  await expect(last).toHaveClass(/tray-drop-target/);
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  const tileNames = () => tray.locator("[data-preview-step]").evaluateAll(tiles => tiles.map(tile => tile.getAttribute("aria-label")));
  await expect.poll(tileNames).toEqual(["Ball 2", "Ball 3", "Ball 1a", "Ball 1b"]);
  await expect(editor.getByRole("status").filter({ hasText: "Ball 1 moved to position 3." })).toBeVisible();
  await editor.getByRole("button", { name: "Move L", exact: true }).click();
  await expect.poll(tileNames).toEqual(["Ball 2", "Ball 1a", "Ball 1b", "Ball 3"]);

  await editor.getByRole("button", { name: "Save program", exact: true }).click();
  await expect(editor).toBeHidden();
  await page.reload();
  await page.getByRole("tab", { name: /My drills/ }).click();
  await page.getByRole("button", { name: "Edit Tray reorder regression" }).click();
  await page.getByRole("button", { name: "Edit balls" }).click();
  await expect.poll(tileNames).toEqual(["Ball 2", "Ball 1a", "Ball 1b", "Ball 3"]);
});
