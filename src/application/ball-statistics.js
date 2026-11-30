export class BallStatistics {
  constructor(store) { this.store = store; }
  async totals() { return (await this.store.get("settings", "ball-statistics")) ?? { id: "ball-statistics", balls: 0, drills: 0 }; }
  change(transform) {
    return this.store.mutateCollections(["settings"], collections => {
      const old = collections.settings.find(record => record.id === "ball-statistics") ?? { id: "ball-statistics", balls: 0, drills: 0 };
      const next = transform(old);
      for (const key of ["balls", "drills"]) if (!Number.isSafeInteger(next[key]) || next[key] < 0) throw new Error("Totals must be non-negative whole numbers");
      collections.settings = [...collections.settings.filter(record => record.id !== next.id), next];
      return next;
    });
  }
  set(balls, drills) { return this.change((old) => ({ ...old, balls, drills })); }
  resetBalls() { return this.change((old) => ({ ...old, balls: 0 })); }
  completed(balls) { return this.change((old) => ({ ...old, balls: old.balls + balls, drills: old.drills + 1 })); }
}
