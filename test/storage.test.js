import assert from "node:assert/strict";
import test from "node:test";
import { BACKUP_FORMAT, createBackup, exportRestoreRecovery, prepareBackupRestore, restoreBackup, validateBackup } from "../src/application/backup/backup-service.js";
import { createSessionRecord } from "../src/domain/statistics/schema.js";
import { MemoryStore } from "../src/infrastructure/storage/memory-store.js";
import { sha256Hex } from "../src/application/music/music-library-service.js";
import { BallStatistics } from "../src/application/ball-statistics.js";
import { CustomDrillService } from "../src/application/drills/custom-drill-service.js";
import { createTrack } from "../src/domain/music/schema.js";

test("memory storage isolates written and returned records", async () => {
  const store = new MemoryStore();
  const source = { id: "record_1", outcome: "completed" };
  await store.put("sessionRecords", source);
  source.outcome = "changed";
  const stored = await store.get("sessionRecords", "record_1");
  assert.equal(stored.outcome, "completed");
  stored.outcome = "changed-again";
  assert.equal((await store.get("sessionRecords", "record_1")).outcome, "completed");
});

test("backup round trip restores all validated collections", async () => {
  const source = new MemoryStore();
  await source.put("sessionRecords", createSessionRecord({ id: "record_1", outcome: "completed", simulation: true }));
  await source.put("settings", { id: "theme", value: "dark" });
  const backup = await createBackup(source, { now: () => "2026-11-09T00:00:00.000Z" });
  assert.equal(backup.format, "nova-prime-backup");
  assert.equal(backup.format, BACKUP_FORMAT);

  const target = new MemoryStore({ sessionRecords: [{ id: "old_record", outcome: "stopped" }] });
  const result = await restoreBackup(target, backup);
  assert.equal(result.counts.sessionRecords, 1);
  assert.equal((await target.getAll("sessionRecords"))[0].id, "record_1");
  assert.equal((await target.get("settings", "theme")).value, "dark");
});

test("backup round trip preserves playable audio blobs", async () => {
  const audioBlob = new Blob(["audio"], { type: "audio/mpeg" });
  const track = createTrack({ displayName: "Warmup", byteSize: 5, durationMs: 1000, sha256: await sha256Hex(audioBlob), audioBlob });
  const backup = await createBackup(new MemoryStore({ tracks: [track] }));
  assert.equal(backup.collections.tracks[0].audioEncoding, "base64");
  const target = new MemoryStore();
  await restoreBackup(target, JSON.parse(JSON.stringify(backup)));
  const restored = await target.get("tracks", track.id);
  assert.equal(await restored.audioBlob.text(), "audio");
});

test("pre-rename Nova Ultimate backups remain restorable", async () => {
  const backup = await createBackup(new MemoryStore({ settings: [{ id: "theme", value: "light" }] }));
  const legacy = { ...backup, format: "nova-ultimate-backup" };
  const target = new MemoryStore();
  await restoreBackup(target, legacy);
  assert.equal((await target.get("settings", "theme")).value, "light");
});

test("invalid backup is rejected before stored data changes", async () => {
  const store = new MemoryStore({ sessionRecords: [{ id: "safe_record" }] });
  const invalid = await createBackup(new MemoryStore());
  invalid.collections.sessionRecords.push({ outcome: "missing-id" });
  assert.throws(() => validateBackup(invalid), /Invalid record/);
  await assert.rejects(() => restoreBackup(store, invalid), /Invalid record/);
  assert.equal((await store.getAll("sessionRecords"))[0].id, "safe_record");
});

test("backup validation rejects missing and unknown collections", async () => {
  const backup = await createBackup(new MemoryStore());
  delete backup.collections.settings;
  assert.throws(() => validateBackup(backup), /settings is missing/);

  const withUnknown = await createBackup(new MemoryStore());
  withUnknown.collections.unexpected = [];
  assert.throws(() => validateBackup(withUnknown), /unknown collection/);
});

test("restore preview rejects broken links and modified audio before replacing data", async () => {
  const audioBlob = new Blob(["audio"], { type: "audio/mpeg" });
  const track = createTrack({ id: "track", byteSize: 5, durationMs: 1000, sha256: await sha256Hex(audioBlob), audioBlob });
  const incoming = new MemoryStore({ tracks: [track], playlists: [{ id: "list", name: "List", items: [{ trackId: "track", order: 0 }] }] });
  const backup = await createBackup(incoming);
  const missing = structuredClone(backup);
  missing.collections.tracks = [];
  await assert.rejects(() => prepareBackupRestore(missing), /references missing audio/);
  const corrupt = structuredClone(backup);
  corrupt.collections.tracks[0].audioBase64 = btoa("other");
  await assert.rejects(() => prepareBackupRestore(corrupt), /fingerprint mismatch/);

  const target = new MemoryStore({ settings: [{ id: "theme", value: "dark" }] });
  const preview = await prepareBackupRestore(backup);
  assert.equal(preview.counts.tracks, 1);
  assert.equal((await target.get("settings", "theme")).value, "dark");
  await preview.apply(target);
  assert.equal(await target.get("settings", "theme"), undefined);
  const recovery = await exportRestoreRecovery(target);
  assert.equal(recovery.collections.settings[0].value, "dark");
});

test("concurrent drill creates and statistics writers preserve both writes", async () => {
  const store = new MemoryStore();
  const drills = await Promise.all([
    new CustomDrillService(store).create({ name: "Practice" }),
    new CustomDrillService(store).create({ name: "Practice" }),
  ]);
  assert.deepEqual(drills.map(drill => [drill.name, drill.sortOrder]), [["Practice", 0], ["Practice 2", 1]]);
  const first = new BallStatistics(store);
  await Promise.all([first.completed(3), new BallStatistics(store).completed(5)]);
  assert.deepEqual(await first.totals(), { id: "ball-statistics", balls: 8, drills: 2 });
});
