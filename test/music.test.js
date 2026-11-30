import assert from "node:assert/strict";
import test from "node:test";
import { AudioPlayer } from "../src/application/music/audio-player.js";
import { MusicLibraryService, readAudioDuration } from "../src/application/music/music-library-service.js";
import { MemoryStore } from "../src/infrastructure/storage/memory-store.js";

function audioFile(name, content = name) {
  const blob = new Blob([content], { type: "audio/mpeg" });
  Object.defineProperty(blob, "name", { value: name });
  return blob;
}

class FakeAudio {
  listeners = new Map();
  currentTime = 0;
  duration = 10;
  src = "";
  paused = true;
  addEventListener(name, listener) { this.listeners.set(name, listener); }
  removeEventListener(name) { this.listeners.delete(name); }
  async play() { this.paused = false; }
  pause() { this.paused = true; }
  load() {}
  removeAttribute(name) { if (name === "src") this.src = ""; }
  emit(name) { this.listeners.get(name)?.(); }
}

test("music library deduplicates tracks and resolves playlists", async () => {
  const store = new MemoryStore();
  const service = new MusicLibraryService(store, {
    hash: async (file) => (await file.text()).padEnd(64, "0").slice(0, 64),
    duration: async () => 90_000,
    now: () => "2026-11-10T00:00:00.000Z",
  });
  const first = audioFile("Warmup.mp3", "a");
  const duplicate = audioFile("Copy.mp3", "a");
  const second = audioFile("Footwork.mp3", "b");
  const imported = await service.importFiles([first, duplicate, second]);
  assert.equal(imported.imported.length, 2);
  assert.equal(imported.duplicates.length, 1);

  const ids = imported.imported.map((track) => track.id);
  const playlist = await service.createPlaylist("Training mix", ids);
  const resolved = await service.resolve({ playlistId: playlist.id });
  assert.equal(resolved.label, "Training mix");
  assert.deepEqual(resolved.tracks.map((track) => track.id), ids);
  await assert.rejects(() => service.deleteTrack(ids[0]), /Remove this track from playlists/);
});

test("audio player pauses, resumes, advances, and completes", async () => {
  const audio = new FakeAudio();
  const revoked = [];
  let sequence = 0;
  const player = new AudioPlayer({
    audio,
    urlObject: { createObjectURL: () => `blob:${++sequence}`, revokeObjectURL: (url) => revoked.push(url) },
  });
  const tracks = [
    { id: "one", displayName: "One", durationMs: 10_000, audioBlob: new Blob(["1"]) },
    { id: "two", displayName: "Two", durationMs: 10_000, audioBlob: new Blob(["2"]) },
  ];
  await player.start(tracks);
  assert.equal(player.snapshot().state, "playing");
  assert.equal(player.pause(), true);
  assert.equal(player.snapshot().state, "paused");
  assert.equal(await player.resume(), true);
  audio.emit("ended");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(player.snapshot().trackIndex, 1);
  audio.emit("ended");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(player.snapshot().state, "completed");
  assert.equal(player.snapshot().completedTracks, 2);
  assert.ok(revoked.length >= 2);
});

test("audio player reports unsupported codecs and releases the object URL", async () => {
  const audio = new FakeAudio();
  audio.play = async () => { throw new DOMException("unsupported", "NotSupportedError"); };
  const revoked = [];
  const player = new AudioPlayer({
    audio,
    urlObject: { createObjectURL: () => "blob:unsupported", revokeObjectURL: (url) => revoked.push(url) },
  });
  await assert.rejects(() => player.start([{ id: "bad", audioBlob: new Blob(["bad"]) }]));
  assert.equal(player.snapshot().state, "error");
  assert.match(player.snapshot().error, /not supported by this browser or device/i);
  assert.deepEqual(revoked, ["blob:unsupported"]);
});

