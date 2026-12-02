# Nova Prime project handover

## Manual Calibration V2

The feature branch starts at GitHub main checkpoint 2222a0a. It carries forward the disabled Auto Calibration choice from the existing feature/vision-calibration-ui branch while retaining the single adaptive planner and single-ball executor. The baseline authorized beta flags and physical-release status are unchanged. No robot was used in development.

The player-half grid is viewed from the player's end. Zones 1–8 touch the net, and zones 57–64 touch the player's end line. The rows run from y=137 cm down to y=0 cm and the columns run from x=−76.25 cm to x=+76.25 cm. Quadrants 1–4 are upper-left, upper-right, lower-left and lower-right. A quadrant selection records its center rounded to 0.01 cm. Manual coordinates retain the entered precision, update the marker and zone, and reject values outside the table. Edge keeps y=0 and asks for the observed lateral X. Each landing records zone, quadrant, source and whether the second bounce was on the player half (yes, no or unknown).

The tablet follow-up reduces side margins in landscape setup and uses the available dialog height to enlarge the 8×8 landing grid. The grid is on the right, with shot parameters in two rows and landing controls on the left. Browser checks confirmed the observation screen fits without scrolling at 960 × 600 and 1280 × 800. Phone behavior is unchanged.

### Robot position calibration

The wizard defaults to Middle (position 8), centred and straight ahead. Viewed from the receiving end, Left is position 9 and Right is position 7. The reference image establishes this numbering. It does not specify offset or neutral aim. The maintainer approved the existing preview geometry as the working setup for both sides: 60 cm off the centre line, flush with the far end line, with the robot aimed at the point where the centre line meets the receiving end line. Use the same placement during calibration and training.

The setup chooser selects the geometry for planning, prediction and fitting. Left and Right save separate profiles under the side model identifier and cannot overwrite a Middle profile. The Calibration page position selector chooses which saved profile to check or restore. The Visual Ball Editor applies a fitted side profile only to the matching position. Middle retains its existing geometry, fitting logic and stored model identifier.

