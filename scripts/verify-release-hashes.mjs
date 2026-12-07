import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const v3Commit = "689b283921a6b97e5ecd91707ed7fa0cb568e794";
const v4Commit = "7e8e96a4e430602140463dcac8311dc4d2efa899";
const v5Commit = "10b6968f163b8ab71c4b3b2bb07610c9202da6fe";

const v3Manifest = [
  ["contracts/budget/budget.gno", "5324a9c158b297c86da2bdec61235ffdc4f6ee881ef04554f0506fffa699c054"],
  ["contracts/budget/presentation.gno", "7d155cb77c5ff98870bf789cd024da5ebcc630cae4f4d81cd2f2e457945db202"],
  ["contracts/treasury/treasury.gno", "09e35a48b9555bda73755b60b2df053945066368c358e603d419bf7a765659ef"],
  ["contracts/treasury/views.gno", "5ffaf16e4b96a047a07fb07fabcc9ad69231b33bdd6cc7c3509c64c934a2affe"],
  ["contracts/treasury/render.gno", "ff763432c4ff182f545258bbb9fecd3170c5dd74011f0649d475b26c7f9ba897"],
  ["contracts/maintenance/maintenance.gno", "1070109e3cf1c3ca5b6a97d3d5217d9b2a2bd2185c8577936151e4fa389d0a5e"],
  ["contracts/reimbursements/reimbursements.gno", "f0f9c0fe5801e8daa51d1ebff03499260f30d28fdd66817c045279cd6e8d926a"],
  ["contracts/optimistic/optimistic.gno", "5ce805d6cc12bfe42df451b185391c45d6341951ed14d30c731180060c1ec4d3"],
];

const v4Manifest = [
  ["contracts/budget/budget.gno", "b4eff15e1d822d677c524e2112fb08cf93612871fe5d46684d30caf587f742c0"],
  ["contracts/budget/presentation.gno", "6d7c2546117e9c00436bc83d1240febca15d9e94a9f76458b9a9b013fe295eca"],
  ["contracts/treasury/treasury.gno", "8cfd4cc679d0ecd88487387e95fe10fbf95813830d7c5346eda9a7340fa7c75b"],
  ["contracts/treasury/funding.gno", "1689f0e1f2d0e8e25d28546e6f0e8236828a99987eb27a8ae98abad1999f4fcb"],
  ["contracts/treasury/governance.gno", "86925c148ece1b647a87234d8cebe14871ac5cf5073155fcae842a0bff9a7ffe"],
  ["contracts/treasury/views.gno", "fa4093ec1032594816a5ac598e6ab4cef797836c4229901280c5b8c6c5867235"],
  ["contracts/treasury/render.gno", "26403dfe8d55c822ea156df56a5320f6498607a685e2c04e1e99570cf010da77"],
  ["contracts/maintenance/maintenance.gno", "0215ecf229e67d169fefb56475770815d793322b7ba0b5f058b252265fab21a6"],
  ["contracts/reimbursements/reimbursements.gno", "ec009c17bf9d4bb6b02dfd60be192051a0f19d31b6f35873624f79dea1c5897c"],
  ["contracts/optimistic/optimistic.gno", "d5d8d8eb609709da09b314bb5dbcc3826f6dc7f95f7e7276ad398c3f0d9831bd"],
  ["examples/custom_policy/custom_policy.gno", "914dfe910c1d95c4616d7690041118eea2e17383fd25f9a0085c15c842bb0f72"],
  ["examples/dao_sponsor/dao_sponsor.gno", "14ef9ea8c00c91eb88b1b727ef4a1133b2f704dcd7dd6bd2150bfa92796d1a3c"],
];

