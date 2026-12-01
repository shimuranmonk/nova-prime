# Dormant vision calibration harness

The engineering handover archive supplies these two browser modules. The controller manages a camera stream, maps table coordinates, and validates shot IDs and confidence. The frame adapter passes frames to a tracking function supplied by its caller.

The app has no imports or routes for this harness, and the production build excludes this directory. Auto Calibration remains disabled. The handover's wizard and bootstrap patches were left unapplied. Run the imported controller test with `npm test`. It uses a mock camera stream.

Before connecting the harness to the wizard, implement and validate the Galaxy A55 tracker and verify shot timing. The supplied frame adapter begins analysis in `detectShot()`, so arming alone does not collect frames before a shot.
