import { validateDrill } from "../../domain/drills/validation.js";

const SETTINGS_ID = "builtin-playback";

function levelKey(level) {
  return String([1, 2, 3].includes(Number(level)) ? Number(level) : 1);
}

function hasMultipleActiveSteps(drill, level) {
  const program = drill?.programs?.[levelKey(level)] ?? drill?.programs?.[1];
  return (program?.steps ?? []).filter((step) => step.enabled).length > 1;
}

export function builtinRandomOrder(drill, level, preferences = {}) {
  if (!drill || drill.source !== "builtin" || !hasMultipleActiveSteps(drill, level)) return false;
  const saved = preferences?.[drill.id]?.[levelKey(level)];
  return typeof saved === "boolean" ? saved : Boolean(drill.random);
}

export function applyBuiltinProgramEdits(drill, programsById) {
  const changes = drill && programsById[drill.id];
  return changes ? { ...drill, ...changes } : drill;
}

export class BuiltinPreferencesService {
  constructor(store) {
    this.store = store;
  }

  async load() {
    const record = await this.store.get("settings", SETTINGS_ID);
    return structuredClone(record?.randomByLevel ?? {});
  }

  async loadPrograms() {
    const record = await this.store.get("settings", SETTINGS_ID);
    return structuredClone(record?.programsById ?? {});
  }

  async saveProgram(drill, { programs, robotPosition, randomByLevel }) {
    if (drill?.source !== "builtin") throw new Error("Built-in drill required");
    const updated = { ...drill, programs, robotPosition };
    const validation = validateDrill(updated);
    if (!validation.valid) throw new Error(validation.issues[0].message);
    return this.#update((record, save) => {
      const orders = { ...record?.randomByLevel };
      if (Object.keys(randomByLevel).length) orders[drill.id] = { ...orders[drill.id], ...randomByLevel };
      save({
        id: SETTINGS_ID,
        randomByLevel: orders,
        programsById: { ...record?.programsById, [drill.id]: { programs: structuredClone(programs), robotPosition } },
      });
      return updated;
    });
  }

  async setRandom(drill, level, enabled) {
    if (!drill || drill.source !== "builtin") throw new Error("Built-in drill required");
    return this.#update((record, save) => {
      const preferences = { ...record?.randomByLevel };
      const drillPreferences = { ...(preferences[drill.id] ?? {}) };
      drillPreferences[levelKey(level)] = Boolean(enabled) && hasMultipleActiveSteps(drill, level);
      preferences[drill.id] = drillPreferences;
      save({ ...record, id: SETTINGS_ID, randomByLevel: preferences });
      return preferences;
    });
  }

  #update(transform) {
    return this.store.mutateCollections(["settings"], ({ settings }) => {
      const index = settings.findIndex(record => record.id === SETTINGS_ID);
      return transform(settings[index], record => {
        if (index < 0) settings.push(record);
        else settings[index] = record;
      });
    });
  }

  async reset() {
    await this.store.delete("settings", SETTINGS_ID);
    return {};
  }
}
