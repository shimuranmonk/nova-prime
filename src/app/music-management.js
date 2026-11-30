import { confirmAction, showCopyValue } from "./themed-dialog.js";

function orderedTrackIds(playlist) {
  return [...playlist.items].sort((a, b) => a.order - b.order).map(item => item.trackId);
}

function playlistCard(playlist, trackCache, formatDuration, escapeHtml) {
  const ordered = [...playlist.items].sort((a, b) => a.order - b.order);
  const durationMs = ordered.reduce((total, item) => total + (trackCache.find((track) => track.id === item.trackId)?.durationMs ?? 0), 0);
  const items = ordered.map((item, index) => {
    const track = trackCache.find((entry) => entry.id === item.trackId);
    return `<li><div><strong>${escapeHtml(track?.displayName ?? "Missing track")}</strong><span>${track ? formatDuration(track.durationMs) : "Unavailable"}</span></div><div class="music-row-actions"><button type="button" data-playlist-move="${escapeHtml(playlist.id)}" data-index="${index}" data-direction="-1" ${index === 0 ? "disabled" : ""} aria-label="Move track up">↑</button><button type="button" data-playlist-move="${escapeHtml(playlist.id)}" data-index="${index}" data-direction="1" ${index === ordered.length - 1 ? "disabled" : ""} aria-label="Move track down">↓</button><button type="button" data-playlist-remove="${escapeHtml(playlist.id)}" data-index="${index}" aria-label="Remove track">×</button></div></li>`;
  }).join("");
  return `<article class="app-card playlist-card">
    <form data-playlist-rename="${escapeHtml(playlist.id)}" class="playlist-heading"><label><span>Playlist name</span><input name="name" maxlength="80" value="${escapeHtml(playlist.name)}" required></label><button type="submit">Save name</button></form>
    <p>${ordered.length} track${ordered.length === 1 ? "" : "s"} · ${formatDuration(durationMs)}</p>
    <ol class="playlist-items">${items}</ol>
    <div class="playlist-add"><select data-playlist-add-select="${escapeHtml(playlist.id)}" aria-label="Track to add">${trackCache.map((track) => `<option value="${escapeHtml(track.id)}">${escapeHtml(track.displayName)}</option>`).join("")}</select><button type="button" data-playlist-add="${escapeHtml(playlist.id)}" ${trackCache.length ? "" : "disabled"}>Add track</button></div>
    <div class="playlist-actions"><button class="primary-button" type="button" data-playlist-use="${escapeHtml(playlist.id)}">Use in training</button><button class="danger-button" type="button" data-playlist-delete="${escapeHtml(playlist.id)}">Delete playlist</button></div>
  </article>`;
}

