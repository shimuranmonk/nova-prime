import { createPlaylist, createTrack, validatePlaylist, validateTrack } from "../../domain/music/schema.js";

const AUDIO_EXTENSION = /\.(aac|flac|m4a|mp3|oga|ogg|opus|wav|webm)$/i;

function cleanName(value, fallback = "Untitled") {
  const normalized = String(value ?? "").replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim();
  return (normalized || fallback).slice(0, 80);
}

function trackName(file) {
  return cleanName(String(file?.name ?? "").replace(/\.[^.]+$/, ""), "Untitled track");
}

function assertValid(validation, label) {
  if (!validation.valid) throw new Error(`${label}: ${validation.issues[0]?.message ?? "validation failed"}`);
}

function isAudioFile(file) {
  return Boolean(file?.size > 0 && (String(file.type).startsWith("audio/") || AUDIO_EXTENSION.test(String(file.name))));
}

export async function sha256Hex(blob, cryptoObject = globalThis.crypto) {
  if (!cryptoObject?.subtle?.digest) throw new Error("This browser cannot calculate audio identities");
  const digest = await cryptoObject.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function readAudioDuration(blob, {
  AudioCtor = globalThis.Audio, urlObject = globalThis.URL, timeoutMs = 15_000,
} = {}) {
  if (!AudioCtor || !urlObject?.createObjectURL) return Promise.reject(new Error("Audio metadata is unavailable in this browser"));
  return new Promise((resolve, reject) => {
    const audio = new AudioCtor();
    const url = urlObject.createObjectURL(blob);
    let settled = false;
    const finish = (error, durationMs) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      audio.removeEventListener("loadedmetadata", loaded);
      audio.removeEventListener("error", failed);
      try {
        audio.removeAttribute("src");
        audio.load();
      } catch {
        // The URL still needs to be released if the media element cannot reset.
      }
      urlObject.revokeObjectURL(url);
      if (error) reject(error);
      else resolve(durationMs);
    };
    const loaded = () => {
      const durationMs = Math.round(Number(audio.duration) * 1000);
      if (Number.isFinite(durationMs) && durationMs > 0) finish(null, durationMs);
      else finish(new Error("Audio duration could not be read"));
    };
    const failed = () => finish(new Error("Audio metadata could not be read"));
    const timer = setTimeout(() => finish(new Error("Audio metadata took too long to load. Try importing the file again.")), timeoutMs);
    try {
      audio.addEventListener("loadedmetadata", loaded, { once: true });
      audio.addEventListener("error", failed, { once: true });
      audio.preload = "metadata";
      audio.src = url;
    } catch (error) {
      finish(error);
    }
  });
}

export class MusicLibraryService {
  constructor(store, { hash = sha256Hex, duration = readAudioDuration, now = () => new Date().toISOString() } = {}) {
    this.store = store;
    this.hash = hash;
    this.duration = duration;
    this.now = now;
  }

  async tracks() {
    return (await this.store.getAll("tracks")).sort((a, b) => String(a.displayName).localeCompare(String(b.displayName)));
  }

  async playlists() {
    return (await this.store.getAll("playlists")).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }

  async importFiles(files) {
    const input = [...(files ?? [])];
    if (input.length === 0) throw new Error("Choose at least one audio file");
    if (input.some((file) => !isAudioFile(file))) throw new Error("Only non-empty audio files can be imported");

    const existing = await this.tracks();
    const knownHashes = new Map(existing.filter((track) => track.sha256).map((track) => [track.sha256, track]));
    const prepared = [];
    const duplicates = [];

    for (const file of input) {
      const sha256 = await this.hash(file);
      const duplicate = knownHashes.get(sha256) ?? prepared.find((track) => track.sha256 === sha256);
      if (duplicate) {
        duplicates.push(Object.freeze({ fileName: file.name, trackId: duplicate.id }));
        continue;
      }
      const durationMs = await this.duration(file);
      const now = this.now();
      const track = createTrack({
        displayName: trackName(file),
        mimeType: String(file.type || "audio/mpeg"),
        byteSize: Number(file.size),
        durationMs,
        sha256,
        audioBlob: file,
        createdAt: now,
        updatedAt: now,
      });
      assertValid(validateTrack(track, { requireBlob: true, requireHash: true }), "Invalid audio track");
      prepared.push(track);
    }

    for (const track of prepared) await this.store.put("tracks", track);
    return Object.freeze({ imported: prepared, duplicates });
  }

