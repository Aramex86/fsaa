/* fsaa/lib/init.mjs — fsaa init: scaffold an app from an official FSAA starter. */
import { existsSync, readFileSync, writeFileSync, rmSync, statSync, readdirSync } from "node:fs";
import { join, resolve, basename } from "node:path";
import { spawnSync } from "node:child_process";
import { fetchTemplate, TEMPLATES, templateLabel } from "./download.mjs";
import { prompt } from "./cli.mjs";
import { normalizeName } from "./names.mjs";

export async function initCmd({ flags, interactive }) {
  console.log("> FSAA init — Feature-Sliced Atomic Architecture\n");

  let name = flags.name;
  let template = flags.template;

  // create-app convention, part 2: a bare "." scaffolds INTO the current
  // directory (create-vite/create-next-app behaviour) — the folder name
  // becomes the package name instead of creating ././.
  const intoCwd = name === "." || name === "./";
  if (intoCwd) {
    name = basename(process.cwd());
    console.log(`  (name from the current directory: ${name})`);
  }

  if (!name && interactive) name = await prompt("App name [my-app]: ", "my-app");
  if (!template && interactive) {
    const answer = await prompt("Template — 1) next (Next.js App Router)  2) vite (plain React) [next]: ", "next");
    template = answer.startsWith("2") ? "vite" : "next";
  }
  if (!interactive && (!name || !template)) {
    console.log("  (no TTY — defaults applied: name=my-app, template=next; pin them with --name/--template)");
  }
  if (name === true || template === true) {
    const e = new Error("--name and --template need values: fsaa init --name my-app --template vite");
    e.userError = true;
    throw e;
  }
  name = name || "my-app";
  template = template || "next";
  const manager = "pnpm"; // contract pin (single-lockfile rule lives on pnpm)

  // wrong answers made impossible, not rejected: normalize the name ALWAYS —
  // the old lowercase-only gate skipped names that pass `^[a-z0-9][a-z0-9._-]*$`
  // yet still fail validation (trailing "-" / "." e.g. "my-app-") and names
  // that would never turn kebab-case ("pay_on"). normalizeName is idempotent
  // on already-valid names, so running it unconditionally changes nothing there.
  if (typeof name === "string") {
    const fixed = normalizeName(name);
    if (fixed && fixed !== name) {
      console.log(`  (name normalized: ${name} -> ${fixed})`);
      name = fixed;
    }
  }

  if (typeof flags.dir !== "undefined" && typeof flags.dir !== "string") {
    throw new Error("--dir needs a value: fsaa init --dir ./somewhere");
  }
  validate(name, template);

  const dest = intoCwd ? resolve(flags.dir || ".") : resolve(flags.dir || ".", name);
  if (intoCwd) {
    // never rm the cwd: refuse a non-empty one unless the user explicitly asks
    // to lay the template on top (--force = create-vite's "ignore files and continue")
    const left = readdirSync(dest).filter((e) => e !== ".git" && e !== ".gitignore");
    if (left.length > 0) {
      if (!flags.force) {
        const shown = left.slice(0, 5).join(", ") + (left.length > 5 ? ", …" : "");
        console.error(
          `fsaa: current directory is not empty (${left.length} item${left.length === 1 ? "" : "s"}: ${shown})\n` +
          `  add --force to lay the template on top (existing files stay put; same-name files are replaced),\n` +
          `  via npm create pass it after --, or npm eats the flag:\n` +
          `    npm create fsaa@latest . -- --force\n` +
          `  or scaffold into a new folder: fsaa init <name>`,
        );
        return 1;
      }
      console.log(`  (--force: laying the template on top of ${left.length} existing item${left.length === 1 ? "" : "s"} — nothing is deleted)`);
    }
  } else if (existsSync(dest)) {
    if (!flags.force) {
      console.error(`fsaa: directory already exists: ${dest} (add --force to use an EMPTY directory; non-existing is preferred)`);
      return 1;
    }
    if (!statSync(dest).isDirectory()) {
      console.error(`fsaa: --force target is not a directory: ${dest}`);
      return 1;
    }
    const left = readdirSync(dest).filter((e) => e !== ".git" && e !== ".gitignore");
    if (left.length > 0) {
      console.error(`fsaa: refusing --force: directory is not empty: ${dest} (${left.length} items) — move away or delete them yourself`);
      return 1;
    }
    rmSync(dest, { recursive: true });
  }

  console.log(`  template: ${templateLabel(template)}`);
  console.log(`  manager:  pnpm (contract)`);
  console.log(`  target:   ${dest}\n`);

  console.log("> downloading template (codeload tarball)…");
  await fetchTemplate(template, dest, { merge: intoCwd });
  stamp(dest, { template });

  console.log("> renaming project…");
  const pkgPath = join(dest, "package.json");
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
  pkg.name = name;
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");

  // Windows: pnpm ships as pnpm.cmd, and Node ≥18.20 REFUSES to spawn .cmd/.bat
  // without the shell option (EINVAL). So: .cmd name + shell on win32.
  const win = process.platform === "win32";
  const pnpmBin = win ? "pnpm.cmd" : "pnpm";
  console.log("> installing dependencies (this may take a minute)…");
  // With shell:true a missing pnpm does NOT set r.error — cmd.exe prints
  // "'pnpm.cmd' is not recognized" and exits non-zero. Probe first so the
  // npx fallback triggers on a real "pnpm missing", not on an install failure.
  const probe = spawnSync(pnpmBin, ["--version"], { cwd: dest, stdio: "ignore", shell: win });
  const pnpmMissing = Boolean(probe.error) || probe.status !== 0;
  let r = pnpmMissing
    ? { error: new Error("pnpm not found") }
    : spawnSync(pnpmBin, ["install"], { cwd: dest, stdio: "inherit", shell: win });
  if (r.error) {
    // pnpm missing from PATH — recover INSTEAD of nagging: run the pinned
    // version through npx (npx exists wherever this CLI already runs).
    const pinned = (pkg.packageManager || "pnpm@10.34.9").split("@")[1] || "10.34.9";
    const npxBin = win ? "npx.cmd" : "npx";
    console.log(`  pnpm not on PATH — running the pinned pnpm@${pinned} through npx…`);
    r = spawnSync(npxBin, ["-y", `pnpm@${pinned}`, "install"], { cwd: dest, stdio: "inherit", shell: win });
    if (r.error) {
      console.error(`\nfsaa: could not install dependencies automatically (npx unavailable).\n  recover by hand:  cd ${dest} && corepack enable && pnpm install\n  (or: cd ${dest} && npm exec -y pnpm@${pinned} install)`);
      const e = new Error("install failed");
      e.userError = true;
      throw e;
    }
  }
  if (r.status !== 0) {
    console.error(`fsaa: dependency install failed — the template files are in place.
  recover by hand:  cd ${dest} && pnpm install
  (re-running fsaa init will refuse the non-empty dir; the files are all there)`);
    return 1;
  }
  // single-lockfile contract: the template ships pnpm-lock.yaml — an npm install
  // adds package-lock.json next to it, which makes drift-check red. Keep exactly one.
  const otherLock = join(dest, "package-lock.json");
  if (existsSync(otherLock)) rmSync(otherLock);

  console.log("\n> running the contract drift-check as proof…");
  const dc = spawnSync("node", ["scripts/check-agents-md.mjs"], { cwd: dest, stdio: "inherit" });
  if (dc.status !== 0) {
    console.error("fsaa: drift-check is red after init — report this: https://github.com/Aramex86/fsaa/issues");
    return 1;
  }

  gitInit(dest, "feat/init", nameSafe(dest));

  console.log(`\n${"=".repeat(52)}`);
  console.log(`  ✔ ${name} is ready (${templateLabel(template)}) — dependencies are installed`);
  // Vite-style relative next command (Windows users can paste it as-is);
  // the absolute path goes in parentheses for orientation.
  console.log(intoCwd
    ? `  Now run:\n\n    ${manager} run dev\n`
    : `  Now run:\n\n    cd ${name}\n    ${manager} run dev\n`);
  console.log(`  (project created at ${dest})`);
  console.log(`  agent contract: AGENTS.md · skills: agents/`);
  console.log(`  generate slices: ${manager === "pnpm" ? "pnpm exec" : "npx"} fsaa g <slice-name> (or: npx create-fsaa g <slice-name>)`);
  console.log(`${"-".repeat(52)}`);
  console.log(`  no pnpm on PATH? enable the one bundled with Node (one-time, no global install):`);
  console.log(`    corepack enable`);
  console.log(`  or always prefix pnpm with the pinned version:`);
  console.log(`    npx -y ${pkg.packageManager || "pnpm@10.34.9"} <command>`);
  console.log(`=`.repeat(52));
  return 0;
}

