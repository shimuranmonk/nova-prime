import { expect, test } from "@playwright/test";

test("Chrome recognizes Prime's standalone web app manifest", async ({ page }) => {
  await page.goto("/");
  const cdp = await page.context().newCDPSession(page);
  const manifest = await cdp.send("Page.getAppManifest");
  expect(manifest.errors).toEqual([]);
  expect(new URL(manifest.url).pathname).toBe("/manifest.json");
  expect(JSON.parse(manifest.data)).toMatchObject({
    name: "Nova Prime",
    display: "standalone",
    start_url: "./",
    scope: "./",
  });
  const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
  expect(installabilityErrors).toEqual([]);
});