test("audio player converts object URL failure into a recoverable error state", async () => {
  const audio = new FakeAudio();
  const player = new AudioPlayer({
    audio,
    urlObject: { createObjectURL: () => { throw new Error("URL allocation failed"); }, revokeObjectURL() {} },
  });
  await assert.rejects(() => player.start([{ id: "broken", audioBlob: new Blob(["broken"]) }]));
  assert.equal(player.snapshot().state, "error");
  assert.equal(player.snapshot().error, "URL allocation failed");
  assert.equal(audio.paused, true);
});

test('audio watchdog invokes browser-style timer callbacks with the global receiver',async()=>{
  const audio=new FakeAudio();let now=0,next=0;const timers=new Map();
  const player=new AudioPlayer({audio,now:()=>now,
    setTimer:function(fn){assert.equal(this,globalThis);const id=++next;timers.set(id,fn);return id;},
    clearTimer:function(id){assert.equal(this,globalThis);timers.delete(id);},
    urlObject:{createObjectURL:()=> 'blob:timer-test',revokeObjectURL(){}}});
  await player.start([{audioBlob:new Blob(['audio'])}]);assert.equal(player.snapshot().state,'playing');
  assert.equal(player.pause(),true);assert.equal(timers.size,0);assert.equal(await player.resume(),true);
  now=5000;const callback=[...timers.values()][0];callback();
  assert.equal(player.snapshot().state,'error');assert.match(player.snapshot().error,/stopped progressing/);
  player.stop();assert.equal(player.snapshot().state,'idle');assert.equal(timers.size,0);
});

test("metadata timeout releases the audio element and its object URL", async () => {
  const audio = new FakeAudio();
  let resets = 0;
  audio.load = () => { resets += 1; };
  const revoked = [];
  const pending = readAudioDuration(audioFile("stalled.mp3"), {
    AudioCtor: class { constructor() { return audio; } },
    urlObject: { createObjectURL: () => "blob:stalled", revokeObjectURL: url => revoked.push(url) },
    timeoutMs: 5,
  });
  await assert.rejects(pending, /Audio metadata took too long/);
  audio.emit("loadedmetadata");
  assert.equal(audio.src, "");
  assert.equal(audio.listeners.size, 0);
  assert.equal(resets, 1);
  assert.deepEqual(revoked, ["blob:stalled"]);
});

test("metadata success and media errors release their resources", async () => {
  for (const event of ["loadedmetadata", "error"]) {
    const audio = new FakeAudio();
    const revoked = [];
    const pending = readAudioDuration(audioFile("test.mp3"), {
      AudioCtor: class { constructor() { return audio; } },
      urlObject: { createObjectURL: () => "blob:metadata", revokeObjectURL: url => revoked.push(url) },
    });
    audio.emit(event);
    if (event === "loadedmetadata") assert.equal(await pending, 10_000);
    else await assert.rejects(pending, /Audio metadata could not be read/);
    assert.equal(audio.src, "");
    assert.equal(audio.listeners.size, 0);
    assert.deepEqual(revoked, ["blob:metadata"]);
  }
});

test("deleting audio removes only its own MSYNC attachments and honors playlist references", async () => {
  const store = new MemoryStore({
    tracks: [{ id: "first", msyncAttachmentId: "attached" }, { id: "other", msyncAttachmentId: "keep" }],
    msyncAttachments: [{ id: "attached", trackId: "first" }, { id: "keep", trackId: "other" }],
    playlists: [{ id: "playlist", items: [{ trackId: "first", order: 0 }] }],
  });
  const service = new MusicLibraryService(store);
  await assert.rejects(() => service.deleteTrack("first"), /Remove this track from playlists/);
  assert.ok(await store.get("msyncAttachments", "attached"));
  await service.deletePlaylist("playlist");
  await service.deleteTrack("first");
  assert.equal(await store.get("tracks", "first"), undefined);
  assert.equal(await store.get("msyncAttachments", "attached"), undefined);
  assert.ok(await store.get("tracks", "other"));
  assert.ok(await store.get("msyncAttachments", "keep"));
});
