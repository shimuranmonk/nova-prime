# Galaxy A55 camera calibration field test

The vision-test ZIP adds camera observation to Standard and Complete. Manual is the default. Ordinary builds keep Auto disabled. The existing robot connection, one-ball Fire and Stop controls, planner and profile fitter are shared. Physical calibration and MSYNC verification remain open.

## Run a session

Extract this ZIP to a separate folder. Use the existing Android local server and open the test folder in Chrome on localhost, or use HTTPS. Confirm the build version ends in vision-test.1. Keep the robot centered for this build. For a first session, back up the existing profile or leave the test profile unsaved.

1. Mount the A55 where both player-side sidelines, the end line, net and bounce are visible. Place a marker at a measured interior point before opening the camera. Record its x from the center line (right positive) and y from the player end line toward the net.
2. Choose Auto Calibration and allow the rear camera. On the setup image tap the player's left end corner, right end corner, right net intersection and left net intersection. Check the outline. Tap the interior marker and compare its displayed coordinates with your measurement. Retake the setup if they disagree. Confirm the check, then remove the marker without moving the camera. Reopen setup after moving the mount or changing zoom.
3. Select Standard or Complete. Each Fire tap waits for a camera frame before the existing one-ball command. Review the marked frame and table coordinates. Record the point, correct it, select a miss, or discard and repeat. If the camera misses the ball, enter the observed result manually. A candidate never advances the planner by itself.
4. Export session evidence before closing or saving. The JSON contains the map, marker reading, original estimates, frame counts and reviewed outcomes. Discarded candidates remain available for comparison. Camera images are shown temporarily. Use the replay page at experimental/vision-calibration/replay.html with separately recorded clips.
5. For the initial trials, compare several observed bounces at different speeds and table locations with independent marks. Record speed, lighting, camera placement, misses and coordinate error. Confidence and landing accuracy on the A55 remain unvalidated.

## Rebuild

From the repository root run node scripts/build-vision-test.mjs in a clean checkout. It generates the dedicated dist-vision-test directory and verifies the ZIP. The default build excludes the experiment. See [continuation](CONTINUATION.md) and [handover](HANDOVER.md).
