#!/usr/bin/env node
// Checks that a skill folder survives a skills.sh pack: packs omit binary
// files and any single file of 2 MB or more, so the skill must be small
// plain-text files only, with a SKILL.md that has name and description.
//
//   node tools/check-skill.mjs skills/mr-report
import { lstat, readdir, readFile } from "node:fs/promises";
import { extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const LIMIT = 2_000_000;
const TEXT_TYPES = new Set([
  ".md",
  ".mjs",
  ".js",
  ".css",
  ".html",
  ".json",
  ".svg",
  ".map",
]);

/**
 * @param {string} dir the skill folder (the one holding SKILL.md)
 * @returns {Promise<{ path: string; problem: string }[]>}
 */
export async function checkSkill(dir) {
  /** @type {{ path: string; problem: string }[]} */
  const problems = [];
  const files = await walk(dir, dir, problems);

  if (!files.includes("SKILL.md")) {
    problems.push({ path: ".", problem: "SKILL.md not found" });
  } else if (!hasNameAndDescription(await readFile(join(dir, "SKILL.md"), "utf8"))) {
    problems.push({
      path: "SKILL.md",
      problem: "SKILL.md is missing name or description frontmatter",
    });
  }
  return problems;
}

/**
 * Lists regular files under `current` relative to `root`, recording size,
 * type and symlink problems on the way.
 * @param {string} root
 * @param {string} current
 * @param {{ path: string; problem: string }[]} problems
 * @returns {Promise<string[]>}
 */
async function walk(root, current, problems) {
  /** @type {string[]} */
  const files = [];
  const entries = await readdir(current, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = join(current, entry.name);
    const path = relative(root, full).split(sep).join("/");
    const stat = await lstat(full);
    if (stat.isSymbolicLink()) {
      problems.push({ path, problem: "is a symlink" });
    } else if (stat.isDirectory()) {
      files.push(...(await walk(root, full, problems)));
    } else {
      files.push(path);
      if (!TEXT_TYPES.has(extname(entry.name).toLowerCase())) {
        problems.push({ path, problem: "is not an allowed text file type" });
      }
      if (stat.size >= LIMIT) {
        problems.push({
          path,
          problem: `is ${LIMIT} bytes or larger (${stat.size} bytes)`,
        });
      }
    }
  }
  return files;
}

/** @param {string} text */
function hasNameAndDescription(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!match) return false;
  const front = match[1];
  return /^name:\s*\S/m.test(front) && /^description:\s*\S/m.test(front);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  if (!dir) {
    console.error("usage: node tools/check-skill.mjs <skill dir>");
    process.exit(2);
  }
  const problems = await checkSkill(dir);
  if (problems.length > 0) {
    for (const { path, problem } of problems) console.error(`${path}: ${problem}`);
    process.exit(1);
  }
  const count = (await walk(dir, dir, [])).length;
  console.log(`ok: ${count} files`);
}
