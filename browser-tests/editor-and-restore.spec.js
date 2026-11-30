import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }, testInfo) => {
  await page.addInitScript(tablet => {
    localStorage.setItem("nova-prime-tablet-mode", String(tablet));
  }, testInfo.project.name === "tablet");
});

test("Visual Ball Editor sliders have accessible names", async ({ page }, testInfo) => {
  await page.goto("/#train");
  if (testInfo.project.name === "tablet") {
    await page.locator("#tablet-editor-tab").click();
    const newDrill = page.getByRole("dialog", { name: "New drill" });
    await newDrill.getByLabel("Drill title").fill("Browser regression drill");
    await newDrill.getByRole("button", { name: "OK", exact: true }).click();
  } else {
    await page.getByRole("tab", { name: /My drills/ }).click();
    await page.getByRole("button", { name: /New Drill/ }).click();
    const newDrill = page.getByRole("dialog", { name: "New drill" });
    await newDrill.getByLabel("Name", { exact: true }).fill("Browser regression drill");
    await newDrill.getByRole("button", { name: "Save drill" }).click();
    await page.getByRole("button", { name: "Edit Browser regression drill" }).click();
    await page.getByRole("button", { name: "Edit balls" }).click();
  }

  const editor = page.getByRole("dialog", { name: "Visual drill editor" });
  const gridToggle = editor.getByRole("button", { name: "Player-side grid" });
  const grid = editor.locator("[data-placement-grid]");
  await expect(grid).toBeHidden();
  await gridToggle.click();
  await expect(grid).toBeVisible();
  await expect(gridToggle).toHaveAttribute("aria-pressed", "true");
  const gridBounds = await grid.boundingBox();
  const table = await editor.locator("[data-placement-table]").boundingBox();
  if (testInfo.project.name === "tablet") {
    expect(Math.abs(gridBounds.x - (table.x + table.width / 2))).toBeLessThan(2);
    expect(gridBounds.width).toBeLessThan(table.width / 2);
  } else {
    expect(Math.abs(gridBounds.y - (table.y + table.height / 2))).toBeLessThan(2);
    expect(gridBounds.height).toBeLessThan(table.height / 2);
  }
  await gridToggle.click();
  await expect(grid).toBeHidden();
  await expect(editor.getByRole("slider", { name: /^Height$/i })).toBeVisible();
  if (testInfo.project.name === "phone") {
    await editor.getByRole("tab", { name: "Parameters" }).click();
  }
  for (const name of ["Speed", "Spin", "Drop", "BPM", "Reps", "Height", "Scatter"]) {
    await expect(editor.getByRole("slider", { name: new RegExp(`^${name}$`, "i") })).toBeVisible();
  }
});

for (const [theme, surface] of [
  ["light", "rgb(255, 255, 255)"],
  ["dark", "rgb(23, 39, 49)"],
  ["court", "rgb(248, 251, 244)"],
  ["auto", "rgb(23, 39, 49)"],
]) {
  test(`backup preview respects the ${theme} theme and Cancel keeps local data`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.addInitScript(value => localStorage.setItem("nova-prime-theme", value), theme);
    await page.goto("/#data");
    const backup = await page.evaluate(async () => {
      const { createBackup } = await import("/src/application/backup/backup-service.js");
      const { MemoryStore } = await import("/src/infrastructure/storage/memory-store.js");
      const { IndexedDbStore } = await import("/src/infrastructure/storage/indexed-db-store.js");
      const storage = await IndexedDbStore.open();
      await storage.put("settings", { id: "browser-restore-test", value: "existing" });
      storage.database.close();
      return createBackup(new MemoryStore({ settings: [{ id: "browser-restore-test", value: "incoming" }] }));
    });
    await page.locator("#import-backup").setInputFiles({
      name: "browser-regression-backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(backup)),
    });
    const dialog = page.getByRole("dialog", { name: "Restore backup" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("0 drills, 0 audio tracks, 0 playlists");
    await expect(dialog).toHaveCSS("background-color", surface);
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    const stored = await page.evaluate(async () => {
      const { IndexedDbStore } = await import("/src/infrastructure/storage/indexed-db-store.js");
      const storage = await IndexedDbStore.open();
      const record = await storage.get("settings", "browser-restore-test");
      storage.database.close();
      return record.value;
    });
    expect(stored).toBe("existing");
  });
}