  async renameTrack(id, displayName) {
    return this.store.mutateCollections(["tracks"], ({ tracks }) => {
      const index = tracks.findIndex(item => item.id === id);
      const track = tracks[index];
      if (!track) throw new Error("Track was not found");
      const updated = Object.freeze({ ...track, displayName: cleanName(displayName, track.displayName), updatedAt: this.now() });
      assertValid(validateTrack(updated, { requireBlob: true, requireHash: true }), "Invalid audio track");
      tracks[index] = updated;
      return updated;
    });
  }

  async deleteTrack(id) {
    await this.store.mutateCollections(["tracks", "playlists", "msyncAttachments"], collections => {
      if (collections.playlists.some(playlist => playlist.items.some(item => item.trackId === id))) {
        throw new Error("Remove this track from playlists before deleting it");
      }
      collections.tracks = collections.tracks.filter(item => item.id !== id);
      collections.msyncAttachments = collections.msyncAttachments.filter(item => item.trackId !== id);
    });
  }

  async createPlaylist(name, trackIds = []) {
    return this.#savePlaylist(createPlaylist({ name: cleanName(name, "New playlist") }), trackIds);
  }

  async updatePlaylist(id, { name, trackIds }, { allowEmpty = false } = {}) {
    return this.#savePlaylist({ id, name }, trackIds, allowEmpty, true);
  }

  async deletePlaylist(id) {
    await this.store.delete("playlists", id);
  }

  async #savePlaylist(base, trackIds, allowEmpty = false, update = false) {
    const ids = [...(trackIds ?? [])].map(String);
    if (!allowEmpty && ids.length === 0) throw new Error("A playlist needs at least one track");
    return this.store.mutateCollections(["tracks", "playlists"], ({ tracks, playlists }) => {
      const index = playlists.findIndex(item => item.id === base.id);
      const current = playlists[index];
      if (update && !current) throw new Error("Playlist was not found");
      const trackSet = new Set(tracks.map(track => track.id));
      const missing = ids.filter(id => !trackSet.has(id));
      if (missing.length) throw new Error(`Playlist contains ${missing.length} missing track${missing.length === 1 ? "" : "s"}`);
      const playlist = Object.freeze({
        ...(current ?? base),
        name: cleanName(base.name, current?.name ?? "New playlist"),
        items: Object.freeze(ids.map((trackId, order) => Object.freeze({ trackId, order }))),
        updatedAt: this.now(),
      });
      assertValid(validatePlaylist(playlist), "Invalid playlist");
      if (update) playlists[index] = playlist;
      else playlists.push(playlist);
      return playlist;
    });
  }

  async resolve({ playlistId = null, quickTrackIds = [] } = {}) {
    let ids = [...quickTrackIds];
    let label = "Quick Music";
    if (playlistId) {
      const playlist = await this.store.get("playlists", playlistId);
      if (!playlist) throw new Error("The selected playlist is unavailable");
      ids = [...playlist.items].sort((a, b) => a.order - b.order).map((item) => item.trackId);
      label = playlist.name;
    }
    if (ids.length === 0) throw new Error("Choose a playlist or Quick Music tracks");
    const tracks = new Map((await this.tracks()).map((track) => [track.id, track]));
    const missing = ids.filter((id) => !tracks.get(id)?.audioBlob);
    if (missing.length) throw new Error(`${missing.length} selected audio file${missing.length === 1 ? " is" : "s are"} missing; reopen Music and replace them`);
    return Object.freeze({ label, tracks: Object.freeze(ids.map((id) => tracks.get(id))) });
  }
}
