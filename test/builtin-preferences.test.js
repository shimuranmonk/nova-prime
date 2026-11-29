import assert from "node:assert/strict";
import test from "node:test";
import { BuiltinPreferencesService, builtinRandomOrder } from "../src/application/drills/builtin-preferences.js";
import { getBuiltinDrill } from "../src/domain/drills/builtin-catalog.js";
import { MemoryStore } from "../src/infrastructure/storage/memory-store.js";

test("built-in playback order is independently configurable per level", async () => {
  const store = new MemoryStore();
  const service = new BuiltinPreferencesService(store);
  const drill = getBuiltinDrill("builtin:all-random");

  assert.equal(builtinRandomOrder(drill, 1), true);
  const preferences = await service.setRandom(drill, 1, false);
  assert.equal(builtinRandomOrder(drill, 1, preferences), false);
  assert.equal(builtinRandomOrder(drill, 2, preferences), true);

  const reloaded = await service.load();
  assert.deepEqual(reloaded, preferences);
  assert.deepEqual(await service.reset(), {});
  assert.deepEqual(await service.load(), {});
});

test("single-ball built-ins stay sequential", async () => {
  const service = new BuiltinPreferencesService(new MemoryStore());
  const drill = getBuiltinDrill("builtin:push-b");
  const preferences = await service.setRandom(drill, 3, true);
  assert.equal(builtinRandomOrder(drill, 3, preferences), false);
});

test("built-in program edits survive order changes and restore clears both", async () => {
  const store = new MemoryStore();
  const service = new BuiltinPreferencesService(store);
  const drill = getBuiltinDrill("builtin:all-random");
  const programs = structuredClone(drill.programs);
  const original = programs[1].steps[0].variants[0].bpm;
  programs[1].steps[0].variants[0].bpm = original === 80 ? 60 : 80;
  await service.saveProgram(drill, { programs, robotPosition: "left", randomByLevel: { 1: false } });
  await service.setRandom(drill, 2, false);
  assert.deepEqual((await service.load())[drill.id], { 1: false, 2: false });
  const edits = await new BuiltinPreferencesService(store).loadPrograms();
  assert.equal(edits[drill.id].programs[1].steps[0].variants[0].bpm, programs[1].steps[0].variants[0].bpm);
  assert.equal(edits[drill.id].robotPosition, "left");
  assert.equal(getBuiltinDrill(drill.id).programs[1].steps[0].variants[0].bpm, original);
  await service.reset();
  assert.deepEqual(await service.loadPrograms(), {});
  assert.deepEqual(await service.load(), {});
});
