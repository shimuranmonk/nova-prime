import { createId } from "../../domain/shared/id.js";
import { DRILL_SCHEMA_VERSION } from "../../domain/drills/schema.js";
import { validateDrill } from "../../domain/drills/validation.js";

export const CUSTOM_GROUPS = Object.freeze(["A", "B", "C"]);
export const MAX_CUSTOM_DRILLS_PER_GROUP = 100;
export const CUSTOM_DRILL_FORMAT = "nova-prime-drills";
export const CUSTOM_DRILL_FORMAT_VERSION = 1;
export const LEGACY_CUSTOM_DRILL_FORMATS = Object.freeze(["nova-ultimate-drills"]);

const clone = (value) => structuredClone(value);

function assertGroup(group) {
  if (!CUSTOM_GROUPS.includes(group)) throw new Error("Custom drill group must be A, B, or C");
}

export function sanitizeDrillName(value) {
  return String(value || "New drill")
    .replace(/[;\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40) || "New drill";
}

function defaultPrograms(idFactory) {
  return {
    1: {
      steps: [{
        id: idFactory("step"),
        enabled: true,
        scatter: 0,
        variants: [{ speed: 5, spin: 3, type: "top", height: 40, drop: 0, bpm: 45, repetitions: 1 }],
      }],
      metadata: {},
    },
    2: null,
    3: null,
  };
}

function regenerateStepIds(programs, idFactory) {
  const copy = clone(programs);
  for (const level of [1, 2, 3]) {
    if (!copy[level]) continue;
    copy[level].steps = copy[level].steps.map((step) => ({ ...step, id: idFactory("step") }));
  }
  return copy;
}

export class CustomDrillService {
  constructor(store, { idFactory = (prefix) => createId(prefix), now = () => new Date().toISOString() } = {}) {
    this.store = store;
    this.idFactory = idFactory;
    this.now = now;
  }

  async list(group = null) {
    if (group != null) assertGroup(group);
    return this.#list(await this.store.getAll("drills"), group);
  }

  #list(records, group = null) {
    return records
      .filter(drill => CUSTOM_GROUPS.includes(drill.group) && ["custom", "imported"].includes(drill.source))
      .filter(drill => group == null || drill.group === group)
      .sort((a, b) => (a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.sortOrder ?? Number.MAX_SAFE_INTEGER) || String(a.createdAt).localeCompare(String(b.createdAt)));
  }

  #mutate(operation) {
    return this.store.mutateCollections(["drills"], ({ drills }) => operation(drills));
  }

  #find(records, id) {
    return records.find(drill => drill.id === id && CUSTOM_GROUPS.includes(drill.group));
  }

  async get(id) {
    const drill = await this.store.get("drills", id);
    return drill && CUSTOM_GROUPS.includes(drill.group) ? drill : null;
  }

  newEditorDraft({ name, group }) {
    assertGroup(group);
    return {
      schemaVersion: DRILL_SCHEMA_VERSION,
      id: this.idFactory("drill"),
      source: "custom",
      name: sanitizeDrillName(name),
      group,
      robotPosition: "middle",
      random: false,
      programs: defaultPrograms(this.idFactory),
    };
  }

  async create({ name = "New drill", group = "A", robotPosition = "middle", random = false, programs } = {}) {
    return this.#mutate(records => {
      assertGroup(group);
      const groupDrills = this.#list(records, group);
      if (groupDrills.length >= MAX_CUSTOM_DRILLS_PER_GROUP) throw new Error(`Group ${group} already contains ${MAX_CUSTOM_DRILLS_PER_GROUP} drills`);
      const timestamp = this.now();
      const drill = {
        schemaVersion: DRILL_SCHEMA_VERSION,
        id: this.idFactory("drill"),
        source: "custom",
        builtinKey: null,
        name: this.#uniqueName(groupDrills, name),
        group,
        robotPosition,
        random,
        programs: programs ? clone(programs) : defaultPrograms(this.idFactory),
        sortOrder: groupDrills.length,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      this.#put(records, drill);
      return drill;
    });
  }

  async update(id, changes = {}) {
    return this.#mutate(records => {
      const drill = this.#find(records, id);
      if (!drill) throw new Error("Custom drill was not found");
      const targetGroup = changes.group ?? drill.group;
      assertGroup(targetGroup);
      const targetDrills = (this.#list(records, targetGroup)).filter((entry) => entry.id !== id);
      if (targetGroup !== drill.group && targetDrills.length >= MAX_CUSTOM_DRILLS_PER_GROUP) throw new Error(`Group ${targetGroup} already contains ${MAX_CUSTOM_DRILLS_PER_GROUP} drills`);
      const updated = {
        ...drill,
        name: this.#uniqueName(targetDrills, changes.name ?? drill.name),
        group: targetGroup,
        robotPosition: changes.robotPosition ?? drill.robotPosition,
        sortOrder: targetGroup === drill.group ? drill.sortOrder : targetDrills.length,
        updatedAt: this.now(),
      };
      this.#put(records, updated);
      if (targetGroup !== drill.group) this.#compactGroup(records, drill.group);
      return updated;
    });
  }

  async saveEditor(id, { programs, random, robotPosition, name }) {
    return this.#mutate(records => {
      const drill = this.#find(records, id);
      if (!drill) throw new Error("Custom drill was not found");
      const updated = {
        ...drill,
        name: name == null || name === drill.name ? drill.name
          : this.#uniqueName((this.#list(records, drill.group)).filter((entry) => entry.id !== id), name),
        programs: clone(programs),
        random: Boolean(random),
        robotPosition: robotPosition ?? drill.robotPosition,
        updatedAt: this.now(),
      };
      this.#put(records, updated);
      return updated;
    });
  }

  async duplicate(id, targetGroup = null) {
    return this.#mutate(records => {
      const source = this.#find(records, id);
      if (!source) throw new Error("Custom drill was not found");
      return this.#copyDrill(records, source, targetGroup ?? source.group, `${source.name} copy`);
    });
  }

  async saveEditorAs(id, { name, programs, random, robotPosition }) {
    return this.#mutate(records => {
      const source = this.#find(records, id);
      if (!source) throw new Error("Custom drill was not found");
      return this.#copyDrill(records, { ...source, programs, random, robotPosition }, source.group, name);
    });
  }

  #copyDrill(records, source, group, name) {
    assertGroup(group);
    const groupDrills = this.#list(records, group);
    if (groupDrills.length >= MAX_CUSTOM_DRILLS_PER_GROUP) throw new Error(`Group ${group} already contains ${MAX_CUSTOM_DRILLS_PER_GROUP} drills`);
    const timestamp = this.now();
    const copy = {
      ...clone(source),
      id: this.idFactory("drill"),
      source: "custom",
      name: this.#uniqueName(groupDrills, name),
      group,
      programs: regenerateStepIds(source.programs, this.idFactory),
      sortOrder: groupDrills.length,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.#put(records, copy);
    return copy;
  }

  async copyBuiltin(source, group = "A", name = source.name) {
    return this.#mutate(records => {
      assertGroup(group);
      const groupDrills = this.#list(records, group);
      if (groupDrills.length >= MAX_CUSTOM_DRILLS_PER_GROUP) throw new Error(`Group ${group} is full`);
      const timestamp = this.now();
      const copy = { ...clone(source), schemaVersion: DRILL_SCHEMA_VERSION,
        id: this.idFactory("drill"), source: "custom", builtinKey: null,
        name: this.#uniqueName(groupDrills, name), group,
        programs: regenerateStepIds(source.programs, this.idFactory),
        sortOrder: groupDrills.length, createdAt: timestamp, updatedAt: timestamp };
      this.#put(records, copy);
      return copy;
    });
  }

  async delete(id) {
    return this.#mutate(records => {
      const drill = this.#find(records, id);
      if (!drill) return false;
      records.splice(records.indexOf(drill), 1);
      this.#compactGroup(records, drill.group);
      return true;
    });
  }

  async move(id, direction) {
    return this.#mutate(records => {
      if (![1, -1].includes(direction)) throw new Error("Move direction must be -1 or 1");
      const drill = this.#find(records, id);
      if (!drill) throw new Error("Custom drill was not found");
      const all = this.#list(records);
      const group = all.filter((entry) => entry.group === drill.group);
      const index = group.findIndex((entry) => entry.id === id);
      const target = index + direction;
      if (target < 0 || target >= group.length) return false;
      [group[index], group[target]] = [group[target], group[index]];
      const reordered = new Map(group.map((entry, order) => [entry.id, { ...entry, sortOrder: order, updatedAt: this.now() }]));
      for (const entry of reordered.values()) this.#put(records, entry);
      return true;
    });
  }

  async export(ids = null) {
    const records = await this.list();
    const selected = ids == null ? records : records.filter((record) => ids.includes(record.id));
    return {
      format: CUSTOM_DRILL_FORMAT,
      version: CUSTOM_DRILL_FORMAT_VERSION,
      createdAt: this.now(),
      drills: clone(selected),
    };
  }

  async import(payload) {
    return this.#mutate(records => {
      if (!payload || ![CUSTOM_DRILL_FORMAT, ...LEGACY_CUSTOM_DRILL_FORMATS].includes(payload.format) || payload.version !== CUSTOM_DRILL_FORMAT_VERSION || !Array.isArray(payload.drills)) {
        throw new Error("Unsupported Nova Prime drill file");
      }
      const existing = this.#list(records);
      const working = clone(existing);
      const ids = new Set(records.map((drill) => drill.id));
      const added = [];
      for (const raw of payload.drills) {
        const candidate = clone(raw);
        if (!CUSTOM_GROUPS.includes(candidate.group)) throw new Error("Imported drill has an invalid group");
        if (!["custom", "imported"].includes(candidate.source)) throw new Error("Imported file contains a non-custom drill");
        const groupDrills = working.filter((drill) => drill.group === candidate.group);
        if (groupDrills.length >= MAX_CUSTOM_DRILLS_PER_GROUP) throw new Error(`Group ${candidate.group} already contains ${MAX_CUSTOM_DRILLS_PER_GROUP} drills`);
        if (ids.has(candidate.id) || typeof candidate.id !== "string" || !candidate.id) candidate.id = this.idFactory("drill");
        candidate.source = "imported";
        candidate.name = this.#uniqueName(groupDrills, candidate.name);
        candidate.sortOrder = groupDrills.length;
        candidate.createdAt = candidate.createdAt || this.now();
        candidate.updatedAt = this.now();
        const validation = validateDrill(candidate);
        if (!validation.valid) throw new Error(`Invalid imported drill ${candidate.name}: ${validation.issues[0]?.message ?? "validation failed"}`);
        ids.add(candidate.id);
        working.push(candidate);
        added.push(candidate);
      }
      records.push(...added);
      return { added: added.length, drills: added };
    });
  }

  #uniqueName(records, value) {
    const base = sanitizeDrillName(value);
    const taken = new Set(records.map((drill) => drill.name.toLowerCase()));
    if (!taken.has(base.toLowerCase())) return base;
    for (let suffix = 2; ; suffix += 1) {
      const candidate = `${base.slice(0, Math.max(1, 40 - String(suffix).length - 1))} ${suffix}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  }

  #put(records, drill) {
    const validation = validateDrill(drill);
    if (!validation.valid) throw new Error(validation.issues[0]?.message ?? "Custom drill validation failed");
    const index = records.findIndex(entry => entry.id === drill.id);
    if (index < 0) records.push(drill);
    else records[index] = drill;
  }

  #compactGroup(records, group) {
    this.#list(records, group).forEach((drill, sortOrder) => {
      this.#put(records, { ...drill, sortOrder });
    });
  }
}
