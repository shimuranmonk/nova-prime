import { expect, test } from "@playwright/test";

async function startReps(page, trainer = false) {
  await page.addInitScript(() => {
    let listener;
    let handshakeWrite = 0;
    let release;
    const rig = { drills: 0, stops: 0, hold: false, pending: false };
    function notify(bytes) {
      listener({ target: { value: new DataView(Uint8Array.from(bytes).buffer) } });
    }
    rig.done = () => notify([0, 2, 3, 0, 5, 1, 0]);
    rig.release = () => release();
    const readCharacteristic = {
      addEventListener: (_, callback) => { listener = callback; },
      startNotifications: async () => {},
    };
    const writeCharacteristic = {
      async writeValue(bytes) {
        if (handshakeWrite < 4) {
          const stage = handshakeWrite++;
          setTimeout(() => notify(stage === 0
            ? new TextEncoder().encode("HEADERABCDEF123456CODE")
            : [0]), 0);
        } else if (bytes.length > 7) {
          rig.drills++;
          if (rig.hold) {
            rig.pending = true;
            await new Promise(resolve => { release = resolve; });
            rig.pending = false;
          }
        } else if (bytes[3] === 1) {
          rig.stops++;
        }
      },
    };
    const service = {
      getCharacteristic: async uuid => uuid.endsWith("ff01") ? writeCharacteristic : readCharacteristic,
    };
    const gatt = {
      connected: false,
      async connect() { this.connected = true; return this; },
      async getPrimaryService() { return service; },
      disconnect() { this.connected = false; },
    };
    Object.defineProperty(navigator, "bluetooth", { value: { requestDevice: async () => ({ gatt }) } });
    window.liveTestRig = rig;
  });
  await page.goto("/#train");
  await page.getByRole("button", { name: "Connect robot" }).click();
  await expect(page.getByRole("button", { name: "Disconnect robot" })).toBeVisible();
  if (trainer) {
    await page.getByRole("button", { name: /Mixed/ }).click();
    await page.getByRole("button", { name: "Random order" }).click();
    await page.getByRole("button", { name: "Use Trainer repetition logic" }).click();
    await page.getByRole("dialog", { name: "Ball picker" }).getByRole("button", { name: "OK" }).click();
    await expect(page.getByLabel("Pause (s)")).toBeVisible();
  }
  await page.getByLabel("Count").fill("1");
  await page.evaluate(() => {
    window.liveTestRig.completed = 0;
    window.NOVA_PRIME_LIVE_BRIDGE.controller.subscribe(snapshot => {
      if (snapshot.state === "COMPLETED") window.liveTestRig.completed++;
    });
  });
}

const state = page => page.evaluate(() => window.NOVA_PRIME_LIVE_BRIDGE.controller.state);
const completed = page => page.evaluate(() => window.liveTestRig.completed);
const stops = page => page.evaluate(() => window.liveTestRig.stops);
const notify = page => page.evaluate(() => window.liveTestRig.done());

for (const trainer of [false, true]) {
  test(`${trainer ? "Trainer" : "Plus"} accepts an early DONE only after the drill write succeeds`, async ({ page }) => {
    await startReps(page, trainer);
    const initialStops = await stops(page);
    await page.evaluate(() => { window.liveTestRig.hold = true; });
    await page.getByRole("button", { name: "Start robot training" }).click();
    await expect.poll(() => page.evaluate(() => window.liveTestRig.pending)).toBe(true);
    await notify(page);
    await notify(page);
    expect(await state(page)).toBe("RUNNING");
    expect(await stops(page)).toBe(initialStops);
    await page.evaluate(() => window.liveTestRig.release());
    await expect.poll(() => completed(page)).toBeGreaterThan(0);
    expect(await stops(page)).toBe(initialStops + 1);
    await notify(page);
    expect(await stops(page)).toBe(initialStops + 1);
  });
}

test("late DONE during Pause and a pending Resume cannot finish the session", async ({ page }) => {
  await startReps(page);
  await page.getByRole("button", { name: "Start robot training" }).click();
  await expect.poll(() => page.evaluate(() => window.liveTestRig.drills)).toBe(1);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect.poll(() => state(page)).toBe("PAUSED");
  const pausedStops = await stops(page);
  await notify(page);
  expect(await state(page)).toBe("PAUSED");

  await page.evaluate(() => { window.liveTestRig.hold = true; });
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.liveTestRig.pending)).toBe(true);
  await notify(page);
  expect(await stops(page)).toBe(pausedStops);
  await page.evaluate(() => window.liveTestRig.release());
  await expect.poll(() => state(page)).toBe("RUNNING");
  expect(await stops(page)).toBe(pausedStops);
  await notify(page);
  await expect.poll(() => completed(page)).toBeGreaterThan(0);
  expect(await stops(page)).toBe(pausedStops + 1);
});
