import { expect, test } from "@playwright/test";

test("Voice commands open within the viewport and preserve touch confirmation", async ({ page }, testInfo) => {
  await page.addInitScript(tablet => {
    localStorage.setItem("nova-prime-tablet-mode", String(tablet));
    localStorage.setItem("nova-prime-theme", "dark");
    window.SpeechRecognition = class {
      start() { window.testRecognition = this; }
      abort() { window.voiceAborts = (window.voiceAborts ?? 0) + 1; }
    };
  }, testInfo.project.name === "tablet");
  await page.goto("/#train");
  const mic = page.getByRole("button", { name: /Voice commands \((on|off)\)/ });
  await mic.scrollIntoViewIfNeeded();
  const scrollTop = await page.evaluate(() => window.scrollY);
  const dialog = page.getByRole("dialog", { name: "Voice commands" });
  await mic.click();
  await expect(dialog).toBeInViewport({ ratio: 1 });
  expect(await dialog.evaluate(element => element.matches(":modal"))).toBe(true);
  await expect(dialog).toHaveCSS("background-color", "rgb(23, 39, 49)");
  await expect(dialog.getByRole("status")).toContainText("Voice controls are off");
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollTop);

  await dialog.getByText("Commands and privacy", { exact: true }).click();
  await expect(dialog.getByText(/does not save|stores no audio/)).toBeVisible();
  await dialog.getByRole("button", { name: "Turn on voice" }).click();
  await dialog.getByRole("button", { name: "Listen", exact: true }).click();
  await expect(dialog.getByRole("status")).toContainText("Listening for one command");
  await dialog.getByRole("button", { name: "Close voice commands" }).click();
  await expect(dialog).toBeHidden();
  await expect(mic).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.voiceAborts)).toBe(1);

  await mic.click();
  await dialog.getByRole("button", { name: "Listen", exact: true }).click();
  await page.evaluate(() => window.testRecognition.onresult({
    results: [[{ transcript: "Nova start", confidence: 0.99 }]],
  }));
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Confirm start", exact: true })).toBeFocused();
  expect(await page.evaluate(() => window.NOVA_PRIME_LIVE_BRIDGE.controller.state)).toBe("IDLE");
});

test("Training Mode uses Intensity as the heading and enlarges Reps and Time amounts", async ({ page }, testInfo) => {
  await page.addInitScript(tablet => {
    localStorage.setItem("nova-prime-tablet-mode", String(tablet));
  }, testInfo.project.name === "tablet");
  await page.goto("/#train");
  const setup = page.getByRole("region", { name: "Session setup" });
  await expect(setup.getByRole("heading", { name: "Intensity" })).toBeVisible();
  await expect(setup.getByRole("heading", { name: "Session Setup" })).toHaveCount(0);
  for (const [tab, label] of [["Reps", "Count"], ["Time", "Duration (s)"]]) {
    await setup.getByRole("button", { name: tab, exact: true }).click();
    await expect(setup.getByLabel(label)).toHaveCSS("font-size", "15.2px");
    await expect(setup.getByText(label, { exact: true })).toHaveCSS("font-size", "12.8px");
  }
});