export function renderMusicLibrary({ trackCache, playlistCache, uiState, musicMessage, storageNotice, formatDuration, formatBytes, escapeHtml }) {
  const trackRows = trackCache.map((track) => `<article class="track-row">
    <input type="checkbox" data-quick-track="${escapeHtml(track.id)}" aria-label="Select ${escapeHtml(track.displayName)} for Quick Music" ${uiState.quickTrackIds.includes(track.id) ? "checked" : ""}>
    <div class="track-copy"><strong>${escapeHtml(track.displayName)}</strong><span>${formatDuration(track.durationMs)} · ${formatBytes(track.byteSize)} · stored locally</span></div>
    <form data-track-rename="${escapeHtml(track.id)}" class="track-rename"><input name="name" value="${escapeHtml(track.displayName)}" maxlength="80" aria-label="Rename ${escapeHtml(track.displayName)}"><button type="submit">Rename</button></form>
    <button class="icon-button track-hash-button" type="button" data-track-hash="${escapeHtml(track.id)}" title="Copy audio SHA-256" aria-label="Copy audio hash for ${escapeHtml(track.displayName)}"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg></button>
    <button class="danger-button" type="button" data-track-delete="${escapeHtml(track.id)}">Delete</button>
  </article>`).join("");
  return `<div class="page-heading"><a href="#train" class="back-link">← Training</a><span class="eyebrow">LOCAL MUSIC</span><h1>Music library</h1><p>Import audio once, build playlists, or select a few tracks for Quick Music. Audio remains in this browser and can play without internet or Wi-Fi.</p></div>
    ${storageNotice ? `<div class="notice" role="alert">${escapeHtml(storageNotice)}</div>` : ""}
    <section class="app-card music-import-card"><div><h2>Tracks</h2><p>${trackCache.length} stored · duplicate files are skipped by content identity</p></div><label class="primary-button music-import">Import audio<input id="music-import" type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.opus,.flac,.aac" multiple></label></section>
    ${musicMessage ? `<p class="notice music-notice" role="status">${escapeHtml(musicMessage)}</p>` : ""}
    <section class="music-track-list" aria-label="Stored tracks">${trackRows || '<div class="app-card empty-library"><strong>No music stored yet</strong><span>Import audio files from this device. Nova Prime stores them locally and does not upload them.</span></div>'}</section>
    <section class="app-card quick-music-card"><div><h2>Quick Music</h2><p>Select tracks above for a one-off training queue.</p></div><div><button id="quick-music-use" class="primary-button" type="button" ${uiState.quickTrackIds.length ? "" : "disabled"}>Use ${uiState.quickTrackIds.length} selected</button></div></section>
    <section class="app-card playlist-create"><div><h2>New playlist</h2><p>Create a reusable playlist from the tracks currently selected for Quick Music.</p></div><form id="playlist-create"><input name="name" maxlength="80" placeholder="Playlist name" required><button class="primary-button" type="submit" ${uiState.quickTrackIds.length ? "" : "disabled"}>Create from selected</button></form></section>
    <div class="playlist-grid">${playlistCache.map(playlist => playlistCard(playlist, trackCache, formatDuration, escapeHtml)).join("")}</div>`;
}

export function tabletMusicActions({ trackCache, playlistCache, uiState, musicLibrary, select, audio, formatDuration, escapeHtml }) {
  const playlistTracks = (ids) => `<fieldset class="tablet-playlist-tracks"><legend>Available tracks</legend>
    <div class="tablet-playlist-track-list">${trackCache.map(track => `<label>
      <input type="checkbox" name="tracks" value="${escapeHtml(track.id)}" ${ids.includes(track.id) ? "checked" : ""}>
      <span>${escapeHtml(track.displayName)}</span>
      <small>${formatDuration(track.durationMs)}</small>
    </label>`).join("")}</div>
  </fieldset>`;
  const currentPlaylist = playlistCache.find(playlist => playlist.id === uiState.playlistId) ?? playlistCache[0];
  return {
    "import-audio": {
      title: "Import audio", submit: "Import", fields: () => '<label>Audio files<input name="files" type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac" multiple required></label>',
      run: form => musicLibrary.importFiles(form.elements.files.files),
    },
    "delete-audio": {
      title: "Delete audio", submit: "Delete", fields: () => `${audio()}<p class="helper-text">Deleting audio also deletes its attached MSYNC timeline.</p>`,
      run: (_, data) => musicLibrary.deleteTrack(data.get("trackId")),
    },
    "create-playlist": {
      title: "Create playlist", submit: "Create",
      fields: () => `<label>Playlist name<input name="name" maxlength="80" required autofocus></label>
        ${playlistTracks(uiState.playlistId ? [] : uiState.quickTrackIds)}`,
      run: async (_, data) => {
        const playlist = await musicLibrary.createPlaylist(data.get("name"), data.getAll("tracks"));
        uiState.mode = "music";
        uiState.playlistId = playlist.id;
      },
    },
    "edit-playlist": {
      title: "Edit playlist", submit: "Save",
      fields: () => select("Playlist", "playlistId", playlistCache, currentPlaylist.id)
        + `<div data-edit-playlist-tracks>${playlistTracks(currentPlaylist.items.map(item => item.trackId))}</div>
          <button class="outline-button" type="button" data-clear-playlist>Remove all tracks</button>`,
      extra: '<button class="danger-button" name="operation" value="delete" type="submit">Delete playlist</button>',
      bind(form) {
        form.elements.playlistId.addEventListener("change", () => {
          const playlist = playlistCache.find(entry => entry.id === form.elements.playlistId.value);
          form.querySelector("[data-edit-playlist-tracks]").innerHTML = playlistTracks(playlist.items.map(item => item.trackId));
        });
        form.querySelector("[data-clear-playlist]").addEventListener("click", () => {
          form.querySelectorAll("[name=tracks]").forEach(input => { input.checked = false; });
        });
      },
      async run(_, data, operation) {
        const playlist = playlistCache.find(entry => entry.id === data.get("playlistId"));
        if (operation === "delete") {
          if (!await confirmAction(`Delete “${playlist.name}”? The audio tracks will remain stored.`, { title: "Delete playlist", confirmLabel: "Delete", danger: true })) return false;
          await musicLibrary.deletePlaylist(playlist.id);
          return;
        }
        const oldIds = orderedTrackIds(playlist);
        const chosen = data.getAll("tracks");
        const trackIds = [...oldIds.filter(id => chosen.includes(id)), ...chosen.filter(id => !oldIds.includes(id))];
        await musicLibrary.updatePlaylist(playlist.id, { name: playlist.name, trackIds }, { allowEmpty: true });
      },
    },
    "delete-playlist": {
      title: "Delete playlist", submit: "Delete", fields: () => select("Playlist", "playlistId", playlistCache, uiState.playlistId),
      run: (_, data) => musicLibrary.deletePlaylist(data.get("playlistId")),
    },
  };
}

