# Custom drill library

## Implemented scope

Nova Prime stores custom drills in Groups A, B, and C. Users can create, rename, duplicate, move between groups, reorder, delete, select, export, import, and run custom drills in supported training modes. Each group accepts up to 100 drills, matching the Nova Trainer library boundary.

New drills receive immutable drill and step identities and begin with one valid canonical ball program. Names are trimmed, restricted to 40 characters, cleaned of Trainer-incompatible separators, and made unique within their group.

The visual editor builds independent programs for Levels 1–3. Each program supports up to 20 ordered steps, per-step enable and scatter controls, and multiple ball variants. Each ball exposes the Nova Plus controls: Speed 0–10, speed-dependent Spin, Top/Back, Height −50–100, Drop −10–10, BPM 30–90, and Reps 1–100. Programs can run sequentially or randomly. The graduated complete table supports drag, tap, and keyboard targeting; direct placement fits Speed and Drop while preserving every other ball parameter. The robot-position controls and vertical Height adjuster remain visible in the placement area. The default layout uses Placement and Parameters tabs. [Tablet Mode](INTERACTIVE_EDITOR.md#tablet-mode) combines them in one editor with the same draft, selection, and save behavior.

Adding a step inherits the preceding step’s first ball. A copied Serve becomes a normal Height 40 ball while retaining the remaining useful settings, and scatter is inherited only when the preceding step has exactly one variant.

`Active` is the user-facing form of the canonical step `enabled` flag inherited from Nova Plus and Nova Trainer. Turning it off preserves the step and all variants but excludes it from execution. `Serve` follows Nova Trainer exactly: it is derived from Height below zero, switches to −30 when enabled and 35 when disabled, uses the same robot Height packet, and displays the estimated first bounce on the robot side. When Random order is selected, a position whose variants are all Serves stays fixed while the other positions are shuffled.

In Reps and Time, tap the **Plus** icon beside **Voice** in **Session Setup** to switch to **Trainer**. The page opens in Plus and keeps the selection while it is open. The selection applies to the next live run and stays fixed during that run.

- **Plus** uses the existing batched robot commands and selects variants and Scatter when it builds a command.
- **Trainer** selects variants and Scatter for each repetition, including in Sequential order. Random also reshuffles the movable positions each repetition. Independent draws may repeat an earlier result. Sequential programs with one variant per enabled step and zero Scatter keep batching. Pause stops firing. Resume replays an unfinished repetition with its existing draw, and paused time does not count toward the Time limit.

The icon controls live execution. The drill editor's Sequential and Random settings keep their role, and the choice is stored only in the open page.

Each My Drills card shows enabled steps for the selected intensity and a serve marker if any enabled step includes a serve variant. Edit opens Manage Drill. Delete asks for confirmation before removal.

Editor changes remain an in-memory draft until **Save program**. Cancelling or closing leaves the stored drill unchanged; saving validates the complete drill before one storage write.

## File format

Custom drill files are JSON envelopes with:

- `format`: `nova-prime-drills`
- `version`: `1`
- `createdAt`: ISO timestamp
- `drills`: canonical custom or imported drill records

Import validates the entire envelope and every drill before atomically replacing the stored drill collection. Invalid files therefore leave existing custom drills unchanged. Identity collisions receive new local IDs, names remain unique within each target group, and capacity is checked before storage changes.

The custom-drill file is distinct from the complete application backup. A drill file is intended for sharing drills; a backup also contains settings, calibrations, tracks, playlists, MSYNC attachments, session history, migration receipts, and backup metadata.

## Table preview

The table preview adapts Nova Trainer's uncalibrated start-value physics by nova_fan. It is a visual estimate, not a promise of physical placement. When an active calibration exists, its learned Drop/lateral, Speed/depth, Height, and signed Spin responses adjust the estimate when the profile applies to the current robot position. The draggable marker and target ring stay aligned during editing. On reopening, marker positions are recalculated from saved parameters.

## Current boundary

The current build enables live Bluetooth for authorized beta testing through the canonical session lifecycle. Calibration and MSYNC physical verification remain pending. See the [physical run sheet](PHYSICAL_TEST_RUN.md).

## Source alignment

Nova Prime continues to accept legacy `nova-ultimate-drills` files created before the rename.

The A/B/C groups, 100-drill group limit, 40-character naming rule, 20-step model boundary, ordering, move, duplicate, and delete behavior are aligned with the Nova Trainer source. Nova Prime expresses these rules through its canonical validated schema and local-first storage service rather than copying the original single-file implementation.
