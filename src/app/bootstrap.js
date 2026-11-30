import { LIVE_TRAINING_MAX_AMOUNT, usesTrainerSeries } from "../application/live-training-options.js";
import { confirmAction, showCopyValue } from "./themed-dialog.js";
import { createRemotePressHandler, learnRemoteKey, matchesRemoteKey, remoteStartMode, submitRemoteStart } from "./remote-button.js";
import { BallStatistics } from "../application/ball-statistics.js";
import { updateSessionScreen } from "./session-screen.js";
import { createBackup, exportRestoreRecovery, prepareBackupRestore } from "../application/backup/backup-service.js";
import { CalibrationService } from "../application/calibration/calibration-service.js";
import { CUSTOM_GROUPS, CustomDrillService } from "../application/drills/custom-drill-service.js";
import { applyBuiltinProgramEdits, BuiltinPreferencesService, builtinRandomOrder } from "../application/drills/builtin-preferences.js";
import { MsyncService } from "../application/msync/msync-service.js";
import { MsyncSimulator } from "../application/msync/msync-simulator.js";
import { AudioPlayer } from "../application/music/audio-player.js";
import { MusicLibraryService } from "../application/music/music-library-service.js";
import { NovaPlusCsvMigrationService } from "../application/migration/nova-plus-csv-migration.js";
import { LocalSessionController } from "../application/sessions/session-controller.js";
import { SharingService } from "../application/sharing/sharing-service.js";
import { VoiceController } from "../application/voice/voice-controller.js";
import { BUILTIN_DRILLS, BUILTIN_GROUPS, getBuiltinDrill, getBuiltinDrills } from "../domain/drills/builtin-catalog.js";
import { createSessionSpec } from "../domain/sessions/schema.js";
import { SESSION_STATES } from "../domain/sessions/state-machine.js";
import { buildStatistics } from "../domain/statistics/analytics.js";
import { MAX_SHARE_BYTES } from "../domain/sharing/package.js";
import { IndexedDbStore } from "../infrastructure/storage/indexed-db-store.js";
import { MemoryStore } from "../infrastructure/storage/memory-store.js";
import { detectCapabilities } from "./capabilities.js";
import { createCalibrationWizard } from "./calibration-wizard.js";
import { createDrillEditor, editorIcon } from "./drill-editor.js";
import { FEATURE_FLAGS } from "./feature-flags.js";
import { createRouter } from "./router.js";
import { ThemeController } from "./theme-controller.js";
import { observeSessionView } from "./session-view-observer.js";

const capabilities = detectCapabilities();
const themeController = new ThemeController();
themeController.load();
const view = document.querySelector("#route-view");
const menu = document.querySelector("#app-menu");
const menuScrim = document.querySelector("#menu-scrim");
const menuToggle = document.querySelector("#menu-toggle");
const drillDialog = document.querySelector("#drill-dialog");
const drillForm = document.querySelector("#drill-form");
const drillDialogResult = document.querySelector("#drill-dialog-result");
const editorDialog = document.querySelector("#editor-dialog");
const editorRoot = document.querySelector("#editor-root");
const calibrationDialog = document.querySelector("#calibration-dialog");
const calibrationRoot = document.querySelector("#calibration-root");
let activeRoute = "train";
let storageNotice = "";
let dataMessage = "";
let migrationMessage = "";
let migrationPreview = null;
let customMessage = "";
let builtinMessage = "";
let builtinPreferences = {};
let builtinProgramEdits = {};
let customCache = [];
let calibrationProfile = null;
let calibrationMessage = "";
let musicMessage = "";
let trackCache = [];
let playlistCache = [];
let musicSnapshot = null;
let msyncMessage = "";
let msyncCache = [];
let msyncIssues = [];
let msyncSnapshot = null;
let sharingMessage = "";
let sharingImportPreview = null;
let voiceStatus = "ready";
let voiceMessage = "Voice controls are off. Touch controls always remain available.";
let appReady = false;

const uiState = {
  mode: "reps",
  level: 1,
  amount: 10,
  pauseSeconds: 0,
  category: "basic",
  drillTab: "builtin",
  group: "A",
  customArrange: false,
  drillId: BUILTIN_DRILLS[0].id,
  playlistId: null,
  quickTrackIds: [],
  msyncTrackId: null,
  robotLeadSeconds: 1.3,
  statisticsPeriod: 30,
  sharingTitle: "My Nova Prime drills",
  sharingNote: "",
  sharingDrillIds: [],
  trainerRepetitionLogic: false,
  voiceEnabled: false,
  voicePendingStart: false,
};
const SESSION_START_COUNTDOWN_SECONDS = 3;

const store = await IndexedDbStore.open().catch((error) => {
  storageNotice = `${error?.message || "Persistent browser storage is unavailable."} This visit uses temporary memory only.`;
  return new MemoryStore();
});
const ballStatistics = new BallStatistics(store);
const customDrillService = new CustomDrillService(store);
const builtinPreferencesService = new BuiltinPreferencesService(store);
const novaPlusMigration = new NovaPlusCsvMigrationService(store);
const sharingService = new SharingService(customDrillService);
const calibrationService = new CalibrationService(store);
const musicLibrary = new MusicLibraryService(store);
const audioPlayer = new AudioPlayer();
const msyncService = new MsyncService(store);
const msyncSimulator = new MsyncSimulator();
const tabletModeSwitch = document.querySelector("#tablet-mode");
let tabletEditorTabOpen = false;
const tabletModeKey = "nova-prime-tablet-mode";
try { tabletModeSwitch.checked = localStorage.getItem(tabletModeKey) === "true"; }
catch { /* The default is off when storage is unavailable. */ }
tabletModeSwitch.addEventListener("change", () => {
  try { localStorage.setItem(tabletModeKey, String(tabletModeSwitch.checked)); }
  catch { /* The choice still applies for this visit. */ }
  if (appReady && activeRoute === "train") void render("train");
});

const drillEditor = createDrillEditor({
  isTabletMode: () => tabletModeSwitch.checked,
  dialog: editorDialog,
  root: editorRoot,
  service: customDrillService,
  getCalibration: () => calibrationService.active(),
  saveBuiltin: (drill, changes) => builtinPreferencesService.saveProgram(drill, changes),
  getCustomGroup: () => uiState.group,
  onExport: downloadCustomDrill,
  onDeleted: finishDrillDeletion,
  onSaved: async (saved) => {
    uiState.drillId = saved.id;
    if (saved.source === "builtin") {
      uiState.drillTab = "builtin";
      builtinMessage = "Built-in program saved.";
      await refreshBuiltinPreferences();
    } else {
      uiState.group = saved.group;
      uiState.drillTab = "custom";
      customMessage = "Ball program saved.";
      await refreshCustomCache();
    }
    if (["train", "calibration"].includes(activeRoute)) await render(activeRoute);
  },
});
const calibrationWizard = createCalibrationWizard({
  dialog: calibrationDialog,
  root: calibrationRoot,
  service: calibrationService,
  onFire: (ball) => {
    if (!globalThis.NOVA_PRIME_CALIBRATION_FIRE) throw new Error("Calibration firing is unavailable in this build.");
    return globalThis.NOVA_PRIME_CALIBRATION_FIRE(ball);
  },
  onStop: () => executeSessionCommand("stop"),
  onSaved: async (saved, quick) => {
    calibrationProfile = saved;
    calibrationMessage = quick ? "Quick Check saved." : "Calibration saved and visual previews updated.";
    if (["train", "calibration"].includes(activeRoute)) await render(activeRoute);
  },
});

async function refreshCustomCache() {
  customCache = await customDrillService.list();
}

async function refreshBuiltinPreferences() {
  [builtinPreferences, builtinProgramEdits] = await Promise.all([builtinPreferencesService.load(), builtinPreferencesService.loadPrograms()]);
}

async function refreshCalibrationProfile() {
  calibrationProfile = await calibrationService.active();
}

async function refreshMusicCache() {
  [trackCache, playlistCache] = await Promise.all([musicLibrary.tracks(), musicLibrary.playlists()]);
  if (uiState.playlistId && !playlistCache.some((playlist) => playlist.id === uiState.playlistId && playlist.items.length)) uiState.playlistId = null;
  uiState.quickTrackIds = uiState.quickTrackIds.filter((id) => trackCache.some((track) => track.id === id));
}

async function refreshMsyncCache() {
  msyncCache = await msyncService.list();
  const attachedTracks = trackCache.filter((track) => msyncCache.some((attachment) => attachment.id === track.msyncAttachmentId));
  if (!attachedTracks.some((track) => track.id === uiState.msyncTrackId)) uiState.msyncTrackId = attachedTracks[0]?.id ?? null;
}

function effectiveBuiltin(drill) {
  return applyBuiltinProgramEdits(drill, builtinProgramEdits);
}

function resolveDrill(id) {
  return effectiveBuiltin(getBuiltinDrill(id)) ?? customCache.find((drill) => drill.id === id) ?? null;
}

function programForDrill(drill) {
  return drill?.programs?.[uiState.level] ?? drill?.programs?.[1] ?? null;
}

function randomOrderFor(drill, level = uiState.level) {
  if (!drill) return false;
  const program = drill.programs?.[level] ?? drill.programs?.[1];
  if ((program?.steps ?? []).filter((step) => step.enabled).length < 2) return false;
  return drill.source === "builtin" ? builtinRandomOrder(drill, level, builtinPreferences) : Boolean(drill.random);
}

const controller = new LocalSessionController({
  onRecord: async (record) => {
    await store.put("sessionRecords", record);
    await refreshFooter();
    if (["data", "statistics"].includes(activeRoute)) await render(activeRoute);
  },
});

async function executeSessionCommand(command) {
  if (FEATURE_FLAGS.robot && typeof globalThis.NOVA_PRIME_LIVE_COMMAND === "function") {
    return globalThis.NOVA_PRIME_LIVE_COMMAND(command);
  }
  const snapshot = controller.snapshot();
  const musicSession = snapshot.spec?.mode === "music";
  const msyncSession = snapshot.spec?.mode === "msync";
  if (command === "pause") {
    if (musicSession || msyncSession) audioPlayer.pause();
    if (msyncSession) msyncSimulator.pause();
    return controller.pause();
  }
  if (command === "resume") {
    if (musicSession || msyncSession) await audioPlayer.resume();
    if (msyncSession) msyncSimulator.resume();
    return controller.resume();
  }
  if (command === "stop") {
    if (musicSession || msyncSession) audioPlayer.stop();
    if (msyncSession) msyncSimulator.stop();
    uiState.voicePendingStart = false;
    return controller.stop();
  }
  if (command === "reset") {
    if (musicSession || msyncSession) audioPlayer.stop();
    if (msyncSession) msyncSimulator.stop();
    uiState.voicePendingStart = false;
    return controller.reset();
  }
  return Object.freeze({ status: "REJECTED", reason: "UNKNOWN_COMMAND" });
}

const voiceController = new VoiceController({
  recognitionFactory: capabilities.speechRecognition
    ? () => {
      const Recognition = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;
      return new Recognition();
    }
    : null,
  onStatus: (status) => {
    voiceStatus = status.state;
    voiceMessage = status.message;
    if (appReady && activeRoute === "train") void render("train");
  },
  onCommand: async (command) => {
    const state = controller.snapshot().state;
    if (command === "start") {
      if (state !== SESSION_STATES.IDLE) {
        voiceStatus = "rejected";
        voiceMessage = "A session is already active. Nothing changed.";
      } else {
        uiState.voicePendingStart = true;
        voiceStatus = "confirm";
        voiceMessage = "Start recognized. Review the setup and tap Confirm start.";
      }
    } else {
      const result = await executeSessionCommand(command);
      voiceStatus = result?.status === "EXECUTED" ? "executed" : "rejected";
      voiceMessage = result?.status === "EXECUTED"
        ? `${command[0].toUpperCase()}${command.slice(1)} command executed.`
        : `${command[0].toUpperCase()}${command.slice(1)} is not available in the current session state.`;
    }
    if (activeRoute === "train") await render("train");
  },
});

audioPlayer.subscribe((snapshot) => {
  const previousState = musicSnapshot?.state;
  musicSnapshot = snapshot;
  const activeMode = controller.snapshot().spec?.mode;
  const activeMusic = activeMode === "music";
  const activeMsync = activeMode === "msync";
  if (snapshot.state === "completed" && previousState !== "completed" && activeMusic && !controller.snapshot().liveRun) {
    controller.complete({ completedCycles: snapshot.completedTracks });
  }
  if (snapshot.state === "error" && previousState !== "error" && activeMusic) {
    musicMessage = snapshot.error;
    controller.fail("AUDIO_PLAYBACK_FAILED");
  }
  if (activeMsync && snapshot.state === "playing") msyncSimulator.advance(snapshot.currentTime * 1000);
  if (activeMsync && snapshot.state === "completed" && previousState !== "completed") msyncSimulator.advance(msyncSnapshot?.durationMs ?? 0);
  if (snapshot.state === "error" && previousState !== "error" && activeMsync) {
    msyncMessage = snapshot.error;
    msyncSimulator.stop();
    controller.fail("MSYNC_AUDIO_PLAYBACK_FAILED");
  }
  if (appReady && ["train", "music"].includes(activeRoute)) void render(activeRoute);
});

msyncSimulator.subscribe((snapshot) => {
  const previousState = msyncSnapshot?.state;
  msyncSnapshot = snapshot;
  const activeMsync = controller.snapshot().spec?.mode === "msync";
  if (activeMsync && snapshot.state === "completed" && previousState !== "completed") {
    audioPlayer.stop();
    controller.complete({ completedCycles: snapshot.activations });
  }
  if (appReady && activeRoute === "train") void render("train");
});

const escapeHtml = (value) => String(value)
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#039;");

