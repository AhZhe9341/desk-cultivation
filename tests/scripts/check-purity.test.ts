import { describe, expect, it } from "vitest";
import { findPurityViolations } from "../../scripts/check-purity.mjs";

describe("check-purity", () => {
  it("allows pure TypeScript domain logic", () => {
    const code = [
      "export function gainQi(base: number, multiplier: number): number {",
      "  return Math.max(0, base * multiplier);",
      "}",
    ].join("\n");

    expect(findPurityViolations(code, "src/core/sample.ts")).toEqual([]);
  });

  it("ignores forbidden words inside comments", () => {
    const code = [
      "// Sliding window check avoids Date.now() and Math.random()",
      "/* document and window are not accessed; @tauri-apps stays outside */",
      "export const windowMs = 250;",
    ].join("\n");

    expect(findPurityViolations(code, "src/core/sample.ts")).toEqual([]);
  });

  it("flags Date.now, Math.random, DOM globals, Tauri imports, and node builtins", () => {
    const code = [
      'import { invoke } from "@tauri-apps/api/core";',
      'import fs from "node:fs";',
      "export const now = Date.now();",
      "export const roll = Math.random();",
      "export const w = window.innerWidth;",
      "export const d = document.title;",
      "void [invoke, fs, now, roll, w, d];",
    ].join("\n");

    const rules = findPurityViolations(code, "src/core/bad.ts").map((v) => v.rule);
    expect(rules).toEqual([
      "no-tauri-import",
      "no-node-builtin",
      "no-date-now",
      "no-math-random",
      "no-dom-window",
      "no-dom-document",
    ]);
  });

  it("reports accurate 1-based line numbers after block comments", () => {
    const code = ["/* line 1", " * line 2", " */", "export const bad = Date.now();"].join("\n");

    const violations = findPurityViolations(code, "src/core/lines.ts");
    expect(violations).toHaveLength(1);
    expect(violations[0]?.line).toBe(4);
  });
});
