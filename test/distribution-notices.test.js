import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { copyDistributionNotices, verifyDistributionNotices } from "../scripts/distribution-notices.mjs";

test("bundles always keep notices and only include a license supplied by the checkout", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "nova-distribution-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const output = path.join(root, "output");
  await mkdir(output);
  await writeFile(path.join(root, "THIRD_PARTY_NOTICES.md"), "Third-party notices");
  await copyDistributionNotices(root, output);
  await verifyDistributionNotices(root, output);

  await writeFile(path.join(output, "LICENSE"), "Stale license");
  await assert.rejects(() => verifyDistributionNotices(root, output), /LICENSE does not match/);

  await writeFile(path.join(root, "LICENSE"), "Current license");
  await copyDistributionNotices(root, output);
  await verifyDistributionNotices(root, output);

  await writeFile(path.join(output, "THIRD_PARTY_NOTICES.md"), "Stale notices");
  await assert.rejects(() => verifyDistributionNotices(root, output), /current nonempty third-party notices/);
});
