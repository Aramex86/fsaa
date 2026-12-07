/* fsaa/lib/download.mjs — degit-style fetch of a template repo tarball (zero deps).
   Downloads the codeload tar.gz, extracts with the system `tar` (ships with
   Linux, macOS, Windows 10+), then moves the tarball's root folder to the target dir. */
import { mkdtempSync, mkdirSync, readdirSync, writeFileSync, rmSync, renameSync, cpSync, existsSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fetchFile } from "./net.mjs";

export const TEMPLATES = {
  next: { repo: "Aramex86/fsaa-next", label: "Next.js App Router" },
  vite: { repo: "Aramex86/fsaa-vite", label: "plain React (Vite + react-router)" },
};

export function templateLabel(template) {
  return TEMPLATES[template]?.label ?? template;
}

/** Download template@main and unpack its root folder contents into targetDir. */
export async function fetchTemplate(template, targetDir, { merge = false } = {}) {
  const t = TEMPLATES[template];
  if (!t) throw new Error(`unknown template "${template}"`);
  const tmp = mkdtempSync(join(tmpdir(), "fsaa-template-"));
  try {
    const tgz = join(tmp, "template.tar.gz");
    writeFileSync(tgz, await fetchFile(TARBALL_URL(t.repo)));
    const x = join(tmp, "x");
    mkdirSync(x, { recursive: true });
    const r = spawnSync("tar", ["-xzf", tgz, "-C", x], { stdio: "pipe" });
    if (r.status !== 0) {
      const msg = (r.stderr || "tar not found on PATH").toString().trim().slice(0, 160);
      throw new Error(`tar extract failed: ${msg}`);
    }
    const entries = readdirSync(x).filter((e) => e !== "pax_global_header");
    if (entries.length !== 1) throw new Error("unexpected tarball layout");
    const root = join(x, entries[0]);
    if (!statSync(root).isDirectory()) throw new Error("tarball root is not a directory");
    moveDir(root, targetDir, { merge });
    return t.repo;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const TARBALL_URL = (repo) => `https://codeload.github.com/${repo}/tar.gz/refs/heads/main`;

function moveDir(src, dest, { merge = false } = {}) {
  // dest must not exist as a NON-EMPTY directory unless merging: rename would
  // nest (same for `mv`, `move`, cp fallback). Two allowed cases:
  //   - empty existing dir  → `fsaa .` in a fresh folder
  //   - merge (--force)     → `fsaa . --force`: template lands on top, other files stay
  if (existsSync(dest)) {
    const left = readdirSync(dest).filter((e) => e !== ".git" && e !== ".gitignore");
    if (left.length > 0 && !merge) {
      throw new Error(
        `destination already exists: ${dest}\n` +
        `  (safeguard: refuse to overwrite; run fsaa in an empty or non-existent directory)`,
      );
    }
    cpSync(src, dest, { recursive: true });
    rmSync(src, { recursive: true, force: true });
    return;
  }
  // fs-only move: rename first, cpSync fallback for anything Windows throws at
  // a freshly-extracted dir on rename (EXDEV cross-device, EPERM/EBUSY from an
  // antivirus/indexing scan holding a handle). Copy-then-cleanup self-heals all.
  try {
    renameSync(src, dest);
    return;
  } catch (err) {
    if (!["EXDEV", "EPERM", "EACCES", "EBUSY", "ENOTEMPTY", "EISDIR"].includes(err?.code)) throw err;
  }
  cpSync(src, dest, { recursive: true });
  rmSync(src, { recursive: true, force: true });
}