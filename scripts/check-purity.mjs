import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FORBIDDEN_RULES = [
  { name: "no-date-now", pattern: /\bDate\.now\b/ },
  { name: "no-math-random", pattern: /\bMath\.random\b/ },
  { name: "no-tauri-import", pattern: /@tauri-apps\b/ },
  { name: "no-node-builtin", pattern: /\bnode:/ },
  { name: "no-dom-window", pattern: /\bwindow\b/ },
  { name: "no-dom-document", pattern: /\bdocument\b/ },
];

/**
 * Strip JS/TS single-line and block comments while preserving line count and string literals.
 */
export function stripComments(source) {
  let out = "";
  let i = 0;
  let state = "code"; // code | single | double | template | line_comment | block_comment

  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];

    if (state === "code") {
      if (ch === "/" && next === "/") {
        state = "line_comment";
        out += "  ";
        i += 2;
      } else if (ch === "/" && next === "*") {
        state = "block_comment";
        out += "  ";
        i += 2;
      } else {
        if (ch === "'") state = "single";
        else if (ch === '"') state = "double";
        else if (ch === "`") state = "template";
        out += ch;
        i += 1;
      }
    } else if (state === "line_comment") {
      if (ch === "\n") {
        state = "code";
        out += "\n";
      } else {
        out += " ";
      }
      i += 1;
    } else if (state === "block_comment") {
      if (ch === "*" && next === "/") {
        state = "code";
        out += "  ";
        i += 2;
      } else {
        out += ch === "\n" ? "\n" : " ";
        i += 1;
      }
    } else {
      // inside string/template literal
      if (ch === "\\" && next !== undefined) {
        out += ch + next;
        i += 2;
      } else {
        if (
          (state === "single" && ch === "'") ||
          (state === "double" && ch === '"') ||
          (state === "template" && ch === "`")
        ) {
          state = "code";
        }
        out += ch;
        i += 1;
      }
    }
  }
  return out;
}

export function findPurityViolations(source, file) {
  const cleaned = stripComments(source);
  const lines = cleaned.split(/\r?\n/);
  const violations = [];

  for (let idx = 0; idx < lines.length; idx += 1) {
    const lineText = lines[idx] ?? "";
    for (const rule of FORBIDDEN_RULES) {
      if (rule.pattern.test(lineText)) {
        violations.push({
          file,
          line: idx + 1,
          rule: rule.name,
          snippet: lineText.trim(),
        });
      }
    }
  }
  return violations;
}

async function listTsFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const result = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      result.push(...(await listTsFiles(full)));
    } else if (entry.isFile() && /\.(ts|mts|cts|tsx)$/.test(entry.name)) {
      result.push(full);
    }
  }
  return result;
}

async function main() {
  const targetDir = path.resolve(process.cwd(), "src/core");
  let files;
  try {
    files = await listTsFiles(targetDir);
  } catch (err) {
    if (err && typeof err === "object" && "code" in err && err.code === "ENOENT") {
      console.log("[check-purity] src/core does not exist yet — skipped (expected before Task 6).");
      return;
    }
    throw err;
  }

  const allViolations = [];
  for (const file of files) {
    const content = await readFile(file, "utf8");
    const rel = path.relative(process.cwd(), file);
    allViolations.push(...findPurityViolations(content, rel));
  }

  if (allViolations.length > 0) {
    console.error(`[check-purity] Found ${allViolations.length} purity violation(s):`);
    for (const v of allViolations) {
      console.error(`  ${v.file}:${v.line} [${v.rule}] ${v.snippet}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log(`[check-purity] OK (${files.length} file(s) scanned in src/core).`);
}

const isEntrypoint =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  main().catch((err) => {
    console.error("[check-purity] Fatal error:", err);
    process.exitCode = 2;
  });
}
