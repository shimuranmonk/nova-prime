# Interactive Ball Placement Editor

## Tablet Mode

Open the hamburger menu and turn on **Tablet Mode**. The switch defaults to off and remembers your choice in this browser. The editor uses a single workspace with the horizontal table and Height slider on the left and a narrower parameters panel on the right. The robot is on the table’s left end and the player is on its right end. The landscape layout is tuned for the Galaxy Tab A 1280 × 800 browser viewport and adapts to available space. Smaller screens can scroll the parameters. Tablet Mode also widens the Training workspace, stacking Session Setup and the drill library in the wider left column. The right column lists music tracks, playlists, and validated MSYNC timelines. Selecting a track or playlist prepares Music with that source. At 1280 × 800 landscape, Built-in Drills and My Drills show up to four rows with two cards per row. Music Tracks, Playlists, and Validated MSYNC show up to three rows. Extra entries scroll inside each list. The drill library aligns with the bottom of Validated MSYNC, and the dashboard footer keeps the version and ball and drill totals visible. Headings, tabs, and management icons stay outside the scrolling lists. The icons on each list manage its local items. Edit a playlist to add or remove tracks, clear it, or delete the playlist. Empty playlists remain available for editing. Select **Visual Ball Editor** beside **Training Mode** to start a new drill. Enter its title and My Drills group, then select **OK**. **Cancel** returns to Training Mode. The drill appears in My Drills after you save the program.

The shared drill tray selects a ball or variant. **+ Ball** follows the last entry and appends a step. The **Add variant** and **Sequential/Random** icons sit at the right end of the tray. The three robot positions sit in the Placement heading, aligned with the table’s right edge. **This Ball** and **All Balls** share the same program and draft as the table. The footer labels the requested location **Aim** after a tap or drag. Otherwise, **First bounce** describes the simulated first landing on the player’s side when available. The separate flight badge reports how many bounces the model predicts on the player’s side and shows net clearance when available. **Cancel** and **Save program** stay on the right.

In the tray, orange identifies regular balls, purple identifies serves, and teal identifies non-serve variants. The header groups MSYNC copy and Export beside the title. Hold the title to rename the drill, then save the program to keep the name. Export downloads the saved drill as a Nova Prime JSON file. Tap Close to leave the editor, or hold it to open the drill deletion confirmation. Close offers Save, Discard, and Cancel when there are unsaved changes. Save Program As stores a named copy of the current draft with its own drill and step IDs. In This Ball, hold Speed, Spin, Drop, BPM, or Reps to enter a value directly. Press Enter on a focused slider to open the same dialog.

Hold a Built-in Drills card and select **Edit** to change that drill locally. **Save to My Drills** creates a separate copy. The restore icon in Built-in Drills clears local program and order changes for all built-in drills. Built-in MSYNC references continue to use the catalog program.

In-app dialogs, including confirmations and clipboard fallback, use the current **Appearance** theme. File pickers follow the browser or Android appearance.

## Default layout and controls

Placement and Parameters share the selected numbered ball and the same unsaved drill draft. Swipe the Placement picker or use its arrows. Drag a numbered marker to edit that ball's Speed and Drop. The player-half ruler uses 10 cm ticks and 30 cm labels. The Serve icon above Height toggles the selected variant, and the robot-side bounce dot appears only for a selected serve with a predicted first bounce. Placement shows the ball's description and location by the compact Save and Cancel icons.

The left toolbar adds balls and variants, deletes the selected ball or variant, and groups robot-position controls separately. Deletion preserves a playable step. Program Order shows two cards per row and scrolls after four balls. The order icon toggles the drill-wide Sequential or Random setting, reflected by SEQ or RND in each card. This Ball edits the selected variant. All Balls applies relative Speed, Spin and BPM changes to the current level. The level selectors use green, yellow, and red. Parameters retains labeled Save and Cancel buttons.

## JewelFlow

