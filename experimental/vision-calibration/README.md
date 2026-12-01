# Dormant vision calibration harness

The engineering handover archive supplies these two browser modules. The controller manages a camera stream, maps table coordinates, and validates shot IDs and confidence. The frame adapter passes frames to a tracking function supplied by its caller.

The app has no imports or routes for this harness, and the production build excludes this directory. Auto Calibration remains disabled. The handover's wizard and bootstrap patches were left unapplied. Run the imported controller test with `npm test`. It uses a mock camera stream.

The prototype A55 tracker looks for a moving white or orange ball, follows its image position, and interpolates a bounce from a downward-to-upward reversal. It reports only candidates mapped onto the player's half and caps the score below the harness's auto-accept threshold. The score is provisional. Perspective and ball-center offset can bias the mapped result. No result means no usable observation, and the tracker does not infer a miss category.

To try a recording, run `node browser-tests/serve.mjs` from the repository root and open `http://127.0.0.1:4178/experimental/vision-calibration/replay.html`. Use a fixed side view, choose a clip with one shot, mark the four corners and start playback just before the launch. The page processes clips locally and reports mapped coordinates and missed frame callbacks.

Before connecting the harness to the wizard, validate the result on labeled A55 clips and verify shot timing. The supplied frame adapter begins analysis in `detectShot()`, so arming alone does not collect frames before a shot.
