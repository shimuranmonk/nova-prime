import assert from "node:assert/strict";
import test from "node:test";
import { createDrillEditor, inheritedStep } from "../src/app/drill-editor.js";

test("Add Step inherits the preceding single ball and scatter", () => {
  const step = inheritedStep({
    enabled: false,
    scatter: 2.5,
    variants: [{ speed: 7, spin: 2, type: "back", height: 65, drop: -4, bpm: 72, repetitions: 3 }],
  });
  assert.equal(step.enabled, true);
  assert.equal(step.scatter, 2.5);
  assert.deepEqual(step.variants[0], { speed: 7, spin: 2, type: "back", height: 65, drop: -4, bpm: 72, repetitions: 3 });
});

test("Add Step converts an inherited Serve to a normal ball and avoids ambiguous scatter", () => {
  const serve = { speed: 2, spin: 5, type: "back", height: -30, drop: 3, bpm: 45, repetitions: 1 };
  const step = inheritedStep({ scatter: 4, variants: [serve, { ...serve, drop: -3 }] });
  assert.equal(step.variants[0].height, 40);
  assert.equal(step.variants[0].drop, 3);
  assert.equal(step.scatter, 0);
});

test("placement and parameter controls edit and save the same variant", async () => {
  const first = inheritedStep();
  Object.assign(first.variants[0], { speed: 1.8, spin: 5.5, type: "back", height: -30 });
  const second = inheritedStep(first);
  second.variants.push({ ...second.variants[0], bpm: 75 });
  const drill = {
    id: "editor-test", name: "Editor test", group: "custom", robotPosition: "middle",
    programs: { 1: { steps: [first, second] } },
  };
  const controls = new Map();
  const root = {
    innerHTML: "",
    querySelector: (selector) => controls.get(selector)?.[0] ?? null,
    querySelectorAll: (selector) => controls.get(selector) ?? [],
  };
  function control(selector, props = {}) {
    const listeners = new Map();
    const item = {
      ...props,
      addEventListener: (type, callback) => listeners.set(type, callback),
      fire: (type, event = {}) => listeners.get(type)?.({ preventDefault() {}, ...event }),
    };
    controls.set(selector, [item]);
    return item;
  }
  const marker = control("[data-preview-step]", {
    dataset: { previewStep: second.id, previewVariant: "1" }, style: {},
  });
  const firstSelector = control("[data-first-ball]", {
    dataset: { previewStep: first.id, previewVariant: "0" },
  });
  controls.get("[data-preview-step]").push(firstSelector);
  const table = control("[data-placement-table]", {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    setPointerCapture() {},
    querySelector: () => null,
    querySelectorAll: () => [],
  });
  const bpm = control("[data-ball-field]", { dataset: { ballField: "bpm" }, value: "80" });
  const save = control("[data-editor-save]");
  const remove = control("[data-placement-delete]");
  const serveToggle = control("[data-placement-serve]");
  const orderToggle = control("[data-editor-random]");
  let saved;
  let tabletMode = false;
  const editor = createDrillEditor({
    dialog: { addEventListener() {}, showModal() {}, close() {}, querySelector: () => null },
    root,
    isTabletMode: () => tabletMode,
    service: {
      get: async () => drill,
      saveEditor: async (_, draft) => { saved = draft; return draft; },
    },
  });

  await editor.open(drill.id);
  assert.match(root.innerHTML, /class="serve-bounce"/);
  assert.match(root.innerHTML, /BPM · SEQ/);
  orderToggle.fire("click");
  assert.match(root.innerHTML, /data-editor-random aria-pressed="true"/);
  assert.match(root.innerHTML, /BPM · RND/);
  orderToggle.fire("click");
  assert.match(root.innerHTML, /BPM · SEQ/);
  serveToggle.fire("click");
  assert.match(root.innerHTML, /data-placement-serve aria-pressed="false"/);
  assert.doesNotMatch(root.innerHTML, /class="serve-bounce"/);
  await editor.open(drill.id);
  assert.match(root.innerHTML, /Ball 2a/);
  assert.match(root.innerHTML, /Ball 2b/);
  table.fire("pointerdown", { button: 0, pointerId: 1, clientX: 50, clientY: 75, target: { closest: () => marker } });
  table.fire("pointermove", { pointerId: 1, clientX: 25, clientY: 80 });
  table.fire("pointerup", { pointerId: 1, clientX: 25, clientY: 80 });
  assert.match(root.innerHTML, /aria-selected="true">Ball 2b/);
  assert.doesNotMatch(root.innerHTML, /class="serve-bounce"/);
  firstSelector.fire("click");
  assert.match(root.innerHTML, /style="left:25%;top:80%"[^>]*aria-pressed="false" aria-label="Ball 2b/);
  marker.fire("click");
  bpm.fire("change");
  await save.fire("click");
  const edited = saved.programs[1].steps;
  assert.deepEqual(edited[0], first);
  assert.deepEqual(edited[1].variants[0], second.variants[0]);
  assert.equal(edited[1].variants[1].bpm, 80);
  assert.notEqual(edited[1].variants[1].drop, second.variants[1].drop);

  await editor.open(drill.id);
  marker.fire("click");
  remove.fire("click");
  assert.doesNotMatch(root.innerHTML, /Ball 2b/);
  assert.match(root.innerHTML, /aria-selected="true">Ball 2/);
  remove.fire("click");
  assert.match(root.innerHTML, /data-placement-delete[^>]* disabled>/);
  remove.fire("click");
  await save.fire("click");
  assert.deepEqual(saved.programs[1].steps, [first]);

  tabletMode = true;
  await editor.open(drill.id);
  assert.match(root.innerHTML, /editor-tablet-workspace/);
  assert.match(root.innerHTML, /tablet-drill-title">.*>Editor test<\/button><\/h2>/);
  assert.match(root.innerHTML, /data-editor-rename[\s\S]*data-editor-close[\s\S]*data-msync-copy[\s\S]*data-editor-export/);
  assert.match(root.innerHTML, /data-editor-save-as/);
  assert.match(root.innerHTML, /tablet-single-ball-fields/);
  assert.match(root.innerHTML, /tray-serve/);
  assert.match(root.innerHTML, /tray-variant/);
  assert.doesNotMatch(root.innerHTML, />VDrill Editor</);
  assert.match(root.innerHTML, /<footer[^>]*><div class="tablet-footer-readout"[\s\S]*class="placement-readout"[\s\S]*class="preview-outcome[\s\S]*data-editor-cancel[\s\S]*data-editor-save/);
  assert.equal(root.innerHTML.split('class="preview-outcome').length - 1, 1);
  assert.doesNotMatch(root.innerHTML, /data-editor-tab=|data-editor-variant=|data-placement-serve/);
  for (const selector of [
    "data-placement-picker", "data-editor-add-step", "data-variant-duplicate",
    "data-step-enabled", "data-ball-serve", 'data-ball-field="height"', "data-editor-save ", "data-editor-save-as ",
  ]) {
    assert.equal(root.innerHTML.split(selector).length - 1, 1, selector);
  }
  marker.fire("click");
  assert.match(root.innerHTML, /aria-pressed="true"\s+aria-label="Ball 2b"/);
  assert.match(root.innerHTML, /data-placement-picker[\s\S]*aria-label="Ball 2b"[^>]*>2b<\/button><button[^>]*data-editor-add-step/);
  assert.match(root.innerHTML, /tablet-robot-tools[\s\S]*data-robot-position="left"[\s\S]*data-placement-table/);
  assert.match(root.innerHTML, /tablet-tray-actions[\s\S]*data-variant-duplicate[\s\S]*data-editor-random/);
  table.fire("pointerdown", { button: 0, pointerId: 2, clientX: 80, clientY: 75, target: { closest: () => marker } });
  table.fire("pointermove", { pointerId: 2, clientX: 85, clientY: 75 });
  table.fire("pointerup", { pointerId: 2, clientX: 85, clientY: 75 });
  assert.match(root.innerHTML, /style="left:85%;top:75%"[^>]*aria-pressed="true" aria-label="Ball 2b:/);
  assert.match(root.innerHTML, /<strong>Aim · /);
  assert.match(root.innerHTML, /data-placement-line/);
  assert.match(root.innerHTML, /transform="translate\(0 100\) rotate\(-90\)"/);
  bpm.fire("change");
  await save.fire("click");
  assert.deepEqual(saved.programs[1].steps[1].variants[0], second.variants[0]);
  assert.equal(saved.programs[1].steps[1].variants[1].bpm, 80);
  assert.notEqual(saved.programs[1].steps[1].variants[1].drop, second.variants[1].drop);
  tabletMode = false;
  await editor.open(drill.id);
  assert.match(root.innerHTML, /data-editor-tab="placement"/);
});