1. **Business challenge** — The existing editor placed a tall table inside a constrained three-column workspace, so its lower portion appeared cut off. Landing markers were generated from sliders but could not be moved, forcing players to guess how the controls affected placement.
2. **Intent** — Make table placement the primary editing action: show the complete table and let a player drag or tap a desired landing point while retaining Nova Prime's additional Height control and canonical safety limits.
3. **Intent analysis** — A landing target is not an independent robot command in the canonical schema. Drop controls lateral placement; Speed is the safest existing control for depth. Height, Spin, type, BPM, Reps, and Scatter must not change unexpectedly. Some requested points are unreachable under the current parameters, calibration, or scatter-constrained Drop envelope and require an honest closest-estimate result.
4. **Product requirements** — The complete graduated table must remain visible on desktop and tablet layouts with a synchronized Height adjuster and Left/Middle/Right robot position. Pointer and keyboard users must be able to reposition the selected ball on the player half. Placement may change only Speed and Drop, must obey `abs(drop) + scatter <= 10`, must retain draft/cancel behavior, and must report the target, chosen controls, and estimated error without claiming physical accuracy.
   Active must preserve but exclude a complete step. Serve must use Nova Trainer's negative-Height convention, show the robot-side first bounce, and remain in its sequence position when other balls are randomized.
5. **Solution specification** — Correct the table coordinate orientation, add reversible percent/centimetre mapping, and introduce a deterministic bounded search over Speed and Drop. Use a coarse search followed by local refinement; reject candidates that violate the Nova Plus speed-dependent Spin limit, score calibrated landing distance, and penalize non-table outcomes. The editor owns pointer capture, keyboard arrow placement, one aligned requested marker, and draft mutation. CSS uses a two-column preview/control layout with a fitted portrait table and a stacked phone layout.
6. **Generated solution** — Version `0.10.0-parameter-calibration.0` combines the Nova Trainer graduated table and vertical Height control with Nova Plus parameter truth. It keeps the marker, target ring, and dashed trajectory aligned; moves the drill name to the far right; places Sequential in Program Order and Levels 1–3 in Ball Parameters; and adds response-based calibration. It remains an estimate and sends no robot command from the editor.

Version `0.11.0-active-serve.0` adds the verified Active and Serve controls. Active maps to the existing step-level flag. Serve maps to Height below zero, renders the first robot-side bounce, uses the normal negative-Height robot encoding, and preserves serve positions during random ordering.

## Interaction contract

The editor uses a bold yellow dashed direction line and dashed X/Y projections with highlighted coordinate values. Guides follow the target during dragging. Buttons and landing markers have at least 44 × 44 CSS-pixel touch areas, with larger slider interaction areas and spaced controls. Phone and low-height landscape layouts scroll rather than compressing the table; desktop and tablet landscape retain side-by-side panels when space permits. These presentation changes do not change placement fitting or enable robot control.

In the default layout, Test, Add variant, and Delete are compact icon buttons beside Active and Serve. Tablet Mode places Add variant in the drill tray. The icon buttons have help titles and accessible labels. This action row stays at the bottom of the scrollable Ball Parameters panel. Test stays disabled until physical verification passes, and Delete stays disabled for the only variant.

- Tap an empty point on the player half to reposition the selected ball.
- Drag the selected marker for continuous visual targeting; fitting occurs when the pointer is released.
- Use arrow keys on the selected ball for small adjustments, or Shift+Arrow for larger adjustments.
- Direct placement changes only Speed and Drop.
- Manual parameter changes clear the requested target and recompute the normal estimate.
- The requested target ring and selected marker stay aligned during editing. Reopening recalculates locations from the saved parameters.

## Safety and accuracy boundary

The solver uses Nova Prime's existing estimated physics and active local calibration. It does not prove physical placement. An aim is marked unreachable when the closest predicted bounce is more than 15 cm away or is outside the player-side table. The editor shows the miss distance when a bounce can be estimated. Drop is constrained by the active step's Scatter value, Spin by the selected Speed, and the complete drill is still validated before the existing atomic Save operation.