function formatDuration(milliseconds) {
  const seconds = Math.max(0, Math.round(Number(milliseconds) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function formatTrainingTime(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours) return `${hours}h ${minutes}m`;
  if (minutes) return `${minutes}m`;
  return `${total}s`;
}

function formatBytes(bytes) {
  const value = Math.max(0, Number(bytes) || 0);
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function selectedMusicSummary() {
  if (uiState.playlistId) {
    const playlist = playlistCache.find((item) => item.id === uiState.playlistId);
    if (playlist) {
      const durationMs = playlist.items.reduce((total, item) => total + (trackCache.find((track) => track.id === item.trackId)?.durationMs ?? 0), 0);
      return { label: playlist.name, count: playlist.items.length, durationMs };
    }
  }
  const tracks = uiState.quickTrackIds.map((id) => trackCache.find((track) => track.id === id)).filter(Boolean);
  return { label: "Quick Music", count: tracks.length, durationMs: tracks.reduce((total, track) => total + track.durationMs, 0) };
}

function selectedMsync() {
  const track = trackCache.find((item) => item.id === uiState.msyncTrackId) ?? null;
  const attachment = msyncCache.find((item) => item.id === track?.msyncAttachmentId) ?? null;
  return { track, attachment };
}

function connectionCard() {
  if (FEATURE_FLAGS.robot) return "";
  return `
    <section class="app-card status-card" aria-labelledby="connection-title">
      <div class="status-copy"><span class="connection-dot"></span><div><h2 id="connection-title">Robot control gated</h2><p>Transport and priority Stop pass simulated tests; physical Nova S Pro verification is still required.</p></div></div>
      <button class="outline-button" type="button" disabled title="Bluetooth remains disabled until physical safety verification passes">Verify first</button>
    </section>`;
}

function calibrationSettingsCard() {
  const profile = calibrationProfile;
  const quick = profile?.quickCheck;
  return `
    <section class="app-card calibration-settings-card" aria-labelledby="calibration-title">
      <div class="section-heading"><div><h2 id="calibration-title">Calibration profile</h2><p>${profile ? `${escapeHtml(profile.name)} · ${profile.physicsModel ? "fit error " : "accuracy ±"}${profile.accuracy} cm` : "Not calibrated · guided setup ready"}</p></div></div>
      ${profile ? `<dl class="calibration-parameters"><div><dt>Method</dt><dd>${escapeHtml(profile.mode)}</dd></div><div><dt>Observations</dt><dd>${profile.observations.length}</dd></div><div><dt>${profile.physicsModel ? "Fit error" : "Accuracy"}</dt><dd>${profile.physicsModel ? "" : "±"}${profile.accuracy} cm</dd></div>${profile.scatterEstimate == null ? "" : `<div><dt>Scatter estimate</dt><dd>${profile.scatterEstimate} cm</dd></div>`}${quick ? `<div><dt>Quick Check</dt><dd>${quick.landedCount ? `${quick.meanErrorCm} cm mean error` : "No comparable landings"}</dd></div>` : ""}</dl>` : `<p class="calibration-guidance">Record observed landings to create a local profile. Connect your Nova S Pro to fire calibration shots.</p>`}
      <div class="calibration-settings-actions">${profile ? `<button class="outline-button" type="button" data-calibration-quick>Quick Check</button><button class="outline-button" type="button" data-calibration-open>Recalibrate</button><button class="outline-button" type="button" data-calibration-export>Export profile</button>` : `<button class="outline-button" type="button" data-calibration-open>Calibrate</button>`}<label class="outline-button calibration-import">Import profile<input data-calibration-import type="file" accept="application/json,.json"></label></div>
      ${calibrationMessage ? `<p class="calibration-message" role="status">${escapeHtml(calibrationMessage)}</p>` : ""}
    </section>`;
}

function modeButton(mode, label, available = true, locked = false) {
  const selected = uiState.mode === mode;
  return `<button type="button" class="segment ${selected ? "selected" : ""}" data-ui-mode="${mode}" ${available && !locked ? "" : "disabled"} aria-pressed="${selected}">${label}${available ? "" : "<small>Soon</small>"}</button>`;
}

function sessionConsole(session) {
  if (session.state === SESSION_STATES.IDLE) return "";
  if (session.state === SESSION_STATES.COUNTDOWN) {
    const awaitingAudio = session.liveRun && session.spec?.mode === "msync" && session.countdownRemaining === 0;
    return `<section class="app-card countdown-screen" aria-label="Training starts soon"><span class="eyebrow">${awaitingAudio ? "STARTING AUDIO" : "GET READY · DRY RUN"}</span><strong class="countdown-number" role="timer" aria-live="assertive">${awaitingAudio ? "…" : Math.max(0, Math.ceil(session.countdownRemaining))}</strong><button type="button" class="stop-button" data-command="stop">Cancel start</button></section>`;
  }
  const target = session.spec?.mode === "time" ? session.spec.durationSeconds : session.spec?.repetitions;
  const isMsync = session.spec?.mode === "msync";
  let metric = session.spec?.mode === "music"
    ? `${musicSnapshot?.completedTracks ?? 0} / ${musicSnapshot?.trackCount ?? 0} tracks · ${formatDuration((musicSnapshot?.currentTime ?? 0) * 1000)} / ${formatDuration((musicSnapshot?.duration ?? 0) * 1000)}`
    : isMsync
      ? `${formatDuration(msyncSnapshot?.positionMs ?? 0)} / ${formatDuration(msyncSnapshot?.durationMs ?? 0)}${msyncSnapshot?.resting ? " · REST" : msyncSnapshot?.active ? ` · ${msyncSnapshot.active.type} ${escapeHtml(msyncSnapshot.active.name)}` : " · IDLE"}`
    : session.spec?.mode === "time" ? `${Math.round(session.elapsedSeconds)} / ${target} seconds` : `${session.completedCycles} / ${target} repetitions`;
  if (session.liveRun && session.spec?.mode === "reps" && [SESSION_STATES.RUNNING, SESSION_STATES.PAUSED].includes(session.state)) metric = `Estimated ${metric}`;
  if (session.state === SESSION_STATES.PAUSED) metric = `Paused · ${metric}`;
  if (session.state === SESSION_STATES.RUNNING && session.cyclePauseRemaining > 0) metric = `Resting ${Math.ceil(session.cyclePauseRemaining)}s · ${metric}`;
  const progress = Math.round((session.spec?.mode === "music" ? musicSnapshot?.progress ?? 0 : isMsync ? msyncSnapshot?.progress ?? 0 : session.progress) * 100);
  const drill = resolveDrill(session.spec?.drillId);
  const trackLabel = ["music", "msync"].includes(session.spec?.mode) && musicSnapshot?.currentTrack ? ` · ${escapeHtml(musicSnapshot.currentTrack.displayName)}` : "";
  const stoppable = [SESSION_STATES.PREPARING, SESSION_STATES.ARMED, SESSION_STATES.COUNTDOWN, SESSION_STATES.RUNNING, SESSION_STATES.PAUSED, SESSION_STATES.ERROR].includes(session.state);
  return `
    <section class="app-card session-console" aria-label="Active session">
      <div class="console-heading"><div><span class="eyebrow">SESSION</span><h2>${session.state}</h2><p>${isMsync ? "MSYNC timeline" : `${escapeHtml(drill?.name ?? "Local session")} · ${session.spec?.randomOrder ? "Random order" : "Sequential"}`}${trackLabel}</p></div><span class="simulation-pill">${isMsync ? "Timeline simulation" : session.spec?.mode === "music" ? "Local audio" : "Simulation"}</span></div>
      <strong class="session-metric">${metric}</strong>
      ${session.recordError ? `<p role="alert" class="connection-feedback">${escapeHtml(session.recordError)}</p>` : ""}
      ${isMsync ? msyncActivity() : ""}
      ${isMsync ? `<p class="helper-text">Robot Lead ${((msyncSnapshot?.robotLeadMs ?? 1300) / 1000).toFixed(3)}s · planned robot cues are displayed only and never transmitted.</p>` : ""}
      <div class="progress-track" role="progressbar" aria-label="Session progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}"><span style="width:${progress}%"></span></div>
      <div class="console-actions">
        <button type="button" data-command="pause" ${session.state === SESSION_STATES.RUNNING ? "" : "disabled"}>Pause</button>
        <button type="button" data-command="resume" ${session.state === SESSION_STATES.PAUSED ? "" : "disabled"}>Resume</button>
        <button type="button" class="stop-button" data-command="stop" ${stoppable ? "" : "disabled"}>Stop</button>
        <button type="button" data-command="reset" ${[SESSION_STATES.COMPLETED, SESSION_STATES.ERROR].includes(session.state) ? "" : "disabled"}>Done</button>
      </div>
    </section>`;
}

function voiceControlSlot() {
  const supported = voiceController.supported;
  const enabled = supported && uiState.voiceEnabled;
  return `
    <div class="voice-control-slot">
      <details class="voice-control-details">
        <summary class="voice-control-button" data-voice-enabled="${enabled}"
          aria-label="Voice commands (${enabled ? "on" : "off"})"
          title="Voice commands · ${supported ? (enabled ? escapeHtml(voiceStatus) : "Off") : "Not supported in this browser"}">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3m-3 0h6"/></svg>
        </summary>
        <div class="voice-control-popover">
          <strong>Voice commands</strong>
          <div class="voice-actions">
        ${enabled
          ? `<button type="button" data-voice-listen class="primary-button" ${voiceController.listening ? "disabled" : ""}>${voiceController.listening ? "Listening…" : "Listen"}</button><button type="button" data-voice-disable>Turn off</button>`
          : `<button type="button" data-voice-enable class="primary-button" ${supported ? "" : "disabled"}>Turn on voice</button>`}
          </div>
          <p class="voice-message" role="status" aria-live="polite">${escapeHtml(supported ? voiceMessage : "Speech recognition is not available in this browser.")}</p>
          <details><summary>Commands and privacy</summary><p><strong>Start:</strong> “Nova start” · <strong>Pause:</strong> “Nova pause” · <strong>Resume:</strong> “Nova resume” · <strong>Stop:</strong> “Stop” or “Nova emergency stop”.</p><p>Nova Prime stores no audio or transcript history. Your browser or speech provider may process speech online.</p></details>
        </div>
      </details>
    </div>`;
}

function repetitionLogicButton(locked) {
  return `<button type="button" class="repetition-logic-button" data-repetition-logic
    aria-label="Use Trainer repetition logic" aria-pressed="${uiState.trainerRepetitionLogic}"
    title="Switch between Plus batch logic and Trainer per-repetition logic" ${locked ? "disabled" : ""}>
    <span class="repetition-logic-plus" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="14" rx="2"/><path d="M6 3h12M3 12h18"/></svg>
    </span>
    <span class="repetition-logic-trainer" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3"/></svg>
    </span>
  </button>`;
}

function msyncActivity() {
  const selected = selectedMsync();
  const snapshot = controller.state === SESSION_STATES.IDLE ? null : msyncSnapshot;
  const events = snapshot?.events ?? [];
  const position = snapshot?.positionMs ?? 0;
  const next = selected.attachment?.parsed?.cues?.find(cue => snapshot ? cue.timeMs > position : cue.timeMs >= position);
  return `<section class="msync-activity" aria-label="MSYNC activity"><strong>${escapeHtml(snapshot?.state?.toUpperCase() || (selected.attachment ? "READY" : "NO TIMELINE SELECTED"))}</strong><p>${escapeHtml(selected.track?.displayName || "Attach an MSYNC file from the MSYNC menu.")}</p><p>${snapshot?.active ? `Current: ${escapeHtml(snapshot.active.type)} ${escapeHtml(snapshot.active.name)}` : "No active drill"}${snapshot?.flavor ? ` · ${escapeHtml(snapshot.flavor)}` : ""}${snapshot?.resting ? " · REST" : ""}</p>${next ? `<small>Next: ${formatDuration(next.timeMs)} · ${escapeHtml(next.type)} ${escapeHtml(next.name || "")}</small>` : ""}<ol role="log" aria-label="Recent MSYNC events">${events.slice(-8).map(event => `<li>${formatDuration(event.positionMs || 0)} · ${escapeHtml(event.type)} ${escapeHtml(event.message || event.code || event.active?.name || event.reason || "")}</li>`).join("")}</ol></section>`;
}

function setupCard(session) {
  const locked = session.state !== SESSION_STATES.IDLE;
  const amountLabel = uiState.mode === "time" ? "Duration (s)" : "Count";
  const selectedDrill = resolveDrill(uiState.drillId);
  const live = FEATURE_FLAGS.robot || globalThis.NOVA_PRIME_FULL_TEST_BUILD === true;
  const showPause = !live || usesTrainerSeries(programForDrill(selectedDrill), {
    trainer: uiState.trainerRepetitionLogic, randomOrder: randomOrderFor(selectedDrill),
  });
  const music = selectedMusicSummary();
  const msync = selectedMsync();
  const sourceOptions = [
    ...(uiState.quickTrackIds.length ? [`<option value="quick" ${uiState.playlistId ? "" : "selected"}>Quick Music · ${uiState.quickTrackIds.length} tracks</option>`] : []),
    ...playlistCache.filter((playlist) => playlist.items.length).map((playlist) => `<option value="${escapeHtml(playlist.id)}" ${uiState.playlistId === playlist.id ? "selected" : ""}>${escapeHtml(playlist.name)} · ${playlist.items.length} tracks</option>`),
  ].join("");
  const musicForm = `
      <form id="session-form" class="session-form music-session-form">
        <label><span>Music source</span><select name="musicSource" ${locked ? "disabled" : ""} required>${sourceOptions || '<option value="">No music saved</option>'}</select></label>
        <div class="training-start-row">        <button class="primary-button" type="submit" ${locked || music.count === 0 ? "disabled" : ""}>Start Music session</button>${voiceControlSlot()}</div>
      </form>`;
  const msyncOptions = trackCache.filter((track) => msyncCache.some((attachment) => attachment.id === track.msyncAttachmentId))
    .map((track) => `<option value="${escapeHtml(track.id)}" ${uiState.msyncTrackId === track.id ? "selected" : ""}>${escapeHtml(track.displayName)}</option>`).join("");
  const msyncForm = `
      <form id="session-form" class="session-form music-session-form">
        <label><span>Validated timeline</span><select name="msyncTrack" ${locked ? "disabled" : ""} required>${msyncOptions || '<option value="">No validated MSYNC timeline</option>'}</select></label>
        <label><span>Robot Lead (s)</span><input name="robotLead" type="number" min="0" max="5" step="0.001" value="${uiState.robotLeadSeconds}" ${locked ? "disabled" : ""} required></label>
        ${msyncActivity()}
        <div class="training-start-row">        <button class="primary-button" type="submit" ${locked || !msync.attachment ? "disabled" : ""}>Start MSYNC simulation</button>${voiceControlSlot()}</div>
      </form>`;
  const remoteArmControls = remoteBinding && !locked ? `
    <div class="training-start-row remote-arm-controls" role="group" aria-label="Arm remote start">
      <button type="button" data-remote-arm="countdown" aria-pressed="false" ${FEATURE_FLAGS.robot ? "disabled" : ""}>Arm remote</button>
      <button type="button" data-remote-arm="immediate" aria-pressed="false" ${FEATURE_FLAGS.robot ? "disabled" : ""}>Arm immediate start</button>
    </div>` : "";
  const standardForm = `
      <form id="session-form" class="session-form">
        <label><span>${amountLabel}</span><input name="amount" type="number" min="1" max="${live ? LIVE_TRAINING_MAX_AMOUNT : 3600}" value="${uiState.amount}" ${locked ? "disabled" : ""} required></label>
        ${showPause ? `<label><span>Pause (s)</span><input name="pause" type="number" min="0" max="30" step="1" value="${uiState.pauseSeconds}" ${locked ? "disabled" : ""} required></label>` : ""}
        <div class="training-start-row training-start-row-with-logic"><button class="primary-button" type="submit" ${locked ? "disabled" : ""}>Start dry run</button><div class="training-start-tools">${voiceControlSlot()}${repetitionLogicButton(locked)}</div></div>
        ${remoteArmControls}
      </form>`;
  return `
    <section class="app-card setup-card" aria-labelledby="setup-title">
      <div class="section-heading setup-heading"><h2 id="setup-title" class="eyebrow">Session Setup</h2><span class="simulation-pill">Dry run</span></div>

      <div class="control-group">
        <span class="control-label intensity-label" data-intensity="${uiState.level}">Intensity</span>
        <div class="level-selector" role="group" aria-label="Intensity">
          ${[1, 2, 3].map((level) => `<button type="button" data-level="${level}" class="level-button ${uiState.level === level ? "selected" : ""}" aria-pressed="${uiState.level === level}" ${locked ? "disabled" : ""}>${level}</button>`).join("")}
        </div>
      </div>

      <div class="mode-selector" role="group" aria-label="Training mode">
        ${modeButton("reps", "Reps", true, locked)}
        ${modeButton("time", "Time", true, locked)}
        ${modeButton("music", "Music", true, locked)}
        ${modeButton("msync", "MSYNC", true, locked)}
      </div>

      ${uiState.mode === "music" ? musicForm : uiState.mode === "msync" ? msyncForm : standardForm}
      ${uiState.voicePendingStart && session.state === SESSION_STATES.IDLE ? `<div class="voice-confirm voice-confirm-standalone" role="alert"><div><strong>Confirm session start</strong><span>Touch confirmation is required. Voice cannot start the robot directly.</span></div><button type="button" data-voice-confirm-start class="primary-button">Confirm start</button><button type="button" data-voice-cancel-start>Cancel</button></div>` : ""}
      ${(uiState.mode === "msync" ? msyncMessage : musicMessage) ? `<p class="custom-message" role="status">${escapeHtml(uiState.mode === "msync" ? msyncMessage : musicMessage)}</p>` : ""}
      <p id="robot-connection-message" class="connection-feedback" role="status"></p>
    </section>`;
}

function drillCard(drill, locked) {
  const selected = uiState.drillId === drill.id;
  return `<button class="drill-tile ${selected ? "selected" : ""}" type="button" data-drill-id="${escapeHtml(drill.id)}" aria-pressed="${selected}" ${locked ? "disabled" : ""}><span><strong>${escapeHtml(drill.name)}</strong>${randomOrderFor(drill) ? '<small class="random-tag">Random</small>' : ""}</span></button>`;
}

function drillLibrary(session) {
  const locked = session.state !== SESSION_STATES.IDLE;
  const drills = getBuiltinDrills(uiState.category).map(effectiveBuiltin);
  const selected = effectiveBuiltin(getBuiltinDrill(uiState.drillId));
  const activeSteps = selected?.programs?.[uiState.level]?.steps?.filter((step) => step.enabled).length ?? 0;
  const random = randomOrderFor(selected);
  return `
    <section id="drill-panel-builtin" class="app-card library-card" role="tabpanel" tabindex="0" aria-labelledby="drill-tab-builtin" aria-hidden="${uiState.drillTab !== "builtin"}" ${uiState.drillTab !== "builtin" ? "hidden" : ""}>
      <div class="library-controls">
        <div class="pill-row" role="group" aria-label="Drill category">${BUILTIN_GROUPS.map(({ id, label, count }) => `<button type="button" data-category="${id}" class="pill ${uiState.category === id ? "selected" : ""}" aria-pressed="${uiState.category === id}" ${locked ? "disabled" : ""}>${id === "combined" ? "Mixed" : id === "complex" ? "Multi" : label} <small>${count}</small></button>`).join("")}</div>
        <div class="library-heading-actions"><button class="small-button order-toggle ${random ? "active" : ""}" type="button" data-builtin-order aria-pressed="${random}" aria-label="Random order" title="${random ? "Random order · switch to sequential" : "Sequential order · switch to random"}" ${locked || !selected || activeSteps < 2 ? "disabled" : ""}>${editorIcon(random ? "random" : "sequential")}</button><button class="small-button library-icon-button" type="button" data-builtin-reset aria-label="Reset settings" title="Reset settings" ${locked || !(Object.keys(builtinPreferences).length || Object.keys(builtinProgramEdits).length) ? "disabled" : ""}>${editorIcon("reset")}</button></div>
      </div>
      ${builtinMessage ? `<p class="helper-text" role="status">${escapeHtml(builtinMessage)}</p>` : ""}
      <div class="drill-grid ${uiState.category === "complex" ? "" : "drill-grid-paired"}"${tabletModeSwitch.checked ? ` data-tablet-list="builtin-${uiState.category}" tabindex="0" role="group" aria-label="Built-in drills"` : ""}>${drills.map((drill) => drillCard(drill, locked)).join("")}</div>
    </section>`;
}

function customDrillCard(drill, locked, index, groupLength) {
  const program = programForDrill(drill);
  const steps = program?.steps?.filter((step) => step.enabled) ?? [];
  const hasServe = steps.some((step) => step.variants.some((ball) => ball.height < 0));
  const ballSummary = `${steps.length} ball${steps.length === 1 ? "" : "s"}${hasServe ? ", includes a serve" : ""}`;
  const selected = uiState.drillId === drill.id;
  return `
    <article class="custom-drill-card ${selected ? "selected" : ""}">
      <button class="custom-drill-select" type="button" data-custom-select="${escapeHtml(drill.id)}" aria-pressed="${selected}" ${locked ? "disabled" : ""}>
        <strong>${escapeHtml(drill.name)}</strong>
        <span class="custom-ball-count" aria-label="${ballSummary}" title="${ballSummary}">
          <i class="custom-ball-dot" aria-hidden="true"></i><span aria-hidden="true">${steps.length}</span>${hasServe ? '<i class="custom-ball-dot serve" aria-hidden="true"></i>' : ""}
        </span>
      </button>
      <div class="custom-drill-actions">
        ${uiState.customArrange ? `<button type="button" data-custom-move="${escapeHtml(drill.id)}" data-direction="-1" aria-label="Move ${escapeHtml(drill.name)} up" ${locked || index === 0 ? "disabled" : ""}>↑</button><button type="button" data-custom-move="${escapeHtml(drill.id)}" data-direction="1" aria-label="Move ${escapeHtml(drill.name)} down" ${locked || index === groupLength - 1 ? "disabled" : ""}>↓</button>` : ""}
        <button class="manage-button" type="button" data-custom-edit="${escapeHtml(drill.id)}" aria-label="Edit ${escapeHtml(drill.name)}" title="Edit drill" ${locked ? "disabled" : ""}>${editorIcon("edit")}</button>
        <button class="delete-drill-button" type="button" data-custom-delete="${escapeHtml(drill.id)}" aria-label="Delete ${escapeHtml(drill.name)}" title="Delete drill" ${locked ? "disabled" : ""}>${editorIcon("delete")}</button>
      </div>
    </article>`;
}

function customDrills(session) {
  const locked = session.state !== SESSION_STATES.IDLE;
  const groupDrills = customCache.filter((drill) => drill.group === uiState.group);
  const counts = Object.fromEntries(CUSTOM_GROUPS.map((group) => [group, customCache.filter((drill) => drill.group === group).length]));
  return `
    <section id="drill-panel-custom" class="app-card library-card" role="tabpanel" tabindex="0" aria-labelledby="drill-tab-custom" aria-hidden="${uiState.drillTab !== "custom"}" ${uiState.drillTab !== "custom" ? "hidden" : ""}>
      ${tabletModeSwitch.checked ? '<div class="tablet-custom-controls">' : ""}
      <div class="custom-toolbar">
        <button class="small-button" type="button" data-custom-new ${locked ? "disabled" : ""}>+ New Drill ${uiState.group}</button>
        <button type="button" data-custom-arrange class="small-button ${uiState.customArrange ? "active" : ""}" ${locked || groupDrills.length < 2 ? "disabled" : ""}>${uiState.customArrange ? "Done" : "Arrange"}</button>
        <button id="custom-export-all" type="button" class="small-button" ${locked || customCache.length === 0 ? "disabled" : ""}>Export all</button>
        <label class="small-button import-button ${locked ? "disabled" : ""}">Import<input id="custom-import" type="file" accept="application/json,.json" ${locked ? "disabled" : ""}></label>
      </div>
      <div class="pill-row" role="group" aria-label="Custom drill group">${CUSTOM_GROUPS.map((group) => `<button type="button" data-group="${group}" class="pill ${uiState.group === group ? "selected" : ""}" aria-pressed="${uiState.group === group}" ${locked ? "disabled" : ""}>Group ${group} <small>${counts[group]}</small></button>`).join("")}</div>
      ${tabletModeSwitch.checked ? "</div>" : ""}
      ${customMessage ? `<p class="custom-message" role="status">${escapeHtml(customMessage)}</p>` : ""}
      <div class="custom-drill-grid"${tabletModeSwitch.checked && groupDrills.length ? ` data-tablet-list="custom-${uiState.group}" tabindex="0" role="group" aria-label="My drills"` : ""}>${groupDrills.map((drill, index) => customDrillCard(drill, locked, index, groupDrills.length)).join("")}</div>
      ${groupDrills.length === 0 ? `<div class="empty-library"><strong>Group ${uiState.group} is empty</strong><span>Create a drill here or import a Nova Prime drill file.</span></div>` : ""}
    </section>`;
}

function drillLibraryTabs() {
  const selectedBuiltin = uiState.drillTab === "builtin";
  return `<div class="drill-library-tabs" role="tablist" aria-label="Drill library">
    <button id="drill-tab-builtin" type="button" role="tab" aria-controls="drill-panel-builtin" aria-selected="${selectedBuiltin}" tabindex="${selectedBuiltin ? "0" : "-1"}" data-drill-tab="builtin">Built-in drills <small>${BUILTIN_DRILLS.length} · L${uiState.level}</small></button>
    <button id="drill-tab-custom" type="button" role="tab" aria-controls="drill-panel-custom" aria-selected="${!selectedBuiltin}" tabindex="${selectedBuiltin ? "-1" : "0"}" data-drill-tab="custom">My drills <small>${customCache.length} · L${uiState.level}</small></button>
  </div>`;
}

function playlistCard(playlist) {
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

async function musicView() {
  await refreshMusicCache();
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
    <div class="playlist-grid">${playlistCache.map(playlistCard).join("")}</div>`;
}

function msyncIssueList() {
  if (!msyncIssues.length) return "";
  return `<section class="app-card msync-issues" aria-label="MSYNC validation results"><h2>Validation details</h2><ul>${msyncIssues.map((item) => `<li class="${item.severity === "ERROR" ? "msync-error" : "msync-warning"}"><strong>${escapeHtml(item.code)}</strong><span>${item.line ? `Line ${item.line} · ` : ""}${escapeHtml(item.section ?? "MSYNC")} · ${escapeHtml(item.message)}</span></li>`).join("")}</ul></section>`;
}

async function msyncView() {
  await refreshMusicCache();
  await refreshMsyncCache();
  const attachments = msyncCache.map((attachment) => {
    const track = trackCache.find((item) => item.id === attachment.trackId);
    const summary = attachment.validationReceipt.summary;
    return `<article class="app-card msync-attachment-card">
      <div><span class="eyebrow">VALIDATED V1</span><h2>${escapeHtml(track?.displayName ?? "Missing audio")}</h2><p>${escapeHtml(attachment.sourceFilename)} · ${summary.cues} cues · ${formatDuration(summary.durationMs)} · ${summary.warnings} warning${summary.warnings === 1 ? "" : "s"}</p></div>
      <div class="msync-card-actions"><button class="primary-button" type="button" data-msync-use="${escapeHtml(track?.id ?? "")}" ${track ? "" : "disabled"}>Use in training</button><button type="button" data-msync-export="${escapeHtml(attachment.id)}">Export source</button><button class="danger-button" type="button" data-msync-remove="${escapeHtml(attachment.trackId)}">Remove</button></div>
    </article>`;
  }).join("");
  const trackOptions = trackCache.map((track) => `<option value="${escapeHtml(track.id)}">${escapeHtml(track.displayName)} · ${formatDuration(track.durationMs)}</option>`).join("");
  return `<div class="page-heading"><a href="#train" class="back-link">← Training</a><span class="eyebrow">FROZEN FORMAT V1</span><h1>MSYNC timelines</h1><p>Validate a timeline against its exact local audio file, then ${FEATURE_FLAGS.robot ? "run synchronized cues on the connected robot" : "simulate synchronized cues"}. Nova Prime never repairs a file silently.${FEATURE_FLAGS.robot ? " Validated cues can command a connected Nova S Pro." : " No robot commands are sent."}</p></div>
    ${storageNotice ? `<div class="notice" role="alert">${escapeHtml(storageNotice)}</div>` : ""}
    <section class="app-card msync-import-card"><div><h2>Validate and attach</h2><p>The selected track’s SHA-256 identity and measured duration must match the MSYNC file.</p><p class="helper-text">Built-in drill references use the original catalog. Use an Inline block or a My Drills reference to run edited settings.</p></div><form id="msync-import-form"><label><span>Audio track</span><select name="trackId" required>${trackOptions || '<option value="">Import audio in Music first</option>'}</select></label><label><span>Choose MSYNC (.ini or .msync)</span><input name="msyncFile" type="file" required></label><button class="primary-button" type="submit" ${trackCache.length ? "" : "disabled"}>Validate and attach</button></form></section>
    ${msyncMessage ? `<p class="notice music-notice" role="status">${escapeHtml(msyncMessage)}</p>` : ""}
    ${msyncIssueList()}
    <section class="msync-list" aria-label="Validated MSYNC timelines">${attachments || '<div class="app-card empty-library"><strong>No validated timeline yet</strong><span>Import audio in Music, then attach its matching MSYNC v1 file here.</span></div>'}</section>`;
}

function tabletSourceAction(action, label, enabled = true) {
  const symbols = { "create-playlist": "playlist", "edit-playlist": "edit", "import-msync": "timeline" };
  const symbol = action.startsWith("delete") ? "delete" : symbols[action];
  const icon = symbol ? editorIcon(symbol)
    : '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  return `<button type="button" data-tablet-source-action="${action}" title="${label}" aria-label="${label}" ${enabled ? "" : "disabled"}>${icon}</button>`;
}

function tabletTrainingSources() {
  const item = (kind, id, name, detail, selected, disabled = false) => `<li>
    <button type="button" data-tablet-source="${kind}" data-source-id="${escapeHtml(id)}" aria-pressed="${selected}" ${disabled ? "disabled" : ""}>
      <strong>${escapeHtml(name)}</strong><small>${escapeHtml(detail)}</small>
    </button>
  </li>`;
  const section = (id, title, entries, empty, actions) => `<section class="app-card tablet-source-list" aria-labelledby="${id}">
    <h2 id="${id}">${title}</h2>
    ${entries.length ? `<ul data-tablet-list="${id}" tabindex="0" aria-labelledby="${id}">${entries.join("")}</ul>` : `<p>${empty}</p>`}
    <div class="tablet-source-actions" role="group" aria-label="${title} actions">${actions}</div>
  </section>`;
  const tracks = trackCache.map(track => item("track", track.id, track.displayName, formatDuration(track.durationMs),
    uiState.mode === "music" && !uiState.playlistId && uiState.quickTrackIds.length === 1 && uiState.quickTrackIds[0] === track.id));
  const playlists = playlistCache.map(playlist => item("playlist", playlist.id, playlist.name,
    `${playlist.items.length} track${playlist.items.length === 1 ? "" : "s"}`, uiState.mode === "music" && uiState.playlistId === playlist.id, !playlist.items.length));
  const timelines = msyncCache.flatMap(attachment => {
    const track = trackCache.find(entry => entry.id === attachment.trackId && entry.msyncAttachmentId === attachment.id);
    if (!track) return [];
    const { cues, durationMs } = attachment.validationReceipt.summary;
    return [item("msync", track.id, track.displayName, `${cues} cues · ${formatDuration(durationMs)}`,
      uiState.mode === "msync" && uiState.msyncTrackId === track.id)];
  });
  return `<aside class="tablet-session-sources" aria-label="Training sources">
    ${section("tablet-tracks-title", "Music tracks", tracks, "No tracks saved.",
      tabletSourceAction("import-audio", "Import audio") + tabletSourceAction("delete-audio", "Delete audio", tracks.length > 0))}
    ${section("tablet-playlists-title", "Playlists", playlists, "No playlists saved.",
      tabletSourceAction("create-playlist", "Create playlist", tracks.length > 0) + tabletSourceAction("edit-playlist", "Edit playlist", playlists.length > 0) + tabletSourceAction("delete-playlist", "Delete playlist", playlists.length > 0))}
    ${section("tablet-msync-title", "Validated MSYNC", timelines, "No validated timelines.",
      tabletSourceAction("import-msync", "Add MSYNC timeline", tracks.length > 0) + tabletSourceAction("delete-msync", "Remove MSYNC timeline", timelines.length > 0))}
  </aside>`;
}

function openTabletSourceAction(action) {
  if (controller.state !== SESSION_STATES.IDLE || document.querySelector("dialog[open]")) return;
  disarmRemote();
  const select = (label, name, entries, selected) => `<label>${label}<select name="${name}" required>
    ${entries.map(entry => `<option value="${escapeHtml(entry.id)}" ${entry.id === selected ? "selected" : ""}>${escapeHtml(entry.displayName ?? entry.name)}</option>`).join("")}
  </select></label>`;
  const audio = () => select("Audio track", "trackId", trackCache, uiState.quickTrackIds[0]);
  const playlistTracks = (ids) => `<fieldset class="tablet-playlist-tracks"><legend>Available tracks</legend>
    <div class="tablet-playlist-track-list">${trackCache.map(track => `<label>
      <input type="checkbox" name="tracks" value="${escapeHtml(track.id)}" ${ids.includes(track.id) ? "checked" : ""}>
      <span>${escapeHtml(track.displayName)}</span>
      <small>${formatDuration(track.durationMs)}</small>
    </label>`).join("")}</div>
  </fieldset>`;
  const currentPlaylist = playlistCache.find(playlist => playlist.id === uiState.playlistId) ?? playlistCache[0];
  const actions = {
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
        const oldIds = [...playlist.items].sort((a, b) => a.order - b.order).map(item => item.trackId);
        const chosen = data.getAll("tracks");
        const trackIds = [...oldIds.filter(id => chosen.includes(id)), ...chosen.filter(id => !oldIds.includes(id))];
        await musicLibrary.updatePlaylist(playlist.id, { name: playlist.name, trackIds }, { allowEmpty: true });
      },
    },
    "delete-playlist": {
      title: "Delete playlist", submit: "Delete", fields: () => select("Playlist", "playlistId", playlistCache, uiState.playlistId),
      run: (_, data) => musicLibrary.deletePlaylist(data.get("playlistId")),
    },
    "import-msync": {
      title: "Add MSYNC timeline", submit: "Validate",
      fields: () => audio() + '<label>MSYNC file<input name="file" type="file" accept=".ini,.msync" required></label><p class="helper-text">Built-in references use the original catalog. Use an Inline block or a My Drills reference to run edited settings.</p>',
      run: async (form, data) => {
        const file = form.elements.file.files[0];
        const trackId = data.get("trackId");
        let result = await msyncService.attach(file, trackId);
        if (result.requiresWarningAcceptance) {
          const warnings = result.validation.warnings.map(warning => warning.message).join("\n");
          if (!await confirmAction(`MSYNC warnings:\n${warnings}\nAttach anyway?`)) throw new Error("Warnings were not accepted.");
          result = await msyncService.attach(file, trackId, { acceptWarnings: true });
        }
        if (!result.attached) throw new Error(result.validation.errors.map(error => error.message).join(" "));
        uiState.mode = "msync";
        uiState.msyncTrackId = trackId;
        uiState.robotLeadSeconds = result.attachment.parsed.session.robotLead;
      },
    },
    "delete-msync": {
      title: "Remove MSYNC timeline", submit: "Remove",
      fields: () => select("Timeline", "trackId", trackCache.filter(track => msyncCache.some(attachment => attachment.id === track.msyncAttachmentId)), uiState.msyncTrackId),
      run: (_, data) => msyncService.remove(data.get("trackId")),
    },
  };
  const config = actions[action];
  if (!config) return;
  const dialog = document.createElement("dialog");
  dialog.className = "drill-dialog tablet-new-drill-dialog";
  dialog.setAttribute("aria-label", config.title);
  dialog.innerHTML = `<form>
    <h2>${config.title}</h2>
    ${config.fields()}
    <p class="dialog-result" role="alert"></p>
    <div class="dialog-actions">
      <button type="button" data-source-cancel>Cancel</button>
      <button type="submit" class="${action.startsWith("delete") ? "danger-button" : "primary-button"}">${config.submit}</button>
      ${config.extra ?? ""}
    </div>
  </form>`;
  const form = dialog.querySelector("form");
  config.bind?.(form);
  const buttons = form.querySelectorAll("button");
  let saving = false;
  dialog.querySelector("[data-source-cancel]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => { if (saving) event.preventDefault(); });
  dialog.addEventListener("close", () => dialog.remove());
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (saving || controller.state !== SESSION_STATES.IDLE) return;
    saving = true;
    buttons.forEach(button => { button.disabled = true; });
    try {
      const result = await config.run(form, new FormData(form), event.submitter?.value);
      if (result === false) {
        buttons.forEach(button => { button.disabled = false; });
        return;
      }
      dialog.close();
      await render("train");
    } catch (error) {
      dialog.querySelector("[role=alert]").textContent = error.message;
      buttons.forEach(button => { button.disabled = false; });
    } finally { saving = false; }
  });
  document.body.append(dialog);
  dialog.showModal();
}

function selectMsyncTrack(trackId) {
  uiState.mode = "msync";
  uiState.msyncTrackId = trackId;
  uiState.robotLeadSeconds = selectedMsync().attachment?.parsed?.session?.robotLead ?? 1.3;
}

async function trainView() {
  // Rendering an active/finished session must not wait for library or statistics I/O.
  const current = controller.snapshot();
  if (current.state !== SESSION_STATES.IDLE) return `<div class="training-focus" role="region" aria-label="Training session">${sessionConsole(current)}</div>`;
  await Promise.all([refreshCustomCache(), refreshBuiltinPreferences(), refreshCalibrationProfile(), refreshMusicCache()]);
  await refreshMsyncCache();
  const session = controller.snapshot();
  if (session.state !== SESSION_STATES.IDLE) return `<div class="training-focus" role="region" aria-label="Training session">${sessionConsole(session)}</div>`;
  const library = drillLibraryTabs() + drillLibrary(session) + customDrills(session);
  if (!tabletModeSwitch.checked) return `<div class="training-screen">${connectionCard()}${setupCard(session)}${library}</div>`;
  return `<div class="tablet-training">
    <div class="tablet-training-tabs" role="tablist" aria-label="Training workspace">
      <button type="button" role="tab" id="tablet-setup-tab" aria-controls="tablet-setup-panel" aria-selected="${!tabletEditorTabOpen}">Training Mode</button>
      <button type="button" role="tab" id="tablet-editor-tab" aria-controls="editor-dialog" aria-selected="${tabletEditorTabOpen}" aria-haspopup="dialog">Visual Ball Editor</button>
    </div>
    <div class="tablet-session-workspace" id="tablet-setup-panel" role="tabpanel" aria-labelledby="tablet-setup-tab">
      <div class="tablet-session-settings">
        <div class="tablet-session-configuration">${connectionCard()}${setupCard(session)}</div>
        <div class="tablet-session-library">${library}</div>
      </div>
      ${tabletTrainingSources()}
    </div>
  </div>`;
}

async function calibrationView() {
  await refreshCalibrationProfile();
  return `<div class="page-heading"><a href="#train" class="back-link">← Training</a><span class="eyebrow">SETTINGS</span><h1>Calibration</h1><p>Review calibration parameters, run a guided setup or Quick Check, and manage profiles. Connect your Nova S Pro and fire each calibration shot from the wizard.</p></div>${calibrationSettingsCard()}`;
}

async function dataView() {
  await refreshCustomCache();
  const records = (await store.getAll("sessionRecords")).sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
  const rows = records.length
    ? records.map((record) => `<li><div><strong>${escapeHtml(record.mode.toUpperCase())}</strong><span>${escapeHtml(record.outcome)}</span></div><span>${escapeHtml(resolveDrill(record.drillId)?.name ?? "Local drill")} · ${record.completedCycles} cycles · ${record.durationSeconds}s</span><time>${escapeHtml(new Date(record.startedAt).toLocaleString())}</time></li>`).join("")
    : `<li class="empty-row">No local sessions recorded yet.</li>`;
  const migrationCard = migrationPreview ? `<section class="app-card migration-preview" aria-label="Nova Plus migration preview">
      <div class="section-heading"><div><span class="eyebrow">VALIDATED PREVIEW</span><h2>${migrationPreview.alreadyMigrated ? "Already migrated" : `${migrationPreview.drills} custom drill${migrationPreview.drills === 1 ? "" : "s"} ready`}</h2><p>${migrationPreview.rows} CSV rows · ${formatBytes(migrationPreview.bytes)} · ${migrationPreview.excludedRows} built-in row${migrationPreview.excludedRows === 1 ? "" : "s"} excluded</p></div></div>
      <div class="share-group-summary"><span>Group A <strong>${migrationPreview.groups.A}</strong></span><span>Group B <strong>${migrationPreview.groups.B}</strong></span><span>Group C <strong>${migrationPreview.groups.C}</strong></span></div>
      ${migrationPreview.names.length ? `<ul class="share-name-list">${migrationPreview.names.slice(0, 8).map((name) => `<li>${escapeHtml(name)}</li>`).join("")}${migrationPreview.names.length > 8 ? `<li>+ ${migrationPreview.names.length - 8} more</li>` : ""}</ul>` : ""}
      ${migrationPreview.warnings.length ? `<ul class="migration-messages migration-warnings">${migrationPreview.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join("")}</ul>` : ""}
      ${migrationPreview.errors.length ? `<ul class="migration-messages migration-errors">${migrationPreview.errors.map((error) => `<li>${error.line ? `Line ${error.line}: ` : ""}${escapeHtml(error.message)}</li>`).join("")}</ul>` : ""}
      <div class="share-actions">${migrationPreview.canCommit ? `<button id="migration-confirm" class="primary-button" type="button">Import ${migrationPreview.drills} drill${migrationPreview.drills === 1 ? "" : "s"}</button>` : ""}<button id="migration-cancel" type="button">Close preview</button></div>
      <p class="helper-text">The preview changed nothing. Import adds validated drills atomically, records a receipt, and never edits your Nova Plus file.</p>
    </section>` : "";
  return `
    <div class="page-heading"><a href="#train" class="back-link">← Training</a><span class="eyebrow">LOCAL-FIRST</span><h1>Data and recovery</h1></div>
    ${storageNotice ? `<div class="notice" role="alert">${escapeHtml(storageNotice)}</div>` : ""}
    <div class="data-layout">
      <section class="app-card"><div class="section-heading"><div><h2>Session history</h2><p>${records.length} saved</p></div></div><ul class="history-list">${rows}</ul></section>
      <section class="app-card recovery-card"><h2>Backup and restore</h2><p>Restore validates the complete file before atomically replacing local collections.</p><div class="backup-actions"><button id="export-backup" class="primary-button" type="button">Export backup</button><button id="export-restore-recovery" type="button">Export pre-restore copy</button><label class="file-button">Restore backup<input id="import-backup" type="file" accept="application/json,.json"></label></div><p id="backup-result" class="helper-text" aria-live="polite">${escapeHtml(dataMessage)}</p></section>
      <section class="app-card migration-card"><div><span class="eyebrow">NOVA PLUS</span><h2>Migrate custom drills</h2><p>Choose a Nova Plus CSV export. Prime previews Groups A–C, validates every ball, and excludes its own built-in catalogue before you confirm.</p></div><label class="file-button">Choose Nova Plus CSV<input id="migration-file" type="file" accept="text/csv,.csv"></label><p class="helper-text" aria-live="polite">${escapeHtml(migrationMessage || "Your original file and legacy app remain unchanged.")}</p></section>
      ${migrationCard}
    </div>`;
}

async function statisticsView() {
  await Promise.all([refreshCustomCache(), refreshCalibrationProfile()]);
  const records = await store.getAll("sessionRecords");
  const statistics = buildStatistics(records, { days: uiState.statisticsPeriod, calibrationProfile });
  const { summary } = statistics;
  const maxDailySessions = Math.max(1, ...statistics.daily.map((day) => day.sessions));
  const trend = statistics.daily.length
    ? statistics.daily.map((day) => `<li title="${day.sessions} sessions · ${day.completedCycles} cycles"><span class="trend-bar"><i style="height:${Math.max(10, Math.round((day.sessions / maxDailySessions) * 100))}%"></i></span><strong>${day.sessions}</strong><time>${escapeHtml(new Date(`${day.date}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" }))}</time></li>`).join("")
    : '<li class="statistics-empty">Complete a simulation session to begin the activity trend.</li>';
  const modes = statistics.modes.map((mode) => `<article class="mode-stat"><div><strong>${escapeHtml(mode.label)}</strong><span>${mode.sessions} session${mode.sessions === 1 ? "" : "s"} · ${formatTrainingTime(mode.durationSeconds)}</span></div><b>${mode.share}%</b><span class="share-track"><i style="width:${mode.share}%"></i></span></article>`).join("");
  const drills = statistics.drills.length
    ? statistics.drills.map((drill, index) => `<li><span>${index + 1}</span><div><strong>${escapeHtml(resolveDrill(drill.drillId)?.name ?? "Saved drill")}</strong><small>${drill.sessions} session${drill.sessions === 1 ? "" : "s"} · ${drill.completedCycles} cycles</small></div></li>`).join("")
    : '<li class="statistics-empty">No drill activity is recorded for this period.</li>';
  const guidance = statistics.guidance.map((item) => `<article class="guidance-item guidance-${item.tone}"><span class="eyebrow">PLAN GUIDANCE</span><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.reason)}</p><strong>${escapeHtml(item.action)}</strong></article>`).join("");
  return `<div class="page-heading statistics-heading"><a href="#train" class="back-link">← Training</a><span class="eyebrow">DEVICE-LOCAL</span><h1>Statistics</h1><p>Review training consistency and receive transparent plan suggestions based only on session records saved on this device.</p></div>
    ${storageNotice ? `<div class="notice" role="alert">${escapeHtml(storageNotice)}</div>` : ""}
    <div class="statistics-boundary"><strong>Activity analytics—not skill scoring</strong><span>Simulation records do not prove physical ball delivery or playing performance. Nothing is uploaded.</span></div>
    <div class="statistics-period" role="group" aria-label="Statistics period">${[[7, "7 days"], [30, "30 days"], ["all", "All"]].map(([value, label]) => `<button type="button" data-statistics-period="${value}" class="${String(uiState.statisticsPeriod) === String(value) ? "selected" : ""}" aria-pressed="${String(uiState.statisticsPeriod) === String(value)}">${label}</button>`).join("")}</div>
    <section class="statistics-summary" aria-label="Training activity summary">
      <article><span>Sessions</span><strong>${summary.sessions}</strong></article>
      <article><span>Training time</span><strong>${formatTrainingTime(summary.durationSeconds)}</strong></article>
      <article><span>Completed cycles</span><strong>${summary.completedCycles}</strong></article>
      <article><span>Completion</span><strong>${summary.completionRate}%</strong></article>
      <article><span>Active days</span><strong>${summary.activeDays}</strong></article>
      <article><span>Current streak</span><strong>${summary.currentStreak} day${summary.currentStreak === 1 ? "" : "s"}</strong></article>
    </section>
    <div class="statistics-grid">
      <section class="app-card trend-card"><div class="section-heading"><div><h2>Activity trend</h2><p>Latest 14 active days in this period</p></div></div><ol class="trend-chart">${trend}</ol></section>
      <section class="app-card"><div class="section-heading"><div><h2>Mode mix</h2><p>Share of local sessions</p></div></div><div class="mode-stat-list">${modes}</div></section>
      <section class="app-card"><div class="section-heading"><div><h2>Most used drills</h2><p>Ranked by sessions</p></div></div><ol class="drill-stat-list">${drills}</ol></section>
      <section class="app-card guidance-card"><div class="section-heading"><div><h2>Adaptive plan guidance</h2><p>Rule-based and explainable</p></div></div><div class="guidance-list">${guidance}</div></section>
    </div>`;
}

async function sharingView() {
  await refreshCustomCache();
  const availableIds = new Set(customCache.map((drill) => drill.id));
  uiState.sharingDrillIds = uiState.sharingDrillIds.filter((id) => availableIds.has(id));
  const selected = new Set(uiState.sharingDrillIds);
  const rows = customCache.length
    ? customCache.map((drill) => `<label class="share-drill-row"><input type="checkbox" data-share-drill="${escapeHtml(drill.id)}" ${selected.has(drill.id) ? "checked" : ""}><span><strong>${escapeHtml(drill.name)}</strong><small>Group ${escapeHtml(drill.group)} · ${[1, 2, 3].filter((level) => drill.programs[level]).length} level${[1, 2, 3].filter((level) => drill.programs[level]).length === 1 ? "" : "s"}</small></span><b>${escapeHtml(drill.source)}</b></label>`).join("")
    : '<div class="empty-library"><strong>No custom drills to share</strong><span>Create a drill in Training, then return here to make a versioned pack.</span><a class="manage-music-link" href="#train">Go to Training</a></div>';
  const preview = sharingImportPreview?.summary;
  const previewCard = preview ? `<section class="app-card share-preview-card" aria-label="Validated import preview">
      <div class="section-heading"><div><span class="eyebrow">VALIDATED PREVIEW</span><h2>${escapeHtml(preview.title)}</h2><p>${preview.drills} drill${preview.drills === 1 ? "" : "s"} · ${preview.programs} level programs · ${preview.steps} steps · ${formatBytes(preview.bytes)}</p></div></div>
      ${preview.note ? `<p class="share-note">${escapeHtml(preview.note)}</p>` : ""}
      <div class="share-group-summary"><span>Group A <strong>${preview.groups.A}</strong></span><span>Group B <strong>${preview.groups.B}</strong></span><span>Group C <strong>${preview.groups.C}</strong></span></div>
      <ul class="share-name-list">${preview.names.slice(0, 8).map((name) => `<li>${escapeHtml(name)}</li>`).join("")}${preview.names.length > 8 ? `<li>+ ${preview.names.length - 8} more</li>` : ""}</ul>
      <div class="share-actions"><button id="share-import-confirm" class="primary-button" type="button">Import ${preview.drills} drill${preview.drills === 1 ? "" : "s"}</button><button id="share-import-clear" type="button">Cancel preview</button></div>
      <p class="helper-text">Nothing has been imported yet. Names and identities are resolved safely only after you confirm.</p>
    </section>` : "";
  return `<div class="page-heading sharing-heading"><a href="#train" class="back-link">← Training</a><span class="eyebrow">EXPLICIT · VERSIONED · LOCAL-FIRST</span><h1>Share custom drills</h1><p>Create a validated Nova Prime drill pack, save it as a file, or open your device’s share sheet. Import always shows a preview before changing local data.</p></div>
    ${storageNotice ? `<div class="notice" role="alert">${escapeHtml(storageNotice)}</div>` : ""}
    <div class="sharing-boundary"><strong>You choose when data leaves this device</strong><span>Nova Prime has no sharing account or background upload. The system share button sends a file only to the destination you select.</span></div>
    ${sharingMessage ? `<p class="notice sharing-notice" role="status">${escapeHtml(sharingMessage)}</p>` : ""}
    <div class="sharing-layout">
      <section class="app-card share-create-card"><div class="section-heading"><div><h2>Create a drill pack</h2><p>${uiState.sharingDrillIds.length} of ${customCache.length} selected</p></div><div class="share-selection-actions"><button data-share-select-all type="button" ${customCache.length ? "" : "disabled"}>Select all</button><button data-share-clear type="button" ${uiState.sharingDrillIds.length ? "" : "disabled"}>Clear</button></div></div>
        <div class="share-drill-list">${rows}</div>
        <form id="share-create-form" class="share-metadata"><label><span>Pack title</span><input name="title" maxlength="80" value="${escapeHtml(uiState.sharingTitle)}" required></label><label><span>Optional note</span><textarea name="note" maxlength="280" rows="3" placeholder="What should the recipient know?">${escapeHtml(uiState.sharingNote)}</textarea></label></form>
        <div class="share-actions"><button data-share-download class="primary-button" type="button" ${uiState.sharingDrillIds.length ? "" : "disabled"}>Download pack</button><button data-share-native type="button" ${uiState.sharingDrillIds.length && capabilities.webShare ? "" : "disabled"}>Share with device…</button></div>
        <p class="helper-text">${capabilities.webShare ? "Your browser provides a system share sheet." : "System sharing is unavailable here; downloading the same validated pack always works."}</p>
      </section>
      <section class="app-card share-import-card"><div><h2>Preview an incoming pack</h2><p>Select a <code>.nova-share.json</code> file. Nova Prime validates its version, size, drill types, identities, and every ball parameter before showing the confirmation step.</p></div><label class="file-button">Choose drill pack<input id="share-import-file" type="file" accept="application/json,.json,.nova-share.json"></label><small>Maximum file size: ${formatBytes(MAX_SHARE_BYTES)}</small></section>
      ${previewCard}
    </div>`;
}

function overview() {
  const live = FEATURE_FLAGS.robot;
  return `<div class="page-heading"><a href="#train" class="back-link">← Training</a><span class="eyebrow">ABOUT</span><h1>Nova Prime</h1><p>Nova Trainer’s practical structure with Nova Plus modes, built on one local-first safety architecture.</p></div><div class="info-grid">
    <article class="app-card"><h2>Integrated</h2><strong class="large-value">34 built-in drills</strong><p>The verified Trainer catalogue, three levels, Reps, Time, history, backup, and recovery are available for ${live ? "live robot" : "simulation"} training.</p></article>
    <article class="app-card"><h2>Integrated</h2><strong class="large-value">Custom drill editor</strong><p>Build Levels 1–3 with ordered steps, ball variants, spin, speed, placement, tempo, scatter, and a calibrated table preview.</p></article>
    <article class="app-card"><h2>Integrated</h2><strong class="large-value">Guided calibration</strong><p>Standard and Complete observation plans, local profiles, import/export, and Quick Check use manually observed landings.</p></article>
    <article class="app-card"><h2>Integrated</h2><strong class="large-value">Local Music</strong><p>Store deduplicated audio, build playlists, use Quick Music, and run automatically completing Music sessions offline.</p></article>
    <article class="app-card"><h2>Integrated</h2><strong class="large-value">MSYNC v1</strong><p>Validate exact audio identity, attach timelines atomically, and ${live ? "send validated cues to the connected robot" : "simulate cues"} with adjustable Robot Lead.</p></article>
    <article class="app-card"><h2>Integrated</h2><strong class="large-value">Local statistics</strong><p>Review activity trends, mode mix, drill use, and explainable plan guidance without uploading training history.</p></article>
    <article class="app-card"><h2>Integrated</h2><strong class="large-value">Versioned sharing</strong><p>Create validated custom-drill packs, use explicit device sharing, and preview every incoming file before import.</p></article>
    <article class="app-card"><h2>Integrated</h2><strong class="large-value">Stable voice commands</strong><p>Use optional press-to-listen start, pause, resume, and stop commands, with touch confirmation before every spoken start.</p></article>
    <article class="app-card"><h2>${live ? "Available" : "Verified in simulation"}</h2><strong class="large-value">Robot safety stack</strong><p>Protocol encoding, authentication, serialized writes, queue cancellation, priority Stop, and background Stop use the shared live transport.${live ? " Live controls are enabled after the reported physical release gate pass." : " Bluetooth stays off until physical tests pass."}</p></article>
    <article class="app-card"><h2>Distribution</h2><strong class="large-value">All rights reserved</strong><p>Current project materials are subject to the permissions and provenance described in the <a href="./THIRD_PARTY_NOTICES.md">third-party notices</a>.</p></article>
  </div>`;
}

function capabilityView() {
  return `<div class="page-heading"><a href="#train" class="back-link">← Training</a><span class="eyebrow">DIAGNOSTICS</span><h1>Browser capabilities</h1></div><div class="info-grid">${Object.entries(capabilities).map(([name, available]) => `<article class="app-card capability-row"><span>${escapeHtml(name)}</span><strong class="${available ? "available" : "unavailable"}">${available ? "Available" : "Unavailable"}</strong></article>`).join("")}</div>`;
}

function roadmap() {
  const releases = [["0.1", "Foundation", "App shell, local data, drills, calibration, and safe sessions"], ["0.2", "Music", "Stored tracks, playlists, and Quick Music"], ["0.3", "MSYNC", "Validation, simulation, and safe synchronization"], ["0.4", "Insights", "Local statistics and explainable plan guidance"], ["0.5", "Connected", "Versioned drill sharing and stable, optional voice commands"], ["0.6", "Robot", "Safety executor and hardware verification before live control"], ["0.7", "Migration", "Previewed and atomic Nova Plus custom-drill migration"], ["0.8", "Themes", "Auto, Light, Dark, and Court appearance choices"], ["0.9", "Placement", "Interactive drag, tap, and keyboard ball targeting"]];
  return `<div class="page-heading"><a href="#train" class="back-link">← Training</a><span class="eyebrow">JEWELFLOW</span><h1>Roadmap</h1></div><div class="info-grid">${releases.map(([version, name, description]) => `<article class="app-card"><span class="release-number">${version}</span><h2>${name}</h2><p>${description}</p></article>`).join("")}</div>`;
}

const renderers = { train: trainView, calibration: calibrationView, music: musicView, msync: msyncView, statistics: statisticsView, sharing: sharingView, data: dataView, overview, capabilities: capabilityView, roadmap };

let renderRevision = 0;
const tabletListScroll = new Map();
async function render(route) {
  const revision = ++renderRevision;
  if (activeRoute !== route) disarmRemote();
  activeRoute = route;
  document.querySelectorAll("[data-menu-route]").forEach((link) => link.toggleAttribute("aria-current", link.dataset.menuRoute === route));
  const html = await renderers[route]();
  if (revision !== renderRevision || activeRoute !== route) return;
  const updatedSession = route === "train" && updateSessionScreen(view, html);
  if (!updatedSession) {
    for (const list of view.querySelectorAll("[data-tablet-list]")) {
      if (list.clientHeight) tabletListScroll.set(list.dataset.tabletList, list.scrollTop);
    }
    view.innerHTML = html;
    for (const list of view.querySelectorAll("[data-tablet-list]")) {
      list.scrollTop = tabletListScroll.get(list.dataset.tabletList) ?? 0;
    }
  }
  document.title = `Nova Prime · ${route[0].toUpperCase()}${route.slice(1)}`;
  if (!updatedSession) bindRouteActions(route);
  closeMenu();
}

function downloadJson(payload, filename) {
  const url = URL.createObjectURL(new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function downloadText(text, filename) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function setTabletEditorTab(open) {
  tabletEditorTabOpen = open;
  document.querySelector("#tablet-setup-tab")?.setAttribute("aria-selected", String(!open));
  document.querySelector("#tablet-editor-tab")?.setAttribute("aria-selected", String(open));
}

editorDialog.addEventListener("close", () => {
  if (!tabletEditorTabOpen) return;
  setTabletEditorTab(false);
  document.querySelector("#tablet-setup-tab")?.focus();
});

function openTabletNewDrill() {
  if (controller.state !== SESSION_STATES.IDLE || document.querySelector("dialog[open]")) return;
  disarmRemote();
  const dialog = document.createElement("dialog");
  dialog.className = "drill-dialog tablet-new-drill-dialog";
  dialog.setAttribute("aria-labelledby", "tablet-new-drill-title");
  dialog.innerHTML = `<form>
    <h2 id="tablet-new-drill-title">New drill</h2>
    <label>Drill title<input name="name" maxlength="40" required autofocus></label>
    <label>My Drills group<select name="group">${CUSTOM_GROUPS.map(group => `<option value="${group}" ${uiState.group === group ? "selected" : ""}>Group ${group}</option>`).join("")}</select></label>
    <p class="dialog-result" role="alert"></p>
    <div class="dialog-actions"><button type="button" data-new-drill-cancel>Cancel</button><button type="submit" class="primary-button">OK</button></div>
  </form>`;
  const form = dialog.querySelector("form");
  const buttons = form.querySelectorAll("button");
  let opening = false;
  dialog.querySelector("[data-new-drill-cancel]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => { if (opening) event.preventDefault(); });
  dialog.addEventListener("close", () => {
    dialog.remove();
    if (!tabletEditorTabOpen) document.querySelector("#tablet-setup-tab")?.focus();
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (opening || controller.state !== SESSION_STATES.IDLE) return;
    const name = form.elements.name.value.trim();
    if (!name) { form.elements.name.focus(); return; }
    opening = true;
    buttons.forEach(button => { button.disabled = true; });
    try {
      await drillEditor.openNew({ name, group: form.elements.group.value });
      setTabletEditorTab(true);
      dialog.close();
    } catch (error) {
      dialog.querySelector("[role=alert]").textContent = error.message;
      buttons.forEach(button => { button.disabled = false; });
    } finally { opening = false; }
  });
  document.body.append(dialog);
  dialog.showModal();
}

function openDrillActions(id) {
  if (controller.state !== SESSION_STATES.IDLE) return;
  const source = resolveDrill(id);
  if (!source) return;
  const builtin = Boolean(getBuiltinDrill(id));
  const builtinHelp = builtin ? '<p class="helper-text">Training Mode uses your local edits. MSYNC built-in references use the original catalog. To use your edits in MSYNC, copy the edited level as MSYNC Inline or save it to My Drills and reference that copy.</p>' : "";
  const dialog = document.createElement("dialog");
  dialog.className = "drill-dialog drill-action-dialog";
  dialog.innerHTML = `<h2>${escapeHtml(source.name)}</h2>${builtinHelp}<div class="dialog-actions"><button type="button" data-edit>Edit</button><button type="button" data-copy>Save to My Drills</button><button type="button" data-close>Cancel</button></div><p role="alert"></p>`;
  document.body.append(dialog);
  dialog.querySelector("[data-close]").onclick = () => dialog.close();
  dialog.addEventListener("close", () => dialog.remove());
  const run = async (edit) => {
    try {
      if (builtin && edit) {
        disarmRemote();
        uiState.drillId = source.id;
        uiState.drillTab = "builtin";
        await drillEditor.openBuiltin(source, uiState.level, builtinPreferences[source.id]);
        dialog.close();
        await render("train");
        return;
      }
      let drill = source;
      if (builtin || !edit) drill = builtin ? await customDrillService.copyBuiltin({ ...source, random: randomOrderFor(source) }, uiState.group) : await customDrillService.duplicate(id, uiState.group);
      uiState.drillId = drill.id; uiState.group = drill.group; uiState.drillTab = "custom";
      await refreshCustomCache(); dialog.close(); await render("train");
      if (edit) await drillEditor.open(drill.id, uiState.level);
      else openDrillDialog(drill);
    } catch (error) { dialog.querySelector("[role=alert]").textContent = error.message; }
  };
  dialog.querySelector("[data-edit]").onclick = () => void run(true);
  dialog.querySelector("[data-copy]").onclick = () => void run(false);
  dialog.showModal();
}

function openDrillDialog(drill = null) {
  drillForm.reset();
  drillForm.elements.id.value = drill?.id ?? "";
  drillForm.elements.name.value = drill?.name ?? "";
  drillForm.elements.group.value = drill?.group ?? uiState.group;
  drillForm.elements.robotPosition.value = drill?.robotPosition ?? "middle";
  document.querySelector("#drill-dialog-title").textContent = drill ? "Manage drill" : "New drill";
  document.querySelector("#drill-edit-actions").hidden = !drill;
  drillDialogResult.textContent = "";
  drillDialog.showModal();
  drillForm.elements.name.focus();
}

function bindRouteActions(route) {
  if (route === "sharing") {
    const titleInput = document.querySelector("#share-create-form [name=title]");
    const noteInput = document.querySelector("#share-create-form [name=note]");
    titleInput?.addEventListener("input", () => { uiState.sharingTitle = titleInput.value; });
    noteInput?.addEventListener("input", () => { uiState.sharingNote = noteInput.value; });
    document.querySelectorAll("[data-share-drill]").forEach((input) => input.addEventListener("change", () => {
      const chosen = new Set(uiState.sharingDrillIds);
      if (input.checked) chosen.add(input.dataset.shareDrill); else chosen.delete(input.dataset.shareDrill);
      uiState.sharingDrillIds = customCache.filter((drill) => chosen.has(drill.id)).map((drill) => drill.id);
      void render("sharing");
    }));
    document.querySelector("[data-share-select-all]:not(:disabled)")?.addEventListener("click", () => {
      uiState.sharingDrillIds = customCache.map((drill) => drill.id);
      void render("sharing");
    });
    document.querySelector("[data-share-clear]:not(:disabled)")?.addEventListener("click", () => {
      uiState.sharingDrillIds = [];
      void render("sharing");
    });
    document.querySelector("[data-share-download]:not(:disabled)")?.addEventListener("click", async () => {
      try {
        const bundle = await sharingService.create({ ids: uiState.sharingDrillIds, title: uiState.sharingTitle, note: uiState.sharingNote });
        downloadJson(bundle.payload, bundle.filename);
        sharingMessage = `Downloaded ${bundle.summary.drills} validated drill${bundle.summary.drills === 1 ? "" : "s"} as ${bundle.filename}.`;
      } catch (error) { sharingMessage = `Share pack blocked: ${error.message}`; }
      await render("sharing");
    });
    document.querySelector("[data-share-native]:not(:disabled)")?.addEventListener("click", async () => {
      try {
        const bundle = await sharingService.create({ ids: uiState.sharingDrillIds, title: uiState.sharingTitle, note: uiState.sharingNote });
        await sharingService.share(bundle);
        sharingMessage = `Shared ${bundle.filename} through the device share sheet.`;
      } catch (error) {
        sharingMessage = error.name === "AbortError" ? "Sharing cancelled; no file was sent by Nova Prime." : `System sharing blocked: ${error.message}`;
      }
      await render("sharing");
    });
    document.querySelector("#share-import-file")?.addEventListener("change", async (event) => {
      try {
        const file = event.target.files?.[0];
        if (!file) return;
        if (file.size > MAX_SHARE_BYTES) throw new Error("File exceeds the 1 MB safety limit");
        const payload = JSON.parse(await file.text());
        const summary = sharingService.preview(payload);
        sharingImportPreview = { payload, summary, filename: file.name };
        sharingMessage = `Validated ${file.name}. Review the preview before importing.`;
      } catch (error) {
        sharingImportPreview = null;
        sharingMessage = `Import preview blocked: ${error.message}`;
      }
      await render("sharing");
    });
    document.querySelector("#share-import-clear")?.addEventListener("click", () => {
      sharingImportPreview = null;
      sharingMessage = "Import preview cancelled; no local data changed.";
      void render("sharing");
    });
    document.querySelector("#share-import-confirm")?.addEventListener("click", async () => {
      if (!sharingImportPreview) return;
      try {
        const result = await sharingService.import(sharingImportPreview.payload);
        sharingMessage = `Imported ${result.added} drill${result.added === 1 ? "" : "s"}. Conflicting identities and names were resolved safely.`;
        sharingImportPreview = null;
        await refreshCustomCache();
      } catch (error) { sharingMessage = `Import blocked without changes: ${error.message}`; }
      await render("sharing");
    });
  }
  if (route === "statistics") {
    document.querySelectorAll("[data-statistics-period]").forEach((button) => button.addEventListener("click", () => {
      uiState.statisticsPeriod = button.dataset.statisticsPeriod === "all" ? "all" : Number(button.dataset.statisticsPeriod);
      void render("statistics");
    }));
  }
  if (route === "train") {
    document.querySelector("[data-repetition-logic]")?.addEventListener("click", async () => {
      if (controller.state !== SESSION_STATES.IDLE) return;
      uiState.trainerRepetitionLogic = !uiState.trainerRepetitionLogic;
      await render("train");
      document.querySelector("[data-repetition-logic]")?.focus();
    });
    document.querySelector("[data-voice-enable]")?.addEventListener("click", async () => {
      uiState.voiceEnabled = true;
      voiceStatus = "ready";
      voiceMessage = "Voice is ready. Tap Listen and say one command.";
      await render("train");
    });
    document.querySelector("[data-voice-disable]")?.addEventListener("click", async () => {
      voiceController.cancel();
      uiState.voiceEnabled = false;
      uiState.voicePendingStart = false;
      voiceStatus = "ready";
      voiceMessage = "Voice controls are off. Touch controls always remain available.";
      await render("train");
    });
    document.querySelector("[data-voice-listen]")?.addEventListener("click", () => voiceController.listen());
    document.querySelector("[data-voice-confirm-start]")?.addEventListener("click", () => {
      uiState.voicePendingStart = false;
      voiceStatus = "ready";
      voiceMessage = "Start confirmed by touch.";
      document.querySelector("#session-form")?.requestSubmit();
    });
    document.querySelector("[data-voice-cancel-start]")?.addEventListener("click", async () => {
      uiState.voicePendingStart = false;
      voiceStatus = "ready";
      voiceMessage = "Spoken start cancelled. Nothing changed.";
      await render("train");
    });
    document.querySelectorAll("[data-level]").forEach((button) => button.addEventListener("click", () => { uiState.level = Number(button.dataset.level); void render("train"); }));
    document.querySelectorAll("[data-tablet-source-action]:not(:disabled)").forEach(button => {
      button.addEventListener("click", () => openTabletSourceAction(button.dataset.tabletSourceAction));
    });
    document.querySelectorAll("[data-tablet-source]:not(:disabled)").forEach(button => button.addEventListener("click", () => {
      if (controller.state !== SESSION_STATES.IDLE) return;
      const { tabletSource, sourceId } = button.dataset;
      disarmRemote();
      if (tabletSource === "msync") {
        selectMsyncTrack(sourceId);
      } else {
        uiState.mode = "music";
        uiState.playlistId = tabletSource === "playlist" ? sourceId : null;
        if (tabletSource === "track") uiState.quickTrackIds = [sourceId];
      }
      musicMessage = "";
      msyncMessage = "";
      void render("train");
    }));
    document.querySelector("#tablet-editor-tab")?.addEventListener("click", openTabletNewDrill);
    document.querySelector(".tablet-training-tabs")?.addEventListener("keydown", event => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const current = event.target.id;
      const target = event.key === "Home" ? "tablet-setup-tab" : event.key === "End" ? "tablet-editor-tab"
        : current === "tablet-setup-tab" ? "tablet-editor-tab" : "tablet-setup-tab";
      document.getElementById(target)?.focus();
    });
    document.querySelectorAll("[data-drill-tab]").forEach((button, index, buttons) => {
      button.addEventListener("click", () => { uiState.drillTab = button.dataset.drillTab; void render("train"); });
      button.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        const next = buttons[(index + (event.key === "ArrowRight" ? 1 : buttons.length - 1)) % buttons.length];
        uiState.drillTab = next.dataset.drillTab;
        void render("train").then(() => document.querySelector(`[data-drill-tab="${next.dataset.drillTab}"]`)?.focus());
      });
    });
    document.querySelector("[data-builtin-order]:not(:disabled)")?.addEventListener("click", async () => {
      const drill = effectiveBuiltin(getBuiltinDrill(uiState.drillId));
      if (!drill) return;
      const next = !randomOrderFor(drill);
      builtinPreferences = await builtinPreferencesService.setRandom(drill, uiState.level, next);
      builtinMessage = "";
      await render("train");
    });
    document.querySelector("[data-builtin-reset]:not(:disabled)")?.addEventListener("click", async () => {
      if (!await confirmAction("Restore original built-in programs and playback settings for every drill and level? Custom drills will not change.", { title: "Restore built-in drills", confirmLabel: "Restore" })) return;
      builtinPreferences = await builtinPreferencesService.reset();
      builtinProgramEdits = {};
      builtinMessage = "Built-in playback settings restored. Custom drills were not changed.";
      await render("train");
    });
    document.querySelectorAll("[data-ui-mode]:not(:disabled)").forEach((button) => button.addEventListener("click", () => {
      uiState.mode = button.dataset.uiMode;
      uiState.amount = uiState.mode === "time" ? 60 : 10;
      if (uiState.mode === "music" && !uiState.playlistId && uiState.quickTrackIds.length === 0) uiState.playlistId = playlistCache.find(playlist => playlist.items.length)?.id ?? null;
      if (uiState.mode === "msync" && !uiState.msyncTrackId) uiState.msyncTrackId = trackCache.find((track) => track.msyncAttachmentId)?.id ?? null;
      musicMessage = "";
      msyncMessage = "";
      void render("train");
    }));
    document.querySelectorAll("[data-category]:not(:disabled)").forEach((button) => button.addEventListener("click", () => { uiState.category = button.dataset.category; uiState.drillId = getBuiltinDrills(uiState.category)[0].id; void render("train"); }));
    document.querySelectorAll("[data-drill-id]:not(:disabled)").forEach((button) => button.addEventListener("click", () => { uiState.drillId = button.dataset.drillId; void render("train"); }));
    document.querySelectorAll("[data-drill-id]:not(:disabled), [data-custom-select]:not(:disabled)").forEach((button) => {
      let timer;
      let held = false;
      let origin;
      const cancel = () => clearTimeout(timer);
      const open = () => {
        cancel(); held = true;
        openDrillActions(button.dataset.drillId || button.dataset.customSelect);
      };
      button.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        held = false; origin = [event.clientX, event.clientY];
        timer = setTimeout(open, 600);
      });
      button.addEventListener("pointermove", (event) => {
        if (origin && Math.hypot(event.clientX - origin[0], event.clientY - origin[1]) > 10) cancel();
      });
      for (const event of ["pointerup", "pointercancel", "pointerleave"]) button.addEventListener(event, cancel);
      button.addEventListener("contextmenu", (event) => { event.preventDefault(); if (!held) open(); });
      button.addEventListener("click", (event) => { if (held) { event.preventDefault(); event.stopImmediatePropagation(); held = false; } }, true);
      button.addEventListener("keydown", (event) => { if (event.key === "F10" && event.shiftKey) { event.preventDefault(); open(); } });
    });
    document.querySelectorAll("[data-group]:not(:disabled)").forEach((button) => button.addEventListener("click", () => { uiState.group = button.dataset.group; uiState.customArrange = false; void render("train"); }));
    document.querySelectorAll("[data-custom-select]:not(:disabled)").forEach((button) => button.addEventListener("click", () => { uiState.drillId = button.dataset.customSelect; void render("train"); }));
    document.querySelectorAll("[data-custom-edit]:not(:disabled)").forEach((button) => button.addEventListener("click", () => openDrillDialog(resolveDrill(button.dataset.customEdit))));
    document.querySelectorAll("[data-custom-delete]:not(:disabled)").forEach((button) => {
      button.addEventListener("click", () => void confirmDrillDeletion(button.dataset.customDelete, button));
    });
    document.querySelector("[data-custom-new]:not(:disabled)")?.addEventListener("click", () => openDrillDialog());
    document.querySelector("[data-custom-arrange]:not(:disabled)")?.addEventListener("click", () => { uiState.customArrange = !uiState.customArrange; void render("train"); });
    document.querySelectorAll("[data-custom-move]:not(:disabled)").forEach((button) => button.addEventListener("click", async () => {
      await customDrillService.move(button.dataset.customMove, Number(button.dataset.direction));
      customMessage = "Drill order saved.";
      await render("train");
    }));
    document.querySelector("#custom-export-all:not(:disabled)")?.addEventListener("click", async () => {
      downloadJson(await customDrillService.export(), `nova-prime-drills-${new Date().toISOString().slice(0, 10)}.json`);
      customMessage = "All custom drills exported.";
      await render("train");
    });
    document.querySelector("#custom-import:not(:disabled)")?.addEventListener("change", async (event) => {
      try {
        const file = event.target.files?.[0];
        if (!file) return;
        const result = await customDrillService.import(JSON.parse(await file.text()));
        if (result.drills[0]) {
          uiState.group = result.drills[0].group;
          uiState.drillId = result.drills[0].id;
        }
        customMessage = `Imported ${result.added} drill${result.added === 1 ? "" : "s"}.`;
      } catch (error) {
        customMessage = `Import blocked: ${error.message}`;
      }
      await render("train");
    });
    document.querySelectorAll("[data-remote-arm]").forEach((button) => {
      button.addEventListener("click", () => {
        const armed = button.getAttribute("aria-pressed") === "true";
        clearRemoteArm();
        if (!armed) button.setAttribute("aria-pressed", "true");
      });
    });
    document.querySelector("#session-form")?.addEventListener("input", (event) => {
      clearRemoteArm();
      const form = new FormData(event.currentTarget);
      if (form.has("amount")) uiState.amount = Number(form.get("amount"));
      if (form.has("pause")) uiState.pauseSeconds = Number(form.get("pause"));
      if (form.has("robotLead")) uiState.robotLeadSeconds = Number(form.get("robotLead"));
      if (event.target.name === "msyncTrack") {
        uiState.msyncTrackId = form.get("msyncTrack");
        const attachment = msyncCache.find((item) => item.id === trackCache.find((track) => track.id === uiState.msyncTrackId)?.msyncAttachmentId);
        uiState.robotLeadSeconds = attachment?.parsed?.session?.robotLead ?? uiState.robotLeadSeconds;
        void render("train");
      }
      if (event.target.name === "musicSource") {
        uiState.playlistId = form.get("musicSource") === "quick" ? null : form.get("musicSource");
        void render("train");
      }
    });
    document.querySelector("#session-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      if (uiState.mode === "msync") {
        uiState.msyncTrackId = form.get("msyncTrack");
        uiState.robotLeadSeconds = Number(form.get("robotLead"));
        const track = trackCache.find((item) => item.id === uiState.msyncTrackId);
        try {
          if (!track?.msyncAttachmentId) throw new Error("Choose a track with a validated MSYNC timeline");
          const checked = await msyncService.revalidate(track.msyncAttachmentId);
          if (!checked.valid) {
            msyncIssues = checked.validation.issues;
            throw new Error(checked.validation.errors[0]?.message ?? "MSYNC revalidation failed");
          }
          const spec = createSessionSpec({ mode: "msync", level: uiState.level, msyncAttachmentId: checked.attachment.id, pauseSeconds: 0 });
          const result = controller.start(spec, { countdownSeconds: 0 });
          if (result.status !== "EXECUTED") throw new Error("MSYNC simulation could not start");
          msyncSimulator.start(checked.validation.parsed, { robotLeadSeconds: uiState.robotLeadSeconds });
          msyncMessage = `Simulating ${track.displayName}.`;
          await audioPlayer.start([checked.track]);
        } catch (error) {
          msyncMessage = error.message;
          msyncSimulator.stop();
          if (controller.snapshot().spec?.mode === "msync") controller.fail("MSYNC_START_FAILED");
        }
      } else if (uiState.mode === "music") {
        uiState.playlistId = form.get("musicSource") === "quick" ? null : form.get("musicSource");
        try {
          const selection = await musicLibrary.resolve({ playlistId: uiState.playlistId, quickTrackIds: uiState.playlistId ? [] : uiState.quickTrackIds });
          const spec = createSessionSpec({ mode: "music", level: uiState.level, drillId: uiState.drillId, randomOrder: randomOrderFor(resolveDrill(uiState.drillId)), playlistId: uiState.playlistId, quickTrackIds: uiState.playlistId ? [] : uiState.quickTrackIds, pauseSeconds: 0 });
          const result = controller.start(spec, { countdownSeconds: SESSION_START_COUNTDOWN_SECONDS });
          if (result.status !== "EXECUTED") throw new Error("Music session could not start");
          musicMessage = `Playing ${selection.label}.`;
          await audioPlayer.start(selection.tracks);
        } catch (error) {
          musicMessage = error.message;
          if (controller.snapshot().spec?.mode === "music") controller.fail("AUDIO_START_FAILED");
        }
      } else {
        uiState.amount = Number(form.get("amount"));
        uiState.pauseSeconds = Number(form.get("pause"));
        const spec = createSessionSpec({ mode: uiState.mode, level: uiState.level, drillId: uiState.drillId, randomOrder: randomOrderFor(resolveDrill(uiState.drillId)), repetitions: uiState.mode === "reps" ? uiState.amount : 10, durationSeconds: uiState.mode === "time" ? uiState.amount : 60, pauseSeconds: uiState.pauseSeconds });
        controller.start(spec, { countdownSeconds: remoteStartMode(event.currentTarget) === "immediate" ? 0 : SESSION_START_COUNTDOWN_SECONDS });
      }
      await render("train");
    });
    document.querySelectorAll("[data-command]").forEach((button) => button.addEventListener("click", async () => {
      await executeSessionCommand(button.dataset.command);
      await render("train");
    }));
  }

  if (route === "calibration") {
    document.querySelectorAll("[data-calibration-open]").forEach((button) => button.addEventListener("click", () => calibrationWizard.open(calibrationProfile, false)));
    document.querySelectorAll("[data-calibration-quick]").forEach((button) => button.addEventListener("click", () => calibrationWizard.open(calibrationProfile, true)));
    document.querySelector("[data-calibration-export]")?.addEventListener("click", async () => downloadJson(await calibrationService.export(), `nova-prime-calibration-${new Date().toISOString().slice(0, 10)}.json`));
    document.querySelector("[data-calibration-import]")?.addEventListener("change", async (event) => {
      try {
        const file = event.target.files?.[0]; if (!file) return;
        const result = await calibrationService.import(JSON.parse(await file.text()));
        calibrationProfile = result.profiles[0] ?? null;
        calibrationMessage = `Imported ${result.imported} calibration profile${result.imported === 1 ? "" : "s"}.`;
      } catch (error) { calibrationMessage = `Import blocked: ${error.message}`; }
      await render("calibration");
    });
  }

  if (route === "msync") {
    document.querySelector("#msync-import-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const file = event.currentTarget.elements.msyncFile.files[0];
      try {
        const checked = await msyncService.validateFile(file, form.get("trackId"));
        let accepted = false;
        if (checked.validation.valid && checked.validation.warnings.length) {
          accepted = await confirmAction(`MSYNC warnings:\n${checked.validation.warnings.map(w => w.message).join("\n")}\nAttach anyway?`);
          if (!accepted) { msyncIssues = checked.validation.issues; msyncMessage = "Not attached: warnings were not accepted."; await render("msync"); return; }
        }
        const result = await msyncService.attach(file, form.get("trackId"), { acceptWarnings:accepted });
        msyncIssues = result.validation.issues;
        if (!result.attached) {
          msyncMessage = `Not attached: ${result.validation.errors.length} validation error${result.validation.errors.length === 1 ? "" : "s"}.`;
        } else {
          uiState.msyncTrackId = result.track.id;
          uiState.robotLeadSeconds = result.attachment.parsed.session.robotLead;
          msyncMessage = `Validated and attached ${file.name}.`;
        }
      } catch (error) {
        msyncIssues = [];
        msyncMessage = `Import blocked: ${error.message}`;
      }
      await render("msync");
    });
    document.querySelectorAll("[data-msync-use]").forEach((button) => button.addEventListener("click", () => {
      selectMsyncTrack(button.dataset.msyncUse);
      location.hash = "#train";
    }));
    document.querySelectorAll("[data-msync-export]").forEach((button) => button.addEventListener("click", () => {
      const attachment = msyncCache.find((item) => item.id === button.dataset.msyncExport);
      if (attachment) downloadText(attachment.sourceText, attachment.sourceFilename);
    }));
    document.querySelectorAll("[data-msync-remove]").forEach((button) => button.addEventListener("click", async () => {
      const track = trackCache.find((item) => item.id === button.dataset.msyncRemove);
      if (!track || !await confirmAction(`Remove the MSYNC timeline from “${track.displayName}”? The audio will remain stored.`, { title: "Remove MSYNC timeline", confirmLabel: "Remove", danger: true })) return;
      await msyncService.remove(track.id);
      msyncIssues = [];
      msyncMessage = "MSYNC timeline removed; audio remains stored.";
      await render("msync");
    }));
  }

  if (route === "music") {
    document.querySelector("#music-import")?.addEventListener("change", async (event) => {
      try {
        const result = await musicLibrary.importFiles(event.target.files);
        musicMessage = `Imported ${result.imported.length} track${result.imported.length === 1 ? "" : "s"}${result.duplicates.length ? `; skipped ${result.duplicates.length} duplicate${result.duplicates.length === 1 ? "" : "s"}` : ""}.`;
      } catch (error) { musicMessage = `Import blocked: ${error.message}`; }
      await render("music");
    });
    document.querySelectorAll("[data-track-hash]").forEach(button => button.addEventListener("click", async () => {
      const track = trackCache.find(track => track.id === button.dataset.trackHash);
      if (!track?.sha256) { musicMessage = "Audio hash unavailable; reimport this track."; await render("music"); return; }
      try {
        if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
        await navigator.clipboard.writeText(track.sha256); musicMessage = "Audio SHA-256 copied.";
      } catch { await showCopyValue("Copy audio SHA-256", track.sha256); }
      await render("music");
    }));
    document.querySelectorAll("[data-quick-track]").forEach((input) => input.addEventListener("change", () => {
      const selected = new Set(uiState.quickTrackIds);
      input.checked ? selected.add(input.dataset.quickTrack) : selected.delete(input.dataset.quickTrack);
      uiState.quickTrackIds = trackCache.filter((track) => selected.has(track.id)).map((track) => track.id);
      void render("music");
    }));
    document.querySelector("#quick-music-use")?.addEventListener("click", () => {
      uiState.mode = "music";
      uiState.playlistId = null;
      location.hash = "#train";
    });
    document.querySelector("#playlist-create")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      try {
        const playlist = await musicLibrary.createPlaylist(new FormData(event.currentTarget).get("name"), uiState.quickTrackIds);
        uiState.playlistId = playlist.id;
        musicMessage = `Created ${playlist.name}.`;
      } catch (error) { musicMessage = error.message; }
      await render("music");
    });
    document.querySelectorAll("[data-track-rename]").forEach((form) => form.addEventListener("submit", async (event) => {
      event.preventDefault();
      try { await musicLibrary.renameTrack(form.dataset.trackRename, new FormData(form).get("name")); musicMessage = "Track renamed."; }
      catch (error) { musicMessage = error.message; }
      await render("music");
    }));
    document.querySelectorAll("[data-track-delete]").forEach((button) => button.addEventListener("click", async () => {
      const track = trackCache.find((item) => item.id === button.dataset.trackDelete);
      if (!track || !await confirmAction(`Delete “${track.displayName}” from this device? This also deletes its attached MSYNC timeline, if present.`, { title: "Delete audio", confirmLabel: "Delete", danger: true })) return;
      try { await musicLibrary.deleteTrack(track.id); uiState.quickTrackIds = uiState.quickTrackIds.filter((id) => id !== track.id); musicMessage = "Track deleted."; }
      catch (error) { musicMessage = error.message; }
      await render("music");
    }));
    document.querySelectorAll("[data-playlist-rename]").forEach((form) => form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const playlist = playlistCache.find((item) => item.id === form.dataset.playlistRename);
      try { await musicLibrary.updatePlaylist(playlist.id, { name: new FormData(form).get("name"), trackIds: [...playlist.items].sort((a, b) => a.order - b.order).map((item) => item.trackId) }); musicMessage = "Playlist renamed."; }
      catch (error) { musicMessage = error.message; }
      await render("music");
    }));
    document.querySelectorAll("[data-playlist-move]").forEach((button) => button.addEventListener("click", async () => {
      const playlist = playlistCache.find((item) => item.id === button.dataset.playlistMove);
      const ids = [...playlist.items].sort((a, b) => a.order - b.order).map((item) => item.trackId);
      const from = Number(button.dataset.index); const to = from + Number(button.dataset.direction);
      [ids[from], ids[to]] = [ids[to], ids[from]];
      await musicLibrary.updatePlaylist(playlist.id, { name: playlist.name, trackIds: ids });
      await render("music");
    }));
    document.querySelectorAll("[data-playlist-remove]").forEach((button) => button.addEventListener("click", async () => {
      const playlist = playlistCache.find((item) => item.id === button.dataset.playlistRemove);
      const ids = [...playlist.items].sort((a, b) => a.order - b.order).map((item) => item.trackId);
      ids.splice(Number(button.dataset.index), 1);
      if (ids.length === 0) { musicMessage = "A playlist needs at least one track; delete the playlist instead."; await render("music"); return; }
      await musicLibrary.updatePlaylist(playlist.id, { name: playlist.name, trackIds: ids });
      await render("music");
    }));
    document.querySelectorAll("[data-playlist-add]").forEach((button) => button.addEventListener("click", async () => {
      const playlist = playlistCache.find((item) => item.id === button.dataset.playlistAdd);
      const select = document.querySelector(`[data-playlist-add-select="${CSS.escape(playlist.id)}"]`);
      const ids = [...playlist.items].sort((a, b) => a.order - b.order).map((item) => item.trackId);
      ids.push(select.value);
      await musicLibrary.updatePlaylist(playlist.id, { name: playlist.name, trackIds: ids });
      await render("music");
    }));
    document.querySelectorAll("[data-playlist-use]").forEach((button) => button.addEventListener("click", () => {
      uiState.mode = "music";
      uiState.playlistId = button.dataset.playlistUse;
      location.hash = "#train";
    }));
    document.querySelectorAll("[data-playlist-delete]").forEach((button) => button.addEventListener("click", async () => {
      const playlist = playlistCache.find((item) => item.id === button.dataset.playlistDelete);
      if (!playlist || !await confirmAction(`Delete playlist “${playlist.name}”? Audio tracks will remain stored.`, { title: "Delete playlist", confirmLabel: "Delete", danger: true })) return;
      await musicLibrary.deletePlaylist(playlist.id);
      if (uiState.playlistId === playlist.id) uiState.playlistId = null;
      musicMessage = "Playlist deleted.";
      await render("music");
    }));
  }

  if (route === "data") {
    document.querySelector("#migration-file")?.addEventListener("change", async (event) => {
      try {
        const file = event.target.files?.[0];
        if (!file) return;
        migrationPreview = await novaPlusMigration.preview(file);
        migrationMessage = migrationPreview.alreadyMigrated
          ? "This exact file was already migrated; no duplicate import is allowed."
          : migrationPreview.canCommit
            ? `Validated ${file.name}. Review the preview before importing.`
            : `Preview found ${migrationPreview.errors.length} blocking error${migrationPreview.errors.length === 1 ? "" : "s"}.`;
      } catch (error) {
        migrationPreview = null;
        migrationMessage = `Migration preview blocked: ${error.message}`;
      }
      await render("data");
    });
    document.querySelector("#migration-cancel")?.addEventListener("click", () => {
      migrationPreview = null;
      migrationMessage = "Migration preview closed; no local data changed.";
      void render("data");
    });
    document.querySelector("#migration-confirm")?.addEventListener("click", async () => {
      if (!migrationPreview) return;
      try {
        const result = await novaPlusMigration.commit(migrationPreview);
        migrationMessage = `Migration complete: imported ${result.imported} custom drill${result.imported === 1 ? "" : "s"}.`;
        migrationPreview = null;
        await refreshCustomCache();
      } catch (error) {
        migrationMessage = `Migration blocked without changes: ${error.message}`;
      }
      await render("data");
    });
    document.querySelector("#export-backup")?.addEventListener("click", async () => {
      const backup = await createBackup(store);
      const url = URL.createObjectURL(new Blob([`${JSON.stringify(backup, null, 2)}\n`], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `nova-prime-backup-${backup.createdAt.slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      dataMessage = "Backup exported.";
      await render("data");
    });
    document.querySelector("#export-restore-recovery")?.addEventListener("click", async () => {
      try {
        const recovery = await exportRestoreRecovery(store);
        downloadJson(recovery, `nova-prime-pre-restore-${recovery.createdAt.slice(0, 10)}.json`);
        dataMessage = "Pre-restore copy exported.";
      } catch (error) {
        dataMessage = error.message;
      }
      await render("data");
    });
    document.querySelector("#import-backup")?.addEventListener("change", async (event) => {
      try {
        const file = event.target.files?.[0];
        if (!file) return;
        const preview = await prepareBackupRestore(JSON.parse(await file.text()));
        if (event.target.files?.[0] !== file) return;
        event.target.value = "";
        const { drills, tracks, playlists, msyncAttachments, calibrations, sessionRecords } = preview.counts;
        const summary = `${drills} drills, ${tracks} audio tracks, ${playlists} playlists, ${msyncAttachments} MSYNC timelines, ${calibrations} calibrations and ${sessionRecords} sessions. This replaces your local data and settings. Nova Prime will keep a copy of your current data.`;
        if (!await confirmAction(summary, { title: "Restore backup", confirmLabel: "Replace local data", danger: true })) return;
        const restored = await preview.apply(store);
        dataMessage = `Restore complete: ${restored.restored} records.`;
        await refreshFooter();
      } catch (error) {
        dataMessage = `Restore blocked: ${error.message}`;
      }
      await render("data");
    });
  }
}

async function openAbout() {
  closeMenu();
  const totals = await ballStatistics.totals();
  const dialog = document.createElement("dialog");
  dialog.className = "drill-dialog about-popup";
  dialog.setAttribute("aria-label", "About Nova Prime Beta");
  dialog.innerHTML = `<button type="button" data-close class="icon-button" aria-label="Close About">×</button><h2>Nova Prime Beta</h2><p>Your robot brings the balls; you bring the questionable footwork. Train to your own beat and give the table a workout.</p><p>${escapeHtml(document.querySelector("#build-version").textContent)}</p><p><strong>${totals.balls} balls · ${totals.drills} drills</strong></p><div class="dialog-actions"><a class="outline-button" href="https://github.com/shimuranmonk/nova-prime" target="_blank" rel="noopener noreferrer">View on GitHub</a><button type="button" data-diagnostics>Diagnostics</button></div><small>Copyright © 2026 Needful Things IT Services. All rights reserved. <a href="./THIRD_PARTY_NOTICES.md" target="_blank" rel="noopener noreferrer">Third-party notices</a>.</small>`;
  document.body.append(dialog); dialog.showModal();
  dialog.querySelector("[data-close]").onclick = () => dialog.close();
  dialog.querySelector("[data-diagnostics]").onclick = () => { dialog.close(); location.hash = "#capabilities"; void render("capabilities"); };
  dialog.addEventListener("close", () => dialog.remove());
}
async function openBallStatistics() {
  closeMenu(); const totals = await ballStatistics.totals();
  const dialog = document.createElement("dialog"); dialog.className = "drill-dialog";
  dialog.setAttribute("aria-label", "Update Ball Statistics");
  dialog.innerHTML = `<form><h2>Update Ball Statistics</h2><label>Starting Balls<input name="balls" type="number" min="0" step="1" required value="${totals.balls}"></label><label>Starting Drills<input name="drills" type="number" min="0" step="1" required value="${totals.drills}"></label><p>Continue from your Nova Plus totals. Completed finite robot sequences add to these totals. Interrupted, Time and continuous Music runs require manual correction; no individual-ball sensor is available.</p><p role="alert"></p><div class="dialog-actions"><button type="button" data-reset>Reset Ball Count</button><button type="button" data-cancel>Cancel</button><button type="submit" class="primary-button">Save</button></div></form>`;
  document.body.append(dialog); dialog.showModal();
  dialog.querySelector("[data-cancel]").onclick = () => dialog.close();
  dialog.querySelector("[data-reset]").onclick = async () => { try { await ballStatistics.resetBalls(); dialog.querySelector('[name="balls"]').value = 0; await refreshFooter(); } catch(error) { dialog.querySelector('[role="alert"]').textContent = error.message; } };
  dialog.querySelector("form").onsubmit = async (event) => { event.preventDefault(); try { const form = new FormData(event.currentTarget); await ballStatistics.set(Number(form.get("balls")), Number(form.get("drills"))); await refreshFooter(); dialog.close(); } catch(error) { dialog.querySelector('[role="alert"]').textContent = error.message; } };
  dialog.addEventListener("close", () => dialog.remove());
}

const REMOTE_SETTING_ID = "training-remote-button";
const storedRemoteBinding = (await store.get("settings", REMOTE_SETTING_ID).catch(() => null))?.binding;
let remoteBinding = typeof storedRemoteBinding?.key === "string" && typeof storedRemoteBinding?.code === "string"
  ? learnRemoteKey(storedRemoteBinding) : null;
let learningRemote = false;

function clearRemoteArm() {
  document.querySelectorAll('[data-remote-arm][aria-pressed="true"]').forEach((button) => {
    button.setAttribute("aria-pressed", "false");
  });
}

const remoteAllowed = () => activeRoute === "train" && document.visibilityState === "visible"
  && document.hasFocus() && !learningRemote && !menu.classList.contains("open")
  && !document.querySelector("dialog[open]");

const remotePress = createRemotePressHandler({
  snapshot: () => controller.snapshot(),
  allowed: remoteAllowed,
  start() {
    const form = document.querySelector("#session-form");
    const armed = form?.querySelector('[data-remote-arm][aria-pressed="true"]:not(:disabled)');
    if (!armed || !["reps", "time"].includes(uiState.mode)) return;
    clearRemoteArm();
    submitRemoteStart(form, armed.dataset.remoteArm === "immediate");
  },
  async command(command) {
    await executeSessionCommand(command);
    if (activeRoute === "train") await render("train");
  },
});

window.addEventListener("keydown", (event) => {
  if (!event.isTrusted || !remoteAllowed() || !matchesRemoteKey(event, remoteBinding)) return;
  if (event.target.closest?.("input, textarea, select, [contenteditable]:not([contenteditable=false])")) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (!event.repeat) remotePress.press();
}, true);

function disarmRemote() {
  clearRemoteArm();
  remotePress.clear();
}
window.addEventListener("blur", disarmRemote);
window.addEventListener("pagehide", disarmRemote);
document.addEventListener("visibilitychange", disarmRemote);
document.addEventListener("submit", clearRemoteArm, true);
document.addEventListener("click", (event) => {
  if (!event.target.closest?.("[data-remote-arm]")) clearRemoteArm();
}, true);

function openRemoteLearner() {
  closeMenu();
  disarmRemote();
  const dialog = document.createElement("dialog");
  dialog.className = "drill-dialog";
  dialog.setAttribute("aria-label", "Remote button");
  dialog.innerHTML = `<h2>Remote button</h2>
    <p>Pair a remote that sends keyboard keys. Choose Learn, then press its button. Browser volume buttons are unavailable.</p>
    <p>Arm remote start in Reps or Time setup. During training, press once to pause or resume, or twice quickly to stop.</p>
    <p role="status"></p><div class="dialog-actions">
      <button type="button" data-learn>Learn</button>
      <button type="button" data-disable>Turn off</button>
      <button type="button" data-cancel>Cancel</button>
      <button type="button" class="primary-button" data-save>Save</button>
    </div>`;
  let picked = remoteBinding;
  let saving = false;
  const status = dialog.querySelector('[role="status"]');
  const save = dialog.querySelector("[data-save]");
  const showBinding = () => {
    status.textContent = picked ? `Button: ${picked.key === " " ? "Space" : picked.key}` : "Remote is off.";
    save.disabled = !picked;
  };
  const capture = (event) => {
    if (!dialog.open || !event.isTrusted || event.key === "Escape" || event.key === "Tab") return;
    if (!learningRemote && !(event.repeat && matchesRemoteKey(event, picked))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat) return;
    const binding = learnRemoteKey(event);
    if (!binding) { status.textContent = "Choose another button."; return; }
    picked = binding;
    learningRemote = false;
    showBinding();
    save.focus();
  };
  const persist = async (binding) => {
    if (saving) return;
    saving = true;
    dialog.querySelectorAll("button").forEach((button) => { button.disabled = true; });
    learningRemote = false;
    try {
      if (binding) await store.put("settings", { id: REMOTE_SETTING_ID, binding });
      else await store.delete("settings", REMOTE_SETTING_ID);
      remoteBinding = binding;
    } catch {
      status.textContent = "Could not save the remote setting.";
      saving = false;
      dialog.querySelectorAll("button").forEach((button) => { button.disabled = false; });
      save.disabled = !picked;
      return;
    }
    dialog.close();
    await render(activeRoute);
  };
  dialog.querySelector("[data-learn]").onclick = () => {
    learningRemote = true;
    status.textContent = "Press the remote button.";
  };
  dialog.querySelector("[data-disable]").onclick = () => void persist(null);
  dialog.querySelector("[data-cancel]").onclick = () => dialog.close();
  save.onclick = () => { if (picked) void persist(picked); };
  dialog.addEventListener("cancel", (event) => { if (saving) event.preventDefault(); });
  dialog.addEventListener("close", () => {
    learningRemote = false;
    window.removeEventListener("keydown", capture, true);
    dialog.remove();
  });
  window.addEventListener("keydown", capture, true);
  document.body.append(dialog);
  showBinding();
  dialog.showModal();
}

function openMenu() {
  clearRemoteArm();
  remotePress.clear();
  menu.classList.add("open");
  menu.setAttribute("aria-hidden", "false");
  menu.removeAttribute("inert");
  menuToggle.setAttribute("aria-expanded", "true");
  menuScrim.hidden = false;
}

function closeMenu() {
  menu.classList.remove("open");
  menu.setAttribute("aria-hidden", "true");
  menu.setAttribute("inert", "");
  menuToggle.setAttribute("aria-expanded", "false");
  menuScrim.hidden = true;
}

async function refreshFooter() {
  const records = await store.getAll("sessionRecords");
  const cycles = records.reduce((total, record) => total + (Number(record.completedCycles) || 0), 0);
  const totals = await ballStatistics.totals();
  document.querySelector("#training-total").textContent = `${totals.balls} balls · ${totals.drills} drills`;
}

document.querySelector("#remote-button-menu").addEventListener("click", (event) => { event.preventDefault(); openRemoteLearner(); });
document.querySelector("#about-menu").addEventListener("click", (event) => { event.preventDefault(); void openAbout(); });
document.querySelector("#ball-statistics-menu").addEventListener("click", (event) => { event.preventDefault(); void openBallStatistics(); });
menuToggle.addEventListener("click", openMenu);
document.querySelector("#menu-close").addEventListener("click", closeMenu);
menuScrim.addEventListener("click", closeMenu);
const themeSelect = document.querySelector("#theme-select");
themeSelect.value = themeController.value;
themeSelect.addEventListener("change", () => themeController.set(themeSelect.value));
document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeMenu(); });
document.querySelector("#drill-dialog-close").addEventListener("click", () => drillDialog.close());
document.querySelector("#drill-cancel").addEventListener("click", () => drillDialog.close());
document.querySelector("#drill-edit-balls").addEventListener("click", async () => {
  const id = drillForm.elements.id.value;
  drillDialog.close();
  try {
    await drillEditor.open(id, uiState.level);
  } catch (error) {
    drillDialogResult.textContent = error.message;
    drillDialog.showModal();
  }
});
drillForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  drillDialogResult.textContent = "";
  try {
    const values = new FormData(drillForm);
    const input = { name: values.get("name"), group: values.get("group"), robotPosition: values.get("robotPosition") };
    const saved = values.get("id") ? await customDrillService.update(values.get("id"), input) : await customDrillService.create(input);
    uiState.group = saved.group;
    uiState.drillId = saved.id;
    uiState.customArrange = false;
    customMessage = values.get("id") ? "Drill changes saved." : "Custom drill created and selected.";
    drillDialog.close();
    await render("train");
  } catch (error) {
    drillDialogResult.textContent = error.message;
  }
});
document.querySelector("#drill-duplicate").addEventListener("click", async () => {
  try {
    const copy = await customDrillService.duplicate(drillForm.elements.id.value);
    uiState.group = copy.group;
    uiState.drillId = copy.id;
    customMessage = "Drill duplicated and selected.";
    drillDialog.close();
    await render("train");
  } catch (error) {
    drillDialogResult.textContent = error.message;
  }
});
async function downloadCustomDrill(id) {
  const payload = await customDrillService.export([id]);
  const name = payload.drills[0]?.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "custom-drill";
  downloadJson(payload, `nova-prime-${name}.json`);
}

document.querySelector("#drill-export-one").addEventListener("click", async () => {
  try {
    await downloadCustomDrill(drillForm.elements.id.value);
    drillDialogResult.textContent = "Drill exported.";
  } catch (error) {
    drillDialogResult.textContent = error.message;
  }
});
async function finishDrillDeletion(id) {
  if (uiState.drillId === id) uiState.drillId = BUILTIN_DRILLS[0].id;
  customMessage = "Custom drill deleted.";
  await render("train");
}

async function confirmDrillDeletion(id, button, fromDialog = false) {
  const drill = customCache.find((entry) => entry.id === id);
  if (!drill || !await confirmAction(`Delete “${drill.name}”? This cannot be undone.`, { title: "Delete drill", confirmLabel: "Delete", danger: true })) return;
  button.disabled = true;
  try {
    await customDrillService.delete(id);
  } catch (error) {
    button.disabled = false;
    if (fromDialog) drillDialogResult.textContent = error.message;
    else {
      customMessage = `Could not delete drill: ${error.message}`;
      await render("train");
    }
    return;
  }
  button.disabled = false;
  if (fromDialog) drillDialog.close();
  await finishDrillDeletion(id);
}

document.querySelector("#drill-delete").addEventListener("click", (event) => {
  void confirmDrillDeletion(drillForm.elements.id.value, event.currentTarget, true);
});

appReady = true;
createRouter({ onRoute: (route) => void render(route) }).start();
document.querySelector("#build-version").textContent = `v${document.querySelector('meta[name="nova-prime-version"]')?.content ?? "development"}`;
await refreshFooter();

observeSessionView(controller, {
  render: () => render("train"),
  isVisible: () => appReady && activeRoute === "train",
});

controller.subscribe(({ state, spec }) => {
  if (state !== SESSION_STATES.COMPLETED) return;
  queueMicrotask(async () => {
    if (controller.state !== SESSION_STATES.COMPLETED || controller.snapshot().spec !== spec) return;
    await executeSessionCommand("reset");
    if (activeRoute === "train") void render("train");
  });
});

setInterval(() => {
  if ([SESSION_STATES.COUNTDOWN, SESSION_STATES.RUNNING].includes(controller.state)) {
    controller.tick(1);
    if (controller.snapshot().spec?.mode === "msync" && musicSnapshot?.state === "playing") msyncSimulator.advance((musicSnapshot.currentTime ?? 0) * 1000);
    if (activeRoute === "train") void render("train");
  }
}, 1000);

globalThis.NOVA_PRIME_FOUNDATION = Object.freeze({ capabilities, featureFlags: FEATURE_FLAGS, storage: store.kind });

// Expose application services only to the reviewed live-control adapter.
if (globalThis.NOVA_PRIME_FULL_TEST_BUILD === true || FEATURE_FLAGS.robot) {
  globalThis.NOVA_PRIME_LIVE_BRIDGE = Object.freeze({
    uiState,
    controller,
    audioPlayer,
    musicLibrary,
    msyncService,
    msyncSimulator,
    getTrackCache: () => [...trackCache],
    getMsyncCache: () => [...msyncCache],
    resolveDrill,
    programForDrill,
    randomOrderFor,
    render,
    createSessionSpec,
    refreshFooter,
    recordCompletedBalls: async (balls) => { await ballStatistics.completed(balls); await refreshFooter(); },
    getBuiltinPreferences: () => ({ ...builtinPreferences }),
    getCustomDrills: () => [...customCache],
  });
  globalThis.dispatchEvent(new CustomEvent("nova-prime-live-ready"));
  if (FEATURE_FLAGS.robot && globalThis.NOVA_PRIME_FULL_TEST_BUILD !== true) {
    const { mountLiveRobotControls } = await import("./live-robot-runtime.js");
    mountLiveRobotControls(globalThis.NOVA_PRIME_LIVE_BRIDGE, { testOnly: false });
  }
}