Verification for the side change: all 258 Node tests passed, including exact Middle profile and prediction comparisons after both side profiles were saved. All 10 focused Chrome browser checks and the 79-file build verifier passed. The first physical follow-up is to verify positions 7, 8 and 9 against the [supervised run sheet](PHYSICAL_TEST_RUN.md#manual-calibration-v2-robot-positions). No physical results have been collected for this change.

Each completed configuration contributes three separate observations. The adaptive planner transitions once using a strict outcome majority and the arithmetic mean of observed landings when landings have a majority. Inconclusive outcomes use the planner's unknown-evidence transition and do not set an artificial net or long limit. All known readings from a complete batch contribute one-third weight each to the least-squares fit, including second-bounce and directional-wide evidence. The residuals are scaled by the square root of sample weight. Not seen contributes zero fit weight. Review reports raw outcome counts and RMS landing spread around the mean when two or more balls land. A batch of three supports these descriptive measures only. Standard or Complete requires a measured landing in at least three complete configurations before fitting. Skip records the objective and keeps any already-saved observations from its interrupted batch out of the fit. Undo restores the last individual observation or skip, including the prior planner state when the action advanced it. Individual saves hold measurements in the active wizard and the review commits the profile.

Quick Check aims all presets from the same saved physics model before firing and uses the existing three presets for legacy offset profiles. It respects the serve choice saved by V2. Saving verification keeps the model and stores the raw results. Opt-in refinement fits completed batches with the existing physics model as its prior and carries the previous profile snapshot in the same local write. The snapshot travels with export/import and can be restored from Calibration settings. The additive version-1 format preserves legacy observations, including generic Wide.

Reviewed a local Downloads copy of Nova Trainer3.html reporting version 0.1.0-beta.11 (SHA-256 DFB4E0C238596CF9BD8A9CAD8D51CE889B0BEF4EC23559F13E81FEB38691BDDF). The ChatGPT Library copy could not be independently compared. Trainer records whether the second bounce stays on the table, uses a predicted lateral coordinate for Edge, skips the objective without creating a miss, and explicitly saves refinement after Quick Check. Prime requires an observed edge X, captures second bounce per ball, and makes verification the Quick Check default.

All 257 Node tests and eight focused Chrome browser checks passed. Screenshots were reviewed at 390 × 760 portrait and 960 × 600 landscape with Tablet Mode on. A broader Chrome run had 41 passes, three layout-specific skips, and two standalone installability failures with Chrome reporting in-incognito. The 79-file build verifier passed. Physical A55 and tablet use and supervised robot calibration remain pending.

## Tablet placement readout

The maintainer confirmed that placement works on .30 and reported that Aim unreachable appeared repeatedly. The tablet footer now reports an in-table bounce outside the existing 15 cm tolerance as a distance from the aim. A predicted miss uses its specific flight badge, such as Long or Net. The .26 placement logic and fixed tank are retained. The maintainer also confirmed the compact layout fits on the Galaxy Tab A. The final .31 footer awaits device confirmation.

All 251 Node tests and 35 applicable Chromium tests passed on source checkpoint `3d1cb43`. The 78-file production bundle and Android ZIP verified. Chromium covered phone at 390 × 844 and tablet through 960 × 600, tap-and-drag placement, the cleaned-up Scatter range, and the updated placement readout.

- Archive `nova-prime-0.19.4-mission-1-tablet.31-release.zip`
- SHA-256 `6845C9D38509A2C6240D821AD67902D60A6D975F3007005E5B9AEE3828F28FB6`
- Check the footer on the [physical Galaxy Tab A](PHYSICAL_TEST_RUN.md#galaxy-tab-a-visual-ball-editor-check). Standalone installation, physical robot verification (#1b), Calibration and MSYNC remain pending.

## Restore tablet .26 placement

Candidate `0.19.4-mission-1-tablet.30` restores tablet placement from the maintainer's known-good .26 revision `39651ee`. The placement renderer and input handlers match .26, along with the fixed tank and dashed placement guide. The later Ball Parameters layout, equal-length tracks, Reps row, and Scatter range labels are retained.

All 251 Node tests passed. Chromium checked center tap, drag, the fixed tank, short tablet layouts, and the phone regression. The production build and 78-file ZIP passed verification.

- Archive `nova-prime-0.19.4-mission-1-tablet.30-release.zip`
- SHA-256 `0021B96BE55B850286F2F29A4C16FF1C358C47FFA6718AD30700666D4C83D452`
- Check the same drill on the [physical Galaxy Tab A](PHYSICAL_TEST_RUN.md#galaxy-tab-a-visual-ball-editor-check). The existing release gates remain open.

## Tablet guide for unreachable aims

Candidate `0.19.4-mission-1-tablet.29` builds on .28 at `35bd901`. The maintainer confirmed that the Ball Parameters panel fits on the Galaxy Tab A and reported that the dashed tank-to-target line disappeared when the editor showed Aim unreachable.

A lighter dashed line now connects the actual tank center to the requested spot when the model has no valid landing. The estimator still reports its existing warning and the barrel rests straight ahead for a miss. When the model estimates a valid landing, the line and barrel still point at the estimated ball marker.

All 251 Node tests passed. Chromium verified the fit, phone regression, and line endpoints for estimated and unreachable placements. The production build and 78-file ZIP passed verification.

- Archive `nova-prime-0.19.4-mission-1-tablet.29-release.zip`
- SHA-256 `F2F73BEE9D376C10D851B162B57B35EBF7966B209A3C662605D0BEFB91DA9BED`
- Verify the guide during placement on the [physical Galaxy Tab A](PHYSICAL_TEST_RUN.md#galaxy-tab-a-visual-ball-editor-check). Existing physical release gates remain open.

## Tablet editor refinements

Candidate `0.19.4-mission-1-tablet.28` builds on `.27` at `e4b34dc`. The maintainer confirmed that .27 fits on the Galaxy Tab A and reported a tank alignment issue. Reps now sits below BPM with the same track length as the other sliders. Scatter shows the last selectable half step. For example, Drop 7.9 gives the Scatter slider a displayed range of 0–2.

The tablet flight line starts at the tank center and ends at the selected ball marker at the estimated landing. The requested position retains its own crosshair and guides. A miss hides the estimated flight line and resets the tank to straight ahead.

All 251 Node tests and 35 applicable Chromium tests passed. Chromium verified fit at 1280 x 800, 1280 x 680, 1280 x 600, and 960 x 600, plus the 390 x 844 phone regression. The production build and 78-file ZIP passed verification.

- Archive `nova-prime-0.19.4-mission-1-tablet.28-release.zip`
- SHA-256 `D891F032F2A0D2D8EA8921D93402F14FAD856AF3B25228446D0255A5410C498A`
- Verify the revised alignment and compact layout on the [physical Galaxy Tab A](PHYSICAL_TEST_RUN.md#galaxy-tab-a-visual-ball-editor-check). The existing physical release gates remain open.

## Galaxy Tab A editor feedback

Candidate `0.19.4-mission-1-tablet.27` starts from GitHub main `39651ee` on local branch `fix/tablet-parameters-aim`. In tablet Ball Parameters, the labels sit beside their tracks and the range inputs retain their touch heights. Active, Serve, Test, and Delete fit below the sliders. Add variant stays in the tray. The tablet tank keeps its size and origin and rotates toward the estimated player-side landing in the rendered table. It faces straight ahead for misses. The editor updates aim when selection, placement, parameters, or table size change.

On December 1, 2026, all 251 Node tests passed. The build verifier and Android ZIP integrity check passed for 78 files. All 35 applicable Chromium tests passed. The suite checked the 390 × 844 phone layout and tablet control fit at 1280 × 800, 1280 × 680, 1280 × 600, and 960 × 600. The smaller sizes simulate reduced browser and system viewports. Browser tests also verified left, center, and right estimates, aim updates after placement and slider edits, a resize, and a neutral marker for an invalid landing. The supplied screenshot shows the control row and gives no usable viewport dimensions.

- Archive `nova-prime-0.19.4-mission-1-tablet.27-release.zip`
- SHA-256 `F0060B779A4AF9A201D76998FD201FEA9DAA73B03BCB6AE339944B289D9DD692`
- Confirm the [Galaxy Tab A editor checks](PHYSICAL_TEST_RUN.md#galaxy-tab-a-visual-ball-editor-check) at the existing local origin. Standalone installation, architecture #1b, Calibration, and MSYNC physical checks remain open.

## Standalone Android installation

Build `0.19.4-mission-1-tablet.26` packages a relative web app manifest and 192/512 px launcher icons. It requests standalone display from the existing URL. Local-server operation and storage remain tied to that origin. See the [Android guide](ANDROID_INSTALL.md#install-as-an-app-in-chrome). Actual installation and address-bar behavior on Galaxy Tab A remain open.

The candidate was built from the tested standalone branch `ecf992a` on main baseline `66a5e33`. All 251 Node tests and 33 Chromium tests passed, including Chrome’s manifest installability checks. The 78-file ZIP passed integrity checks.

- Archive `nova-prime-0.19.4-mission-1-tablet.26-release.zip`
- SHA-256 `26CD4E23A203789495788523E3A05554DC37922B31C00E2CE688D0FABBF6B1B7`
- Before release, confirm the installation checklist in the [physical test run sheet](PHYSICAL_TEST_RUN.md#standalone-installation-release-check).

## Tablet editor build .25

Build `0.19.4-mission-1-tablet.25` includes the repositioned placement readout, player-side grid, editable sliders, side-by-side BPM and Reps, and touch drag reordering. The tank marker matches the tablet toolbar buttons at 48 × 48 CSS pixels at 1280 × 800. Middle remains available while the side-position buttons are disabled.

The Android archive is `nova-prime-0.19.4-mission-1-tablet.25-release.zip`. Chromium verified the tablet layout and the build verifier checked the production bundle. Physical tablet and robot checks remain open.

## Control tooltips and drill actions

Build `0.19.4-mission-1-tablet.24` adds shared tooltips to buttons, icon controls, and links in both layouts. Hover or use keyboard focus to read the hint. Touch taps and long presses retain their actions. The drill actions dialog uses the active Light, Dark, Court, or Auto palette. The Android archive is `nova-prime-0.19.4-mission-1-tablet.24-release.zip`.

## Tablet ball tray and table layout

Build `0.19.4-mission-1-tablet.23` integrates the tablet editor changes from `0682d63` onto main baseline `b994e15`. The landscape editor shows the yellow path origin, right-side Y ruler, spaced Height control, and left-side robot controls. The ball tray supports touch dragging and keeps variants together when a step moves. See the [editor guide](INTERACTIVE_EDITOR.md#tablet-mode).

The 1280 × 800 Chromium check verified table alignment and simulated touch reordering. The physical Galaxy Tab A check remains open. The Android archive is `nova-prime-0.19.4-mission-1-tablet.23-release.zip`.

## Training Mode setup typography

Build `0.19.4-mission-1-tablet.22` applies the former Session Setup heading typography to Intensity. Reps Count and Time Duration are larger. The connection indicator remains visible, and Pause uses the same availability rules as before. The Android ZIP includes the centered Voice commands dialog.

## Voice commands dialog

- Build `0.19.4-mission-1-tablet.21` centers the themed Voice commands dialog in the viewport. Its controls and status stay visible while the user listens. Closing cancels a current listen. A recognized Start still requires touch confirmation in Training Mode.
- The Android archive is `nova-prime-0.19.4-mission-1-tablet.21-release.zip`. Use the [physical test run sheet](PHYSICAL_TEST_RUN.md) for actual device and robot results.

## Ball picker mode confirmation

- Build `0.19.4-mission-1-tablet.20` adds a themed confirmation message when the Reps or Time switch changes between Plus and Trainer. OK dismisses the message and returns focus to the switch. The selection rules and MSYNC behavior are unchanged.
- Android archive `nova-prime-0.19.4-mission-1-tablet.20-release.zip` includes the popup and the #1a completion fix. Physical testing remains #1b.

## Live session verification

- **#1a** Main integrates verified change `32fa89e` onto baseline `a72e0d6` as build `0.19.4-mission-1-tablet.19`. The verified Android archive is `nova-prime-0.19.4-mission-1-tablet.19-release.zip`. Simulated Bluetooth drives the production live runtime. Early DONE waits for a successful initial drill write. Duplicate signals while the write is pending count once. Signals during Pause and an unaccepted Resume write are ignored. All 14 Chromium checks and 251 Node tests passed, and the production build verified. The firmware protocol is unchanged.
- **#1b** The maintainer will observe the robot during one week of normal use. Record build, device, mode, observed behavior, and diagnostics as available. Stop, Pause/Resume, backgrounding and MSYNC timing remain physical checks. DONE has no command ID, so a late signal after a successful Resume write remains indistinguishable from a fresh one.

## Browser regression CI

- Architecture item #2 adds a separate Chromium job to the existing GitHub Actions workflow. It runs on pull requests and the workflow's existing branch filters. Failed browser runs retain screenshots and traces.
- The suite runs at 390 × 844 and 1280 × 800. It checks editor slider names, backup preview and cancellation, dialog colors in Light, Dark, Court and Auto, and reuses the Training Mode playlist, selection, scroll and focus checks.
- Local verification passed all 11 Chromium checks, 251 Node tests and the 74-file production bundle verifier. Run with `npm ci`, `npx playwright install --only-shell chromium`, and `npm run test:browser`. The suite uses isolated browser contexts and a loopback server. Browser fixtures stay outside the release package.
- The maintainer plans a week of normal robot use. This browser suite gives no evidence about Bluetooth timing, physical placement, or behavior during real sessions. The physical run sheet remains the record for those results.

## Training source management review

- Architecture item #4 integrates reviewed branch commit `a033b71` onto main baseline `dc59442`. `src/app/music-management.js` renders and binds the Music library and defines the tablet audio and playlist actions. The application shell owns routing, source selection, and the existing shared refresh. A successful tablet source edit returns keyboard focus to the action button when it remains available.
- Chromium first checked the main baseline, then verified the candidate at 390 × 844 and 1280 × 800. Checks cover playlist rename, retained selection, mutually exclusive track and playlist highlights, drill-list scroll, and focus after save or cancel. All 251 Node tests, the build verifier, and the 74-file Android ZIP passed.
- To rerun the focused browser checks, start `python -m http.server 18632 --bind 127.0.0.1` from the repository root on a **fresh local port**, then open `/test/browser/training-sources.html` and check for PASS. The fixture uses local test data and ships outside the production bundle. The maintainer reports that initial tests show architecture items #3 and #4 working. The broader browser CI suite and physical testing remain open.

## MSYNC built-in drill references

Training Mode continues to use local edits. MSYNC built-in references continue to resolve from the original catalog. The built-in drill actions dialog and both MSYNC attachment entry points explain this behavior and point to Inline and My Drills for edited settings. A regression test saves an edited built-in program and verifies both resolutions and Inline export. The verified change from `e377ad9` is integrated into GitHub main. All 251 tests passed and the Android ZIP verified. The agreed dashboard extraction is recorded above under item #4.

## P1 and P2 integration · 2026-11-30

- **Source and package** The reviewed source candidate is `c64150e` with both P1 and P2 applied. It is integrated onto GitHub main baseline `c769750`. The tested ZIP is `nova-prime-0.19.4-mission-1-tablet.18-release.zip`.
- **Android** The maintainer reports that tests appeared all green. The specific device, browser and checklist results were not recorded. Physical robot, Calibration and MSYNC acceptance remain open in the [verification run sheet](PHYSICAL_TEST_RUN.md).
- **Local evidence** 250 automated tests passed, the production build and 73-file ZIP verified, and Chromium checks covered restore, concurrent writes, live form limits and slider accessibility.

## P2 audio and accessibility · 2026-11-30

- Audio metadata loading times out after 15 seconds per file. Success, errors and timeouts release the temporary URL and reset the media element. Deleting an audio track removes its MSYNC attachment in the same transaction and remains blocked while playlists reference the track.
- The Visual Ball Editor uses explicit labels for Speed, Spin, Drop, BPM, Reps, Height and Scatter. Current values remain separate from slider names.
- All 250 tests passed and the 73-file Android ZIP verified. Chromium verified native slider labels in the phone and tablet editor and exposed those names in the tablet accessibility tree. See the integration entry above for the Android report and remaining physical checks.

## P1 engineering handover · 2026-11-30

- **Restore** Choose a backup in Data, review the validated record counts, then confirm replacement. Restore and the pre-restore snapshot commit together. **Export pre-restore copy** downloads the snapshot from the most recent successful restore. The database name and backup format version retain compatibility.
- **Transactions** Drill writes, migrations, statistics, and music/MSYNC changes read the latest stored values within the same transaction as their writes. Backup export reads all included collections from a consistent snapshot.
- **Live training** Both Reps and Time enforce an integer amount from 1 to 255. The live Pause field appears when the selected drill, level and Trainer settings use separate repetition packets. The production and test profiles retain their existing robot preflight.
- **Placement** Zero Speed and Height are valid offset-model inputs. Corrected landings outside the player side are classified as misses. Phone and tablet editors show unreachable aims and the estimated miss distance where available.
- **Verification** All 247 tests passed, and the 73-file Android ZIP built and verified. Chromium confirmed that two IndexedDB connections preserve concurrent writes, failed transactions roll back, restore supports preview and cancellation, confirmation saves a recovery copy, and live batched setup limits the amount and hides Pause. Physical tablet, calibration and robot acceptance remain open.

## Tablet Mode beta handover · 2026-11-30

- **Source checkpoint**. The .17 code checkpoint is `7dcb2f9` on local `feat/mission-1-tablet-editor`. The reviewed GitHub main baseline is `d6c963d` (.16). Existing worktrees and browser-profile directories were preserved.
- **Training Mode**. Session Setup and the drill library are on the left. Tracks, playlists, and validated MSYNC are on the right. Each list shows up to three rows, with up to two drill cards per row at the 1280 × 800 reference size. Overflow scrolls inside the list, and scroll position survives selection redraws. Tabs, headings, and management controls stay outside the list viewport. The landscape dashboard stays fixed, with compact or stacked layouts where screen dimensions require it. An empty playlist remains editable and is unavailable for playback.
- **Visual Ball Editor**. The tablet workspace is tuned for the Galaxy Tab A 1280 × 800 browser viewport. New drills start as drafts, and Save Program As creates a separate drill. Built-in program edits remain local and Restore clears all built-in edits and order preferences. Built-in MSYNC references continue using catalog programs. See the [editor guide](INTERACTIVE_EDITOR.md) and [custom drills](CUSTOM_DRILLS.md).
- **Appearance**. Confirmation dialogs and clipboard fallback follow Light, Dark, Court, or Auto like other in-app dialogs. System file pickers retain device appearance. Live and physical-test preflight requirements still apply.
- **Verified locally**. All 241 automated tests passed. Browser emulation at 1280 × 800 verified the three-row limit in both drill tabs and all three source lists, independent scrolling, fixed dashboard height across Reps, Time, Music and MSYNC, and retained scroll position on selection. A 960 × 600 check verified the fixed dashboard and a 390 × 844 check confirmed the default phone layout. The .16 browser checks for local editing and dialog themes remain recorded in Git history. The .17 build/module graph and ZIP integrity checks passed for all 73 files.
- **Recover the candidate**. Obtain `nova-prime-0.19.4-mission-1-tablet.17-release.zip` from the local tablet worktree, or rebuild from the matching .17 GitHub main revision using `npm run build`, `npm run verify`, and `npm run package:release -- 0.19.4-mission-1-tablet.17`. Local ZIP SHA-256 is `EE762E2726686ADF5CB7C7BD65EE55E1C1382E59322BE34FFA2A559ACEE27C6D`.
- **Resume**. Install at the existing loopback origin using the [Android guide](ANDROID_INSTALL.md). Verify swiping and tapping overflowing lists on the real device and record the device, browser, build, and results in the [run sheet](PHYSICAL_TEST_RUN.md). Hosted deployment, physical tablet touch, Calibration, and live MSYNC verification remain pending. No robot was operated during this work.

## Trainer parity branch · 2026-11-28

Branch `fix/trainer-repetition-parity` starts from main at `2ac9ad8`. It reuses the selection rules verified against the supplied Trainer reference below. The Reps and Time toggle beside Voice defaults to Plus. Selecting Trainer enables per-repetition draws for order, variants, and Scatter. Deterministic drills retain batching and Serve-only positions stay fixed. The shared executor, MSYNC coordinator and format, storage schema, robot flags, and physical release gate retain their existing behavior. See [custom drills](CUSTOM_DRILLS.md) and [robot verification](ROBOT.md).

The seeded ten-ball simulation covers five repetitions in both modes. Physical Bluetooth timing, late completion signals around Pause and Resume, and the existing Calibration and MSYNC checks remain pending.

## Layout handover · 2026-11-27

### Source and artifacts

| Item | Verified state |
| --- | --- |
| Parsed reference | User-supplied `Downloads/Nova Trainer3.html` at SHA-256 `DFB4E0C238596CF9BD8A9CAD8D51CE889B0BEF4EC23559F13E81FEB38691BDDF` |
| Editor and remote foundation | [PR #41](https://github.com/shimuranmonk/nova-prime/pull/41), merged at `de1021c` |
| Final Android layout | [PR #42](https://github.com/shimuranmonk/nova-prime/pull/42), merged at `61c239d`; [CI run 171](https://github.com/shimuranmonk/nova-prime/actions/runs/46014453354) passed |
| Local Android candidate | Workspace `artifacts/nova-prime-0.19.4-editor-layout-test.9-release.zip`, SHA-256 `925D695739E097833413C59020AA6CF20B86678B229843619E4360EE20F40F71` |
| Branch recovery | Workspace `artifacts/nova-prime-branches-before-cleanup-2026-11-27.bundle`; verified complete history for all 24 original branch tips. Pre-merge main at `de1021c` is also backed by `backup/main-before-editor-layout-2026-11-27` |

### Implemented scope and limits

- The editor shares a single drill draft and selection across Placement and Parameters. Numbered markers and variants remain selectable, the player-side table rulers show centimeter ticks, and a serve-only first-bounce marker follows the preview. Placement and Parameters have distinct save controls. This Ball and All Balls use the existing program data. See [editor behavior](INTERACTIVE_EDITOR.md) and [custom drills](CUSTOM_DRILLS.md).
- The dashboard uses connected tabs, compact cards, green/yellow/red intensity levels, and confirmed deletion from My Drills. Basic and Mixed use two cards per row. Multi retains its responsive grid. Existing backup formats and stored drill identities are compatible.
- Browser keyboard events implement the [remote learner](REMOTE_BUTTON.md). Live remote starts require one-time arming in Reps or Time. Manual starts keep the countdown and Music/MSYNC retain their existing timing. No automatic dashboard return was added on normal completion.
- In Layout Test .9, Prime selected variants and Scatter at robot-packet construction. The Trainer parity branch above updates live Reps and Time.

### Resume and verification

The .9 build passed 223 Node tests, production build verification, and local ZIP integrity verification. The browser UI and live robot were outside this increment's verification. The user approved the connected-tab visual direction before the final .9 changes. The final Android appearance, remote hardware behavior, Calibration, and MSYNC physical checks remain pending. The previous full-gate assertion is superseded by the current [run sheet](PHYSICAL_TEST_RUN.md). Hosted deployment and GitHub release asset publication were outside the verified work.

The remote cleanup target is exactly `main`, `fix/android-editor-layout`, and `fix/msync-session-controls`. The other 21 branches were archived locally and were still present after the failed authenticated-write attempt. Resume by obtaining GitHub write access, checking current tips against the archive, deleting the archived branches with guarded references, then verifying the keep set remotely. Preserve unrelated local worktrees.

## Historical handovers

## Update - 2026-11-22: MSYNC session controls

Version `0.19.4-msync-controls.0`, branch `fix/msync-session-controls`, starts from main `d532a5c`. User confirms v0.19.3 MSYNC executes and plays, but session Pause/Stop controls do not respond: controls verification FAIL, not a complete MSYNC hardware pass. Frequent audio/MSYNC renders replaced the complete session subtree, detaching buttons during pointer interaction. Focused screen updates now preserve the control row, buttons, handlers and ancestors while updating readouts and disabled states; countdown cancellation is also retained. No transport/protocol, IndexedDB or robot flag changes.

212 automated tests passed, plus six real browser DOM regression checks (held Stop across 50 readout refreshes, exactly one command, paused/terminal disabled states, countdown identity, transition rebinding). Full production bootstrap with real matching MP3 and simulated Bluetooth verified Pause, held Resume, held Stop during the active INLINE cue, return to setup and countdown cancellation, with no console warnings/errors. Existing coordinator tests verify no later cues after Stop. The browser fixture overlay was moved away from session controls; earlier fixture overlay could intercept clicks and must not be used as evidence of user-button behavior. Test-only fixtures are excluded from the 68-file verified deployment. No physical robot operated. Android MSYNC Pause/Resume/Stop and Calibration remain PENDING. Motor-power/sleep behavior remains physically unverified.

Automatic dashboard return on normal completion remains out of scope; manual Stop already returns to setup. Preserve original dirty worktrees. Package `nova-prime-0.19.4-msync-controls.0-release.zip` has index.html at root, licenses and notices. Back up main before merging the verified correction.

## Update — 2026-11-22 · browser audio startup correction

Version `0.19.3-audio-timers.0`, branch `fix/browser-audio-timers`, starts from main `d23389e`. Hosted v0.19.2 MSYNC stayed at 0:00/COUNTDOWN for more than 10 seconds without sound. Reproduced with the matching supplied MP3 in the full production browser bootstrap: native timer functions were called with AudioPlayer as receiver, causing Illegal invocation in watchdog cancellation and again in error cleanup. Bind both timer callbacks to globalThis. Keep the five-second watchdog and Stop protections.

Live MSYNC now becomes RUNNING only after confirmed audio playback; pending startup shows STARTING AUDIO and remains cancellable. 212 automated tests pass, including browser-style receiver enforcement and delayed/zero-countdown lifecycle cases. The 67-file production verifier passes. Real browser playback with the matching MP3 and an isolated startup timeline advanced through its INLINE cue and completed at STOP; blocked and indefinitely pending playback reached ERROR with Done usable, and a subsequent normal run completed. No console warnings/errors. Bluetooth was simulated; no hardware operated. The original full EOT timeline still needs physical retesting. Test-only audio failure controls are excluded from production.

User reports the v0.19.2 three-ball retest fired three balls and Done returned from the completed screen; later idle Bluetooth disconnect was acceptable. Automatic return to the Training dashboard remains a discussion item, not implemented here. IndexedDB schema, stored IDs, robot feature flags and partial physical gate status remain unchanged. Calibration/MSYNC hardware verification remains PENDING; this fix is software evidence only. Preserve the original dirty worktree.

## Update — 2026-11-21 · three-ball completion correction

Version `0.19.2-session-completion.0`, branch `fix/session-completion-refresh`, starts from main `504df78`. Android checkpoint 4 reported three Push FH balls fired, but screen stayed RUNNING at 3/3 with Done disabled. Pause caused a refresh, after which Done exited; disconnect happened later (duration unmeasured). Checkpoints 1–3 on v0.19.1 passed; checkpoint 4 remains FAIL until retested.

Reproduced defects: terminal state changes stopped the clock before a final render, estimated-duration admission discarded early valid DONE, and statistics persistence was awaited before controller completion. The correction observes terminal state/history-warning changes, bypasses library I/O for focused session rendering, rejects stale overlapping renders, accepts DONE based on active command phase rather than elapsed estimates, and completes after Stop before asynchronous statistics saving. History-write failures are caught and shown as storage warnings. Live repetition progress is labeled Estimated until completion. Notifications during Pause/Stop/unaccepted writes remain excluded; the firmware marker has no established per-run sequence ID, so delayed post-resume markers remain a physical verification limitation.

209 automated tests passed; the 67-file build/module verification passed. Full production bootstrap/browser screen was exercised with a loopback-only simulated Bluetooth entry: three-ball Push FH reached COMPLETED with Done enabled automatically, Done returned to setup, and both rejected and indefinitely pending statistics writes preserved completion/Done. No console errors or physical robot commands. Test fixture files stay outside the shipped bundle. IndexedDB schema and robot feature flags are unchanged. Physical checkpoint 4 and other hardware checks remain pending.


## Update — 2026-11-21 · isolated robot idle/safety fixes

Branch `fix/robot-idle-safety`, candidate version `0.19.1-robot-safety.0`, started from main `09abc2e`. Original uncommitted worktree preserved in `work/nova-prime`; this branch uses `work/nova-prime-robot-safety`. Main/Pages and robot feature flags are unchanged.

Priority fixes were committed first: pending startup cancellation, Music error Stop, five-second audio progress/loading/resume watchdog, transport generation invalidation, blocked overlapping Start/Stop, and Pause acknowledgement filtering. Follow-up protections add initial Stop on connection, two-minute idle/paused Stop-then-disconnect, completion deadlines, explicit MSYNC ONCE Stop, fail-closed missing MSYNC completion/Stop acknowledgement, error-state lifecycle Stop and visible Stop failure feedback/disconnect.

203 automated tests pass, including 30 runtime safety scenarios plus transport/executor/lifecycle regressions. Test fixture uses actual production runtime, protocol, executor, transport and AudioPlayer with fake DOM/Bluetooth/audio and virtual time; production bootstrap audio reactions are represented in the fixture. This is software evidence, not motor-current/temperature or firmware-sleep verification. See [ROBOT_IDLE_SAFETY.md](ROBOT_IDLE_SAFETY.md) for behavior, limits and retest matrix. No physical robot operated. Hardware warmth/battery cause remains unconfirmed. Keep this candidate on its branch pending review and hardware verification; do not merge automatically.


## Update — 2026-11-21 · Nova Plus MSYNC parity candidate

Version `0.19.0-msync-parity.0` adapts the user-supplied Nova Plus PROD8 session controller and robot adapter. It retains the original audio-clock polling, countdown/pre-roll, lead timing, repeating 100-cycle batches versus ONCE, REST restart, IDLE, flavors, variants/random/scatter, and Stop-before-replacement semantics. Prime's executor remains the only transport writer. Stop/background/disconnect cancel the coordinator; late awaited audio starts/resumes cannot revive stopped sessions. Concurrent starts are rejected while preparation is pending.

Attachment warnings require acknowledgement, and launch revalidation recomputes the stored audio SHA-256. Existing IndexedDB stores and custom IDs remain unchanged. The MSYNC activity view shows current/next cues and a bounded event log in setup and training; each Music track has Copy Audio Hash with manual clipboard fallback.

Browser smoke checks passed for startup, activity display, track import/hash action, warning acknowledgement and timeline attachment; no browser console errors were observed. The 66-file bundle and ZIP integrity checks passed. 165 automated tests passed, including the original Nova Plus controller/adapter cases and Prime integration regressions for REST, repeats, more than 100 events, audio failure, countdown cancellation and late resume. No robot was operated during development. Physical MSYNC and Calibration remain PENDING; the existing authorized live beta flag is unchanged. Continuous MSYNC batches do not establish physically measured ball totals; manual correction remains necessary. Candidate package: `nova-prime-0.19.0-msync-parity.0-release.zip`. Publication is not yet confirmed.


## Update — 2026-11-20 · physical gate and production candidate

The maintainer explicitly reports that the complete documented physical release gate passed. The run sheet records this as an aggregate, user-reported result; no per-phone/per-robot logs were supplied in this turn. Production robot control is enabled in the `0.18.2-android-package.0` corrected candidate. The standard Training screen integrates Connect, Disconnect, and priority Stop; test-only checkboxes and per-session confirmation are excluded from production. A user report found that v0.18.0's observer loop made the UI unresponsive and its sticky control layer could cover the menu; v0.18.2 makes text updates idempotent, fixes stacking, and shows the generated app version. Browser smoke check confirmed Connect and the hamburger menu work. All 137 automated tests passed, the 59-file production bundle verifier passed, and the ZIP passed root-index/license/notices/integrity checks. The candidate has not been merged, pushed, or published.

> Update 2026-11-19: Training modes use a single Reps/Time/Music/MSYNC row. Count and Pause share their setup row with a compact expandable Voice control; the standard start countdown is a large 3-second pre-start display with a cancel action. Calibration now opens from the hamburger menu with profile parameters and existing setup, Quick Check, import, and export actions. Android phone usability testing was reported complete and apparently successful; this does not confirm Nova S Pro robot testing. Keep the physical gate closed and robot flag disabled.

> Update 2026-11-19 · parallel physical test package: On `test/robot-live-control`, a separate full-app live-control ZIP was built for three Android testers, each with a separate Nova S Pro: `nova-prime-0.17.0-android-package.0-full-physical-test-ready2.zip`. ZIP root contains `index.html`; all source modules, `LICENSE`, and `THIRD_PARTY_NOTICES.md` are included. Test-only controls expose live Reps, Time (maximum 255 seconds per command), Music, and validated MSYNC cues, with area/power preflight, per-session confirmation, priority Stop, bounded diagnostics, and background Stop/no automatic resume. Pause sends Stop; Resume starts the remaining configured command and should be observed for partial-cycle/duplicate behavior. Calibration stays observation-based and automated calibration shots are not wired. This is a test build, not evidence that the physical gate passed. It was not merged to `main`; production `FEATURE_FLAGS.robot` stays false.

> Physical-test preparation: the app-usability dry runs are distinct from robot verification; production intentionally has no Connect action. `physical-test.html` is a separate, minimal one-ball test entry point built with `npm run build:physical-test` and packaged with `npm run package:physical-test`. It uses the existing transport, authenticated connection, executor, priority Stop, diagnostics, and lifecycle safety monitor. It allows Connect after two safety checks and at most one explicitly confirmed conservative normal ball per connection; there are no drill loops, Reps/Time/Music/MSYNC/voice controls. Use a separate document root and loopback port. Verify and review the artifact before hardware use. This build does not open the production gate.

> Physical-test report 2026-11-19: user reports exactly one conservative ball launched on Android, physical stop/safe disconnect passed, reconnect passed, unexpected power-off and login-timeout recovery passed, chooser cancellation now passes on the recovery build (Connect became available again), and two repeated idle priority Stops passed with the robot stationary and app connected. User also reports confirming a one-ball command, pressing Stop, one ball firing, and the robot then stationary without repeated firing. This passes the single-shot Stop outcome; it does not establish Stop ordering with a multi-command queue. The one-ball control disables after its single permitted command per connection. Diagnosis found the connection state could remain `connecting` when Web Bluetooth rejected the chooser request. Cancellation now returns to disconnected and allows retry, with a specific no-shot message; an automated regression test passes. A new separate artifact is `nova-prime-0.17.0-android-package.0-chooser-recovery-physical-test.zip`; the previous physical-test ZIP is unchanged. Stage 1 is reported PASS; Stage 2 is partial with multi-command queued-load and Stop-order checks remaining. The production gate remains closed. Run metadata/evidence, background, full drill/session, calibration, Music/MSYNC, and device/origin matrix checks remain.

> Update 2026-11-17: Android no-build distribution is being prepared as version `0.17.0-android-package.0`. `ANDROID_INSTALL.md` describes extraction into a loopback server document root, offline use, and same-origin upgrades. `.github/workflows/release.yml` builds, verifies, packages and attaches the production ZIP on a matching `v*` tag. The production package checks that the robot flag is false and production bootstrap does not import the live robot stack. No separate physical-test package is currently implemented. Tests/build/verify and local ZIP integrity passed; merge, matching tag, published asset, and its final URL still need confirmation.

> Update 2026-11-18: Nova Plus visual alignment is implemented before physical testing. The default is light gray/white with coral active states; session mode choices, difficulty, drill categories/cards, fields, and primary actions have larger touch targets, and the menu uses larger scrollable entries. Existing Auto/Dark/Court choices and all Prime-only functions remain. 130 tests, build, 55-file release verification, and browser preview passed. The existing untracked Android ZIP was preserved and is still the earlier UI package; publish a separately versioned package for this visual increment. Live robot control remains disabled and the physical gate has not passed.

> Follow-up 2026-11-18: Training's Built-in drills and My drills sections are now presented as mutually exclusive tabs. Built-in drills opens by default; built-in category/order controls and custom group/manage/import/export controls stay within their own view. Live robot control remains disabled.

> Prepared 2026-11-14 for continuation in a new conversation. This document is the human-readable project record. For a compact agent startup brief, read [CONTINUATION.md](CONTINUATION.md).

> Update 2026-11-16: PR #27 is merged. PR #28 tracks the visual-editor cosmetic revision: stronger direction/X/Y guides, corrected depth ruler, larger touch targets, responsive scrolling, and Test/Add variant/Delete icons on the Active/Serve row with help labels. Check current PR status before repeating repository actions described below. All 130 tests, static build, and 55-file verification passed; five browser viewport checks passed. Real-device touch checks and the physical robot release gate remain pending. Live robot control stays disabled.

## 1. Executive summary

Nova Prime is the unified, local-first community application for the PONGBOT Nova S Pro. It combines Nova Trainer's robot foundation, calibration approach, physics, drill catalogue, and visual editing with Nova Plus's Music, playlists, MSYNC, statistics, sharing, voice, and parameter model.

The application is a static ES-module web application. The same `dist/` bundle is intended to run:

- on the hosted web over HTTPS;
- on a phone or tablet through an installed loopback HTTP server when no internet or Wi-Fi is available;
- on desktop, phone, or tablet in portrait and landscape.

The software foundation and simulation features are substantial and automated verification is green. Live Bluetooth control is deliberately disabled. Physical Nova S Pro verification is the main release boundary, not a missing checkbox.

## 2. Mission and locked product decisions

These decisions were agreed during the project and should not be casually reopened:

1. **Product name:** Nova Prime. Older internal references to Nova Ultimate should be treated as historical compatibility identifiers only.
2. **Primary interaction model:** Nova Trainer's compact app-style dashboard and editor, enhanced with selected Nova Plus controls and modes.
3. **Parameter authority:** Nova Plus parameter ranges and speed-dependent Spin compatibility are authoritative: Speed 0–10, Spin 0–10 subject to the dynamic limit, Height −50–100, Drop −10–10, BPM 30–90, and Reps 1–100.
4. **Trainer semantics retained:** Active is the canonical step-enabled flag. Serve is represented by negative Height, normally toggling between −30 and 35. Serve positions stay fixed during random order.
5. **Visual editor:** the complete graduated table, synchronized Height control, and Left/Middle/Right robot-position controls must remain visible and responsive. Direct placement fits Speed and Drop while preserving Height, Spin, type, BPM, Reps, and Scatter.
6. **Landscape layout:** calibrated placement/table and Program Order/parameters should use the available width beside one another. Phones and constrained layouts may stack without clipping.
7. **Runtime model:** hosted HTTPS and device-local loopback HTTP are equally supported. Opening `index.html` directly as a `file:` URL is not supported.
8. **Data model:** local-first IndexedDB, validated import/export, atomic writes, explicit recovery, and no silent data loss.
9. **Safety:** one canonical session lifecycle and one robot executor. Stop has priority. Nothing resumes automatically after backgrounding or foreground return.
10. **Live robot gate:** do not enable `FEATURE_FLAGS.robot` until the physical checklist passes. Passing unit tests is not permission to activate the robot.
11. **License:** AGPL-3.0-or-later, with full license, source offer, notices, and no-warranty boundary packaged in every release.
12. **Credits:** retain credit to nova_fan of TableTennisDaily for Nova Trainer and to olanga of TableTennisDaily for pioneering Nova S Pro customization, plus the wider community credits already recorded.

## 3. JewelFlow

The named workflow is:

1. Business Challenge
2. Intent
3. Intent Analysis
4. Product Requirements Document
5. Solution Specification
6. Generated Solution

When the maintainer says **“use JewelFlow”**, work through those stages in order. Do not jump directly to code unless the earlier stages already exist and are explicitly approved. The project record is in [JEWELFLOW.md](JEWELFLOW.md), [PRD.md](PRD.md), and [SOLUTION_SPEC.md](SOLUTION_SPEC.md).

## 4. Repository and branch state

- Repository: <https://github.com/shimuranmonk/nova-prime>
- Current working branch: `jewelflow/0.17-trainer-beta9-parity`
- Functional implementation commit: `95e0c69` — `Integrate Trainer beta.9 drill workflows`
- Remote branch: `origin/jewelflow/0.17-trainer-beta9-parity`
- Pull request for 0.17: not created at the time this handover was drafted.
- PR #26, the AGPL 0.16 increment, is merged on GitHub.

The local `origin/main` tracking reference was stale when this document was prepared and still displayed the pre-0.16 commit. Fetch before comparing, rebasing, or opening a pull request.

### Known local worktree condition

Three pre-existing newline-only modifications are intentionally not part of the 0.17 commit:

- `src/domain/drills/builtin-catalog.js`
- `src/infrastructure/storage/memory-store.js`
- `test/builtin-drills.test.js`

They were present before the 0.17 work began. Do not discard or commit them without inspecting `git diff` and confirming intent. The 0.17 implementation was staged by explicit file list so these files stayed out of the commit.

## 5. Current verification baseline

At the end of the 0.17 implementation:

- `npm test`: **130 tests passed**, 0 failed.
- `npm run build`: completed successfully.
- `npm run verify`: **55 built files** and the complete relative module graph verified.
- Browser smoke test: the rebuilt bundle showed the new Sequential/Random controls; Level 1 and Level 2 retained independent choices; single-ball drills kept the order control disabled; Reset settings became available after an override.
- Live robot feature flag: still disabled.
- Physical balls dispatched by current UI sessions: zero.

The preview initially showed a stale build until `npm run build` was run. Always rebuild before browser QA.

## 6. Completed feature inventory

### Application and deployment

- Native JavaScript ES modules and static release bundle.
- Hosted HTTPS and device-local loopback HTTP support.
- Relative assets, hash routing, nested-server paths, safe MIME guidance, traversal containment, and `nosniff` verification.
- Responsive phone, tablet portrait, tablet landscape, desktop, and low-height landscape layouts.
- Auto, Light, Dark, and Court themes.
- Application drawer for secondary routes.

### Drills and editor

- Verified 34-drill Nova Trainer catalogue: 6 Basic, 12 Combined, 16 Complex, three levels each.
- Persistent custom Groups A/B/C with create, rename, duplicate, regroup, reorder, delete, select, import, export, and 100-drill group limits.
- Atomic visual-editor save and cancel/rollback behavior.
- Up to 20 ordered steps and multiple variants per step.
- Complete graduated table with pointer, tap, drag, and keyboard targeting.
- Height control and Left/Middle/Right robot placement.
- Active and Serve controls.
- Scatter, variants, sequential/random order, and serve-aware randomization.
- Nova Plus parameter ranges and dynamic Speed/Spin compatibility.
- Calibrated and uncalibrated placement estimates with explicit accuracy boundaries.
- Direct placement changes only Speed and Drop.
- 0.17 Add Step inheritance: the new step uses the preceding step's first ball; a copied Serve becomes a normal Height 40 ball; Scatter is inherited only from a one-variant step.
- 0.17 per-level built-in Random/Sequential preferences. Single-ball programs remain sequential.
- 0.17 Reset settings removes built-in playback overrides while preserving the immutable catalogue and every custom drill.

### Sessions, voice, and safety lifecycle

- Canonical state machine for Reps, Time, Music, and MSYNC.
- Countdown, Pause, Resume, Stop, completion, rest between repetitions, and history.
- Voice is optional, one-shot, exact-grammar, confidence checked, and off by default.
- Spoken Start requires touch confirmation. Pause, Resume, and Stop use the same command path as touch.
- 0.17 session specifications and history preserve the resolved Random/Sequential order.

### Calibration and placement

- Standard and Complete manual observation plans.
- Topspin, no-spin, backspin, and Serve observations.
- Undo, repeated observations, accuracy/scatter, import/export, and Quick Check.
- Response model for Drop/lateral, Speed/depth, Height, and signed Spin.
- Visual preview corrections from the active profile.
- Corner-placement model exists, but physical corner verification remains gated with live robot control.

### Music and MSYNC

- Local audio import, SHA-256 duplicate detection, metadata, rename/delete, playlists, and Quick Music.
- Playback progress, Pause/Resume/Stop, automatic completion, history, and playable-audio backup.
- Explicit codec, browser-policy, interrupted-load, object-URL allocation, and missing-audio recovery.
- Frozen MSYNC v1 parsing and strict validation.
- Exact audio identity/duration checking and atomic attachment.
- DRILL, INLINE, FLAVOR, REST, IDLE, STOP, and Robot Lead simulation.
- MSYNC remains simulation only; no planned cue is transmitted to the robot.

### Statistics, sharing, migration, and storage

- Device-local 7-day, 30-day, and all-time activity summaries.
- Completion, activity trend, mode share, drill ranking, and explainable guidance.
- Versioned custom-drill packs with explicit selection, download/native share, hostile-input validation, read-only preview, and atomic import.
- Nova Plus CSV custom-drill preview, validation, built-in exclusion, atomic migration, and duplicate receipts.
- Versioned complete backup/restore including playable audio.
- IndexedDB atomicity, quota/abort/blocked-upgrade/inactive-transaction error handling, and explicit memory fallback.

### Robot foundation—packaged but inactive

- Public-source-attributed GATT profile and protocol encoder.
- Four-stage authenticated connection and bounded login timeout.
- Serialized writes and completion notifications.
- Command epochs, stale-queue cancellation, priority Stop, and bounded Stop retry.
- Bounded diagnostics that avoid packet contents and Bluetooth identifiers.
- Visibility/page-hide safety monitor that requests one priority Stop and never auto-resumes.

## 7. Latest Nova Trainer comparison and 0.17 integration

The newly supplied Nova Trainer HTML was version `0.1.0-beta.9`; the earlier baseline was `0.1.0-beta.6` from `shimuranmonk/nova-advance`, branch `nova-trainer`.

Important beta.9 changes found:

- left-handed mirroring for built-ins;
- per-level built-in randomization;
- built-in recovery;
- improved Add Ball inheritance;
- mobile/iPhone share and CSV text fallback.

The 0.17 Nova Prime branch integrates the requested subset:

- per-level built-in playback order;
- Prime-appropriate built-in recovery through preference reset, because Prime's catalogue is immutable;
- resolved order in session specifications/history;
- Add Step inheritance with Serve and Scatter safeguards.

Not yet integrated from the beta.9 comparison:

- left-handed built-in mirroring;
- Trainer's iPhone CSV text export/import fallback as a general Prime data-export pattern.

These should be evaluated as separate JewelFlow increments, not silently folded into live-control work.

## 8. What is still on the plate

Continuation update (2026-11-14): [PR #27](https://github.com/shimuranmonk/nova-prime/pull/27) tracks 0.17 and the handover. Main's documentation conflict was resolved preserving the 0.16 and 0.17 descriptions. The fresh checkout does not contain the original three newline-only modifications; they remain untouched in their original location, which was not available in this session. [PHYSICAL_TEST_RUN.md](PHYSICAL_TEST_RUN.md) provides an ordered run sheet and test-only integration constraints. Hardware testing has not run; production control remains disabled. Check PR status and latest CI before repeating repository actions below.

### Immediate repository work

1. Fetch the current remote state.
2. Inspect the three newline-only worktree changes and decide whether to discard or normalize them separately.
3. Open a pull request from `jewelflow/0.17-trainer-beta9-parity` to `main`.
4. Confirm CI and review the complete PR diff.
5. Merge only after CI and review are clean.
6. Update version/status headings that still describe older increments during the next release-hardening pass.

### Physical robot release gate—the highest-priority unfinished work

The live-control stack is not complete until tested on a real Nova S Pro. Execute the checklist in Section 9 with a clear table area and immediate access to the robot's physical power control. Any failed or ambiguous result keeps the feature flag off.

### Remaining engineering/integration work

- Wire the physically verified transport/executor into the production bootstrap and canonical session controller.
- Ensure every live Reps, Time, Music, and MSYNC path uses the same executor and priority Stop.
- Convert session history from simulated zero-dispatch records to truthful planned/dispatched counts only after successful physical writes.
- Add device wake handling only after determining browser support and safe failure behavior.
- Add fake monotonic-timer and visibility-change integration coverage.
- Test long-running MSYNC drift across live executor queue boundaries.
- Build a target-device audio codec compatibility matrix.
- Add remaining migration fixtures: legacy Trainer data and Nova Plus settings, statistics, music, playlists, and MSYNC attachments.
- Decide whether to add left-handed built-in mirroring from Trainer beta.9.
- Decide whether Prime needs the Trainer beta.9 iPhone CSV text fallback in addition to Prime's JSON download/native-share workflows.
- Consider manual statistics baselines only as a separate product requirement.

### Remaining UX and release hardening

- Perform manual accessibility checks: keyboard-only navigation, visible focus, labels, contrast, screen-reader state announcements, and reduced-motion behavior.
- Repeat phone, tablet portrait, tablet landscape, desktop, and low-height landscape regression after live controls are wired.
- Confirm that Connect, Stop, diagnostics, calibration, and the visual editor remain reachable without clipping.
- Validate destructive confirmations and recoverability for reset/delete/restore actions.
- Run the full backup/restore and cross-origin export/import journey.
- Update all stale implementation-status headers and the in-app Roadmap.
- Prepare release notes, version bump, final archive, checksums if desired, and hosted deployment.
- Perform the planned 0.3.1-style release-hardening pass after feature completion and before declaring stable.

## 9. Detailed physical test checklist

Record device, operating system, browser/version, origin, orientation, robot firmware if known, date, tester, and result for every run. Capture diagnostics for failures without recording secrets or Bluetooth identifiers.

### A. Safety preparation

- [ ] Clear the table and surrounding launch area.
- [ ] Confirm immediate access to the robot's physical power switch or plug.
- [ ] Use conservative speed, spin, height, direction, BPM, and Reps for the first balls.
- [ ] Confirm the software Stop control remains visible.
- [ ] Start with no music, MSYNC, voice, or background activity.
- [ ] Agree on an emergency-stop action before beginning.

### B. Connection and authentication

- [ ] Connect from a deliberate user gesture.
- [ ] Confirm searching, GATT discovery, authentication, and ready states are truthful.
- [ ] Disconnect normally and reconnect.
- [ ] Power the robot off unexpectedly and confirm safe disconnect/error state.
- [ ] Test login timeout and confirm the connection closes and Connect becomes usable again.
- [ ] Reject/cancel the browser chooser and confirm recovery.
- [ ] Verify diagnostics are bounded and contain no packet payloads or identifiers.

### C. Conservative command verification

- [ ] Send exactly one conservative normal ball.
- [ ] Confirm Speed, Spin, Top/Back, Height, Drop, BPM, and Reps correspond to the intended values.
- [ ] Test one conservative backspin ball.
- [ ] Test one Serve using negative Height and verify the first bounce is on the robot side.
- [ ] Set a step inactive and verify it is not dispatched.
- [ ] Test Scatter at a low value and verify it stays within the safe Drop envelope.

### D. Drill and playback order

- [ ] Run a known two-step sequential drill and confirm order.
- [ ] Run the same drill in random mode and confirm only eligible positions move.
- [ ] Confirm Serve positions stay fixed during random order.
- [ ] Verify built-in order preferences independently at Levels 1, 2, and 3.
- [ ] Verify single-ball built-ins remain sequential.
- [ ] Use Reset settings and confirm built-in defaults return without changing custom drills.
- [ ] Test variants and confirm one valid variant is selected per step.
- [ ] Verify Add Step inheritance, Serve-to-normal conversion, and conditional Scatter inheritance.

### E. Canonical session lifecycle

- [ ] Reps countdown, run, completion, and history.
- [ ] Time countdown, run, completion, and history.
- [ ] Zero-pause repetitions without duplicate balls.
- [ ] Pause stops future dispatch at a safe boundary.
- [ ] Resume continues once, without replaying stale commands.
- [ ] Stop during countdown.
- [ ] Stop during active delivery.
- [ ] Repeated Stop remains safe and idempotent.
- [ ] Stop while several commands are queued.
- [ ] Stop while a write is in flight; Stop must be the next write after the current one.
- [ ] Unexpected disconnect records a truthful outcome and never restarts automatically.

### F. Background, lock, and interruption safety

- [ ] Lock the screen during an active session; verify priority Stop.
- [ ] Unlock/return; verify no automatic resume.
- [ ] Background and foreground the browser; verify one Stop and no duplicate dispatch.
- [ ] Switch tabs/apps rapidly; verify no stale queue restart.
- [ ] Trigger `pagehide`/navigation; verify Stop behavior.
- [ ] Receive a phone interruption where practical and verify recovery.

### G. Calibration and placement

- [ ] Complete Standard calibration with real observed landings.
- [ ] Complete Complete calibration and compare scatter/accuracy.
- [ ] Run Quick Check and assess whether guidance matches observation.
- [ ] Verify table marker, target ring, and real landing direction agree after calibration.
- [ ] Verify direct placement preserves Height, Spin, type, BPM, Reps, and Scatter.
- [ ] Place the robot in the middle and test expected placement.
- [ ] Place it flush in the left corner, aim toward the player's end-line centre, run the guided test ball, and verify correction guidance.
- [ ] Repeat for the right corner.
- [ ] Confirm unreachable corner targets are reported rather than sent as unsafe guesses.

### H. Music, MSYNC, and voice with live control

- [ ] Music starts only after user activation and remains coordinated with the session.
- [ ] Pause, Resume, Stop, track completion, and audio failure stop or coordinate robot delivery correctly.
- [ ] MSYNC pre-start identity/duration validation still blocks invalid input.
- [ ] Test DRILL, INLINE, FLAVOR, REST, IDLE, and STOP transitions conservatively.
- [ ] Measure long-running cue drift and Robot Lead behavior.
- [ ] Confirm priority Stop overrides pending cues.
- [ ] Confirm spoken Start still requires touch confirmation.
- [ ] Confirm voice Pause/Resume/Stop use the canonical path and never bypass safety state.

### I. Device, layout, and origin matrix

- [ ] Desktop Chrome over hosted HTTPS.
- [ ] Desktop Edge where supported.
- [ ] Android Chromium browser over hosted HTTPS.
- [ ] Android loopback HTTP server using a fixed `localhost` or `127.0.0.1` port.
- [ ] iPhone/iPad Bluefy workflow where supported.
- [ ] Phone portrait and landscape.
- [ ] Tablet portrait at approximately 768 × 1024.
- [ ] Tablet landscape at approximately 1024 × 768.
- [ ] Low-height landscape editor with no clipped table, Height control, or Stop.
- [ ] Plain non-loopback HTTP shows a warning and keeps live controls disabled.
- [ ] Installed subdirectory build loads all modules with correct MIME types.

### J. Persistence and recovery

- [ ] Settings, drills, calibration, audio, MSYNC attachments, and history survive ordinary reload.
- [ ] Same origin survives HTTP-server restart.
- [ ] Backup before changing hostname, port, protocol, or path.
- [ ] Complete backup export and validated restore on a clean origin.
- [ ] Transfer between hosted and local origins by explicit export/import.
- [ ] Storage-full and blocked-upgrade failures remain recoverable without partial writes.
- [ ] Built-in preference reset does not alter custom drills.

## 10. Recommended continuation order

1. **Repository hygiene:** fetch, inspect the three newline-only files, open/merge the 0.17 PR.
2. **Prepare a physical-test build:** do not enable general release; create a narrowly controlled test-only integration if needed.
3. **Run connection and single-ball tests first.** Stop on any unexpected behavior.
4. **Run Stop/queue/background tests before full drills or synchronized modes.**
5. **Run calibration, Serve, random order, and corner placement.**
6. **Run Music and MSYNC only after basic live lifecycle is proven.**
7. **Repeat on phone/tablet, orientations, hosted HTTPS, and device-local loopback HTTP.**
8. **Only after all physical gates pass:** integrate the live stack into production, turn on the feature flag, update truthful history counters, and rerun the entire matrix.
9. **Finish remaining migration/UX choices and release hardening.**
10. **Prepare the stable release and hosted deployment.**

## 11. Key files

- `src/app/bootstrap.js` — application composition, routes, training UI, session start, 0.17 built-in controls.
- `src/app/drill-editor.js` — responsive visual editor and Add Step inheritance.
- `src/application/drills/builtin-preferences.js` — per-level built-in Random/Sequential settings and reset.
- `src/application/sessions/session-controller.js` — canonical local session lifecycle and records.
- `src/infrastructure/robot/nova-protocol.js` — packet encoding and serve-aware random selection.
- `src/infrastructure/robot/` — transport, connection, protocol, diagnostics, and safety monitor.
- `src/application/robot/robot-executor.js` — command epochs, queue, Pause/Resume/Stop.
- `src/domain/drills/` — canonical drill model, validation, catalogue, and preview physics.
- `src/app/feature-flags.js` — live robot remains disabled here.
- `docs/ROBOT.md` — safety architecture and release gate.
- `docs/TEST_MATRIX.md` — complete automated/future/physical/device matrix.
- `docs/LOCAL_HOSTING.md` — device-local server requirements.
- `docs/CUSTOM_DRILLS.md` and `docs/DRILL_CATALOG.md` — current drill behaviour.

## 12. Commands

```powershell
git status --short
git fetch origin
git log --oneline --decorate -10
npm test
npm run build
npm run verify
npm run preview
```

Always run `npm run build` before browser-testing `http://127.0.0.1:4173/`.

## 13. Definition of completion

Nova Prime is not complete merely because every automated test passes. Completion requires:

- the physical Nova S Pro checklist passing on supported target devices and origins;
- live transport integrated through the canonical session/executor path;
- Stop, queue cancellation, backgrounding, and disconnect proven physically;
- truthful dispatch/history semantics;
- remaining migration and agreed UX work complete;
- full responsive, accessibility, backup/restore, and deployment regression;
- documentation, versioning, license bundle, release notes, and hosted deployment complete.
