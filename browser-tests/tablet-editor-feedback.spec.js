import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "tablet", "Tablet editor workspace");
  await page.addInitScript(() => localStorage.setItem("nova-prime-tablet-mode", "true"));
  await page.goto("/#train");
  await page.locator("#tablet-editor-tab").click();
  const drill = page.getByRole("dialog", { name: "New drill" });
  await drill.getByLabel("Drill title").fill("Tablet editor feedback");
  await drill.getByRole("button", { name: "OK", exact: true }).click();
});

test("tablet ball controls fit at full and reduced viewport heights", async ({ page }) => {
  const editor = page.getByRole("dialog", { name: "Visual drill editor" });
  for (const [width, height] of [[1280, 800], [1280, 680], [1280, 600], [960, 600]]) {
    await page.setViewportSize({ width, height });
    const panel = editor.locator(".editor-tablet-parameters");
    const controls = [
      editor.getByText("Active", { exact: true }),
      editor.getByText("Serve", { exact: true }),
      editor.getByRole("button", { name: /^Test ball/ }),
      editor.getByRole("button", { name: "Delete this ball variant" }),
    ];
    const bounds = await panel.boundingBox();
    for (const control of controls) {
      await expect(control).toBeInViewport({ ratio: 1 });
      const box = await control.boundingBox();
      expect(box.y + box.height).toBeLessThanOrEqual(bounds.y + bounds.height);
    }
    await expect(editor.getByRole("button", { name: "Add variant", exact: true })).toBeInViewport({ ratio: 1 });
    const tracks = await panel.getByRole("slider").all();
    const firstTrack = await tracks[0].boundingBox();
    let previousY = -1;
    for (const track of tracks) {
      const box = await track.boundingBox();
      expect(box.height).toBeGreaterThanOrEqual(height >= 700 ? 44 : 32);
      expect(box.width).toBe(firstTrack.width);
      expect(box.x).toBe(firstTrack.x);
      expect(box.y).toBeGreaterThan(previousY);
      previousY = box.y;
      const label = await track.evaluate(el => el.labels[0].getBoundingClientRect().toJSON());
      expect(label.right).toBeLessThanOrEqual(box.x);
      expect(label.top).toBeGreaterThanOrEqual(box.y);
    }
    await expect(editor.getByRole("button", { name: /^Test ball/ })).toBeDisabled();
  }
  const drop = editor.getByRole("spinbutton", { name: "Drop value" });
  await drop.fill("7.9");
  await drop.press("Enter");
  const scatter = editor.getByRole("slider", { name: "Scatter" });
  await expect(scatter).toHaveAttribute("max", "2");
  await expect(editor.getByText("(0 \u2013 2)", { exact: true })).toBeVisible();
});

test("tablet placement keeps the .26 marker and dashed guide during taps and drags", async ({ page }) => {
  const table = page.locator("[data-placement-table]");
  const tank = table.locator(".tablet-placement-origin");
  const target = table.locator("[data-placement-target]");
  const marker = table.locator(".preview-marker.selected");
  const guide = table.locator("[data-placement-line]");
  const bounds = await table.boundingBox();
  const x = bounds.x + bounds.width * 0.75;
  const y = bounds.y + bounds.height * 0.5;
  await page.mouse.click(x, y);

  async function expectPlacement(xPercent, yPercent) {
    await expect(target).toHaveClass(/requested/);
    const requested = await target.evaluate(el => [parseFloat(el.style.left), parseFloat(el.style.top)]);
    expect(requested[0]).toBeCloseTo(xPercent, 0);
    expect(requested[1]).toBeCloseTo(yPercent, 0);
    expect(await marker.evaluate(el => [parseFloat(el.style.left), parseFloat(el.style.top)])).toEqual(requested);
    const [lateral, depth] = await guide.evaluate(el => [el.x2.baseVal.value, el.y2.baseVal.value]);
    expect(lateral).toBeCloseTo(100 - requested[1], 3);
    expect(depth).toBeCloseTo(requested[0], 3);
    await expect(guide).toHaveCSS("stroke-dasharray", "8px, 6px");
  }

  await expectPlacement(75, 50);
  const readout = page.getByRole("group", { name: "Placement and predicted flight" });
  await expect(readout.locator("p.preview-outcome")).toBeVisible();
  await expect(readout).not.toContainText("Aim unreachable");
  const ball = await marker.boundingBox();
  await page.mouse.move(ball.x + ball.width / 2, ball.y + ball.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.82, bounds.y + bounds.height * 0.65, { steps: 5 });
  await expectPlacement(82, 65);
  await page.mouse.up();
  await expectPlacement(82, 65);
  await expect(readout).not.toContainText("Aim unreachable");
  expect(await tank.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).b)).toBe(0);

  const editor = page.getByRole("dialog", { name: "Visual drill editor" });
  await editor.getByRole("slider", { name: "Speed", exact: true }).fill("0");
  await editor.getByRole("slider", { name: "Height", exact: true }).fill("0");
  await editor.getByRole("slider", { name: "Drop", exact: true }).fill("0");
  await editor.getByRole("slider", { name: "Scatter", exact: true }).fill("10");
  await page.mouse.click(bounds.x + bounds.width * 0.6, bounds.y + bounds.height * 0.85);
  await expect(readout).toContainText(/Estimated bounce [\d.]+ cm from aim/);
});