export function validate(name, template) {
  if (!TEMPLATES[template]) {
    const e = new Error(`unknown template "${template}" — choose: ${Object.keys(TEMPLATES).join(" | ")}`);
    e.userError = true;
    throw e;
  }
  // npm/pnpm require lowercase package names; a strict lowercase regex also
  // keeps the project folder name predictable (no /i flag deliberately).
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(name)) {
    const e = new Error(`invalid app name "${name}" — could not normalize to a valid one (lowercase letters, digits, dots, dashes, underscores only)\n  try: fsaa init --name $(echo ${name} | tr 'A-Z ' 'a-z-')`);
    e.userError = true;
    throw e;
  }
  // Windows: trailing dots/space vanish in paths; reserved device names break mkdir.
  if (/[.\s-]$/.test(name) || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name)) {
    const e = new Error(`invalid app name "${name}" — no trailing dot/space/dash, and no Windows reserved names (con, prn, aux, nul, com1..9, lpt1..9)`);
    e.userError = true;
    throw e;
  }
}

function stamp(dest, { template }) {
  writeFileSync(join(dest, ".fsaa.json"), JSON.stringify({ fsaa: "0.1.0", template, generatedAt: new Date().toISOString() }, null, 2) + "\n");
}

function gitInit(dest, branch, appName) {
  const state = (args) => spawnSync("git", args, { cwd: dest, stdio: "pipe" });
  if (existsSync(dest + "/.git")) return;
  // SECURITY-CRITICAL: run add/commit ONLY inside a repo that we actually
  // created. git init -b wants git >= 2.28; on older git fall back to plain
  // init + symbolic-ref; if git is absent or init fails — skip git entirely
  // (committing into a PARENT repo would stage unrelated files).
  if (state(["rev-parse", "--is-inside-work-tree"]).status === 0) {
    console.error("  (inside an enclosing git repo — skipped git init; create the project repo yourself)");
    return;
  }
  let created = state(["init", "-q", "-b", branch]);
  if (created.error || created.status !== 0) {
    created = state(["init", "-q"]);
    if (created.error || created.status !== 0) {
      console.error(created.error ? "  (git not found — files are ready; run git init + commit yourself)"
                                  : "  (git init failed — files are ready; run git init + commit yourself)");
      return;
    }
    state(["symbolic-ref", "HEAD", "refs/heads/" + branch]);
  }
  const gd = (state(["rev-parse", "--git-dir"]).stdout || "").toString().trim();
  if (state(["rev-parse", "--is-inside-work-tree"]).status !== 0 || gd.includes("../")) {
    console.error("  (git repo resolves outside the project — skipped commit)");
    return;
  }
  state(["add", "-A"]);
  const c = state(["commit", "-q", "-m", `feat/init — scaffold ${appName} from FSAA starter`]);
  if (c.status !== 0) {
    console.error("  (git repo initialized but the commit needs identity — set git config user.name/user.email and commit)");
  }
}

function nameSafe(dest) {
  return dest.split(/[/\\]/).filter(Boolean).pop() || "app";
}