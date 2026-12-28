import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/;

function readUtf8(relPath) {
  return readFileSync(resolve(process.cwd(), relPath), "utf8");
}

function writeUtf8(relPath, content) {
  writeFileSync(resolve(process.cwd(), relPath), content, "utf8");
}

function updateJsonVersion(relPath, nextVersion) {
  const raw = readUtf8(relPath);
  const parsed = JSON.parse(raw);
  const prevVersion = parsed.version;
  if (typeof prevVersion !== "string") {
    throw new Error(`${relPath} does not contain a string "version" field.`);
  }
  parsed.version = nextVersion;
  writeUtf8(relPath, `${JSON.stringify(parsed, null, 2)}\n`);
  return prevVersion;
}

function updateCargoPackageVersion(relPath, nextVersion) {
  const raw = readUtf8(relPath);
  const lines = raw.split(/\r?\n/);
  let inPackage = false;
  let prevVersion = null;

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith("[")) {
      inPackage = trimmed === "[package]";
      continue;
    }
    if (inPackage) {
      const match = /^version\s*=\s*"([^"]+)"/.exec(trimmed);
      if (match !== null) {
        prevVersion = match[1];
        lines[i] = lines[i].replace(`"${prevVersion}"`, `"${nextVersion}"`);
        break;
      }
    }
  }

  if (prevVersion === null) {
    throw new Error(`Could not find [package] version in ${relPath}.`);
  }
  writeUtf8(relPath, lines.join("\n"));
  return prevVersion;
}

function main() {
  const rawArg = process.argv[2] ?? "";
  const nextVersion = rawArg.replace(/^v/, "");
  if (!SEMVER_RE.test(nextVersion)) {
    console.error("Usage: node scripts/bump-version.mjs <X.Y.Z>");
    process.exit(1);
  }

  const changelog = readUtf8("CHANGELOG.md");
  if (!changelog.includes(`## [${nextVersion}]`)) {
    console.error(
      `[bump-version] CHANGELOG.md is missing a "## [${nextVersion}]" section. Update it first.`,
    );
    process.exit(1);
  }

  const prevPkg = updateJsonVersion("package.json", nextVersion);
  const prevTauri = updateJsonVersion("src-tauri/tauri.conf.json", nextVersion);
  const prevCargo = updateCargoPackageVersion("src-tauri/Cargo.toml", nextVersion);

  console.log(
    `[bump-version] Updated to ${nextVersion} ` +
      `(package.json: ${prevPkg}, tauri.conf.json: ${prevTauri}, Cargo.toml: ${prevCargo})`,
  );
  console.log(
    "[bump-version] Refresh lockfiles: npm install --package-lock-only && " +
      "cargo check --manifest-path src-tauri/Cargo.toml",
  );
}

main();
