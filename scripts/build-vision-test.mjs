import { cp, readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const name = process.argv[2] ?? "dist-vision-test";
if (!/^dist-vision-[a-z0-9-]+$/.test(name)) throw new Error("Use a dedicated dist-vision-* directory");
const dist = path.join(root, name);
const run = (script) => execFileSync(process.execPath, [script, name], { cwd: root, stdio: "inherit" });
run("scripts/build.mjs");
const vision = "experimental/vision-calibration";
for (const file of ["camera-session.js", "a55-ball-tracker.js", "frame-vision-detector.js", "vision-calibration-controller.js", "replay.js", "replay.html"]) {
  await cp(path.join(root, vision, file), path.join(dist, vision, file));
}
const bootstrap = path.join(dist, "src/app/bootstrap.js");
const original = await readFile(bootstrap, "utf8");
const entry = "const calibrationWizard = createCalibrationWizard({";
if (original.split(entry).length !== 2) throw new Error("Wizard entry changed");
await writeFile(bootstrap, 'import { createCameraSession } from "../../experimental/vision-calibration/camera-session.js";\n' + original.replace(entry, entry + "\n  createCamera: createCameraSession,"));
const metadata = path.join(dist, "build-meta.json");
const meta = JSON.parse(await readFile(metadata, "utf8"));
const base = meta.version;
meta.version += "-vision-test.1";
meta.distribution = "vision-field-test";
await writeFile(metadata, JSON.stringify(meta, null, 2));
const index = path.join(dist, "index.html");
await writeFile(index, (await readFile(index,"utf8")).replace('content="'+base+'"','content="'+meta.version+'"'));
await cp(path.join(root,"docs/VISION_FIELD_TEST.md"),path.join(dist,"VISION_FIELD_TEST.md"));
run("scripts/verify.mjs");
execFileSync(process.platform === "win32" ? "python" : "python3", ["scripts/package-release.py", meta.version, name], { cwd: root, stdio:"inherit" });