// Release 5 on Onyx (deployed 7 December 2026, blocks 1670512-1670597), matched to vm/qfile after LF normalization.
const v5Manifest = [
  ["contracts/budget/budget.gno", "683c74795c8c1a83dd9000787db43574a3d8fb580c4c06e3b3ebef4b1772c830"],
  ["contracts/budget/presentation.gno", "ab83fb89473e04ae16ee96be9e3f443816ba5aba14ab75a8b563e948857b88e7"],
  ["contracts/treasury/funding.gno", "26e1444eab8aba3c41d85737259c01d838cd20794ce115decc7152ffc86080e5"],
  ["contracts/treasury/governance.gno", "32d468909bb133b9756f0c391cdbe30c8c6da8a0a4617f67ecbfab8751a4dc64"],
  ["contracts/treasury/render.gno", "37d38398b75d82854c1a41334f9b20de6dbb41b2a19b3fe6be2b9cf966ce687b"],
  ["contracts/treasury/treasury.gno", "1d4d1aa894cfc6fdbd060bb7cdece31cf22f2777d715f3e2a7404ca1dd631a68"],
  ["contracts/treasury/views.gno", "9b706ff3b83dd2032600ffc4ceaeec13549318b33655864720f94c8229fe6c13"],
  ["contracts/maintenance/maintenance.gno", "2348975725f1b2d1c258aa93fb7256f71be3b28a8930703e10ee8c7d670bd0f8"],
  ["contracts/reimbursements/reimbursements.gno", "3c7eaad9ff1ea1b6284b09e3d7cda2b6fd3ea61be7ea18e31ae04c64b0c49746"],
  ["contracts/optimistic/optimistic.gno", "6a3f7cdd00e87277291c919b8d080e83c13a73061d2757a655f7399a44184be0"],
  ["contracts/escalation/escalation.gno", "68934ecba6ea6eb8ddab7f54851f09b1b9f83287218cb377bd49d4627c806aab"],
  ["examples/custom_policy/custom_policy.gno", "db60a627defcf1f5f2cd75a6aae2e8f18942cde13d4a042a4da50964be45e8c7"],
  ["examples/dao_sponsor/dao_sponsor.gno", "c6e9fb44e16f11e23be9b7dca28b9ba364a81018348d30b6d683c23ef615b74e"],
];

function sha256Lf(contents) {
  const normalized = contents.toString("utf8").replace(/\r\n?/g, "\n");
  return createHash("sha256").update(normalized, "utf8").digest("hex");
}

function verifyManifest(name, manifest, readSource) {
  let failures = 0;
  for (const [relativePath, expected] of manifest) {
    let actual;
    try {
      actual = sha256Lf(readSource(relativePath));
    } catch {
      console.error(`${name}: unable to read ${relativePath}`);
      failures += 1;
      continue;
    }
    if (actual !== expected) {
      console.error(`${name}: ${relativePath}`);
      console.error(`  expected ${expected}`);
      console.error(`  received ${actual}`);
      failures += 1;
    }
  }
  return failures;
}

function verifySnapshot(commit, manifest) {
  return verifyManifest(commit, manifest, (relativePath) =>
    execFileSync("git", ["show", `${commit}:${relativePath}`], { cwd: repositoryRoot }),
  );
}

const failures = verifySnapshot(v3Commit, v3Manifest) + verifySnapshot(v4Commit, v4Manifest) +
  verifySnapshot(v5Commit, v5Manifest) +
  verifyManifest("v5 checkout", v5Manifest, (relativePath) => readFileSync(resolve(repositoryRoot, relativePath)));

if (failures > 0) {
  console.error(`${failures} release hash check${failures === 1 ? "" : "s"} failed.`);
  process.exitCode = 1;
} else {
  console.log(`Verified ${v3Manifest.length} v3 files from ${v3Commit}.`);
  console.log(`Verified ${v4Manifest.length} v4 files from ${v4Commit}.`);
  console.log(`Verified ${v5Manifest.length} v5 files from ${v5Commit}.`);
  console.log(`Verified ${v5Manifest.length} v5 files in the current checkout against the Onyx deployment.`);
}
