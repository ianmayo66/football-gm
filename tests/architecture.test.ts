// Codebase rules from specs/00-README.md section 2.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe("codebase rules", () => {
  it("core/ never imports from ui/, worker/ or storage/ (spec 11 acceptance check 8)", () => {
    const offenders = sourceFiles(join(root, "src/core")).filter((file) =>
      /from\s+["'][^"']*\/(ui|worker|storage)(\/|["'])/.test(readFileSync(file, "utf8")),
    );
    expect(offenders.map((f) => relative(root, f))).toEqual([]);
  });

  it("nothing calls Math.random()", () => {
    const files = [...sourceFiles(join(root, "src")), ...sourceFiles(join(root, "scripts"))];
    const offenders = files.filter((file) => /Math\.random\s*\(/.test(readFileSync(file, "utf8")));
    expect(offenders.map((f) => relative(root, f))).toEqual([]);
  });
});

describe("UI rules (specs/11-ui.md section 1)", () => {
  it("screens never run game rules: ui/ imports core/ for types only", () => {
    const offenders = sourceFiles(join(root, "src/ui")).filter((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .some((line) => /^import\s+(?!type\b)[^;]*from\s+["'][^"']*\/core\//.test(line)),
    );
    expect(offenders.map((f) => relative(root, f))).toEqual([]);
  });
});