export function bindMusicLibrary(root, { trackCache, playlistCache, uiState, musicLibrary, setMusicMessage, render }) {
  root.querySelector("#music-import")?.addEventListener("change", async (event) => {
    try {
      const result = await musicLibrary.importFiles(event.target.files);
      setMusicMessage(`Imported ${result.imported.length} track${result.imported.length === 1 ? "" : "s"}${result.duplicates.length ? `; skipped ${result.duplicates.length} duplicate${result.duplicates.length === 1 ? "" : "s"}` : ""}.`);
    } catch (error) { setMusicMessage(`Import blocked: ${error.message}`); }
    await render("music");
  });
  root.querySelectorAll("[data-track-hash]").forEach(button => button.addEventListener("click", async () => {
    const track = trackCache.find(track => track.id === button.dataset.trackHash);
    if (!track?.sha256) { setMusicMessage("Audio hash unavailable; reimport this track."); await render("music"); return; }
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(track.sha256); setMusicMessage("Audio SHA-256 copied.");
    } catch { await showCopyValue("Copy audio SHA-256", track.sha256); }
    await render("music");
  }));
  root.querySelectorAll("[data-quick-track]").forEach((input) => input.addEventListener("change", () => {
    const selected = new Set(uiState.quickTrackIds);
    input.checked ? selected.add(input.dataset.quickTrack) : selected.delete(input.dataset.quickTrack);
    uiState.quickTrackIds = trackCache.filter((track) => selected.has(track.id)).map((track) => track.id);
    void render("music");
  }));
  root.querySelector("#quick-music-use")?.addEventListener("click", () => {
    uiState.mode = "music";
    uiState.playlistId = null;
    location.hash = "#train";
  });
  root.querySelector("#playlist-create")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const playlist = await musicLibrary.createPlaylist(new FormData(event.currentTarget).get("name"), uiState.quickTrackIds);
      uiState.playlistId = playlist.id;
      setMusicMessage(`Created ${playlist.name}.`);
    } catch (error) { setMusicMessage(error.message); }
    await render("music");
  });
  root.querySelectorAll("[data-track-rename]").forEach((form) => form.addEventListener("submit", async (event) => {
    event.preventDefault();
    try { await musicLibrary.renameTrack(form.dataset.trackRename, new FormData(form).get("name")); setMusicMessage("Track renamed."); }
    catch (error) { setMusicMessage(error.message); }
    await render("music");
  }));
  root.querySelectorAll("[data-track-delete]").forEach((button) => button.addEventListener("click", async () => {
    const track = trackCache.find((item) => item.id === button.dataset.trackDelete);
    if (!track || !await confirmAction(`Delete “${track.displayName}” from this device? This also deletes its attached MSYNC timeline, if present.`, { title: "Delete audio", confirmLabel: "Delete", danger: true })) return;
    try { await musicLibrary.deleteTrack(track.id); uiState.quickTrackIds = uiState.quickTrackIds.filter((id) => id !== track.id); setMusicMessage("Track deleted."); }
    catch (error) { setMusicMessage(error.message); }
    await render("music");
  }));
  root.querySelectorAll("[data-playlist-rename]").forEach((form) => form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const playlist = playlistCache.find((item) => item.id === form.dataset.playlistRename);
    try { await musicLibrary.updatePlaylist(playlist.id, { name: new FormData(form).get("name"), trackIds: orderedTrackIds(playlist) }); setMusicMessage("Playlist renamed."); }
    catch (error) { setMusicMessage(error.message); }
    await render("music");
  }));
  root.querySelectorAll("[data-playlist-move]").forEach((button) => button.addEventListener("click", async () => {
    const playlist = playlistCache.find((item) => item.id === button.dataset.playlistMove);
    const ids = orderedTrackIds(playlist);
    const from = Number(button.dataset.index); const to = from + Number(button.dataset.direction);
    [ids[from], ids[to]] = [ids[to], ids[from]];
    await musicLibrary.updatePlaylist(playlist.id, { name: playlist.name, trackIds: ids });
    await render("music");
  }));
  root.querySelectorAll("[data-playlist-remove]").forEach((button) => button.addEventListener("click", async () => {
    const playlist = playlistCache.find((item) => item.id === button.dataset.playlistRemove);
    const ids = orderedTrackIds(playlist);
    ids.splice(Number(button.dataset.index), 1);
    if (ids.length === 0) { setMusicMessage("A playlist needs at least one track; delete the playlist instead."); await render("music"); return; }
    await musicLibrary.updatePlaylist(playlist.id, { name: playlist.name, trackIds: ids });
    await render("music");
  }));
  root.querySelectorAll("[data-playlist-add]").forEach((button) => button.addEventListener("click", async () => {
    const playlist = playlistCache.find((item) => item.id === button.dataset.playlistAdd);
    const select = root.querySelector(`[data-playlist-add-select="${CSS.escape(playlist.id)}"]`);
    const ids = orderedTrackIds(playlist);
    ids.push(select.value);
    await musicLibrary.updatePlaylist(playlist.id, { name: playlist.name, trackIds: ids });
    await render("music");
  }));
  root.querySelectorAll("[data-playlist-use]").forEach((button) => button.addEventListener("click", () => {
    uiState.mode = "music";
    uiState.playlistId = button.dataset.playlistUse;
    location.hash = "#train";
  }));
  root.querySelectorAll("[data-playlist-delete]").forEach((button) => button.addEventListener("click", async () => {
    const playlist = playlistCache.find((item) => item.id === button.dataset.playlistDelete);
    if (!playlist || !await confirmAction(`Delete playlist “${playlist.name}”? Audio tracks will remain stored.`, { title: "Delete playlist", confirmLabel: "Delete", danger: true })) return;
    await musicLibrary.deletePlaylist(playlist.id);
    if (uiState.playlistId === playlist.id) uiState.playlistId = null;
    setMusicMessage("Playlist deleted.");
    await render("music");
  }));
}
