import { cp, readFile } from "node:fs/promises";
import path from "node:path";

const noticesFile = "THIRD_PARTY_NOTICES.md";
const licenseFile = "LICENSE";

async function readOptionalLicense(directory) {
  try {
    return await readFile(path.join(directory, licenseFile));
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    return null;
  }
}

export async function copyDistributionNotices(root, output) {
  await cp(path.join(root, noticesFile), path.join(output, noticesFile));
  if (await readOptionalLicense(root) !== null) {
    await cp(path.join(root, licenseFile), path.join(output, licenseFile));
  }
}

export async function verifyDistributionNotices(root, output) {
  const sourceNotices = await readFile(path.join(root, noticesFile));
  const builtNotices = await readFile(path.join(output, noticesFile));
  if (!sourceNotices.toString("utf8").trim() || !sourceNotices.equals(builtNotices)) {
    throw new Error("Bundle must include the current nonempty third-party notices");
  }
  const sourceLicense = await readOptionalLicense(root);
  const builtLicense = await readOptionalLicense(output);
  if (sourceLicense ? !builtLicense?.equals(sourceLicense) : builtLicense !== null) {
    throw new Error("Bundle LICENSE does not match the source checkout");
  }
}
