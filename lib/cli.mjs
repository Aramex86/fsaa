/* fsaa/lib/cli.mjs — command dispatch, flag parsing, interactive prompts (zero deps). */
import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { initCmd } from "./init.mjs";
import { generateCmd } from "./generate.mjs";
import { VERSION } from "./version.mjs";

export function parseFlags(argv) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) {
        flags[k] = true; // boolean flag
      } else {
        flags[k] = next;
        i++;
      }
    } else {
      rest.push(a);
    }
  }
  return { flags, rest };
}

function isInteractive() {
  return stdin.isTTY === true;
}

/* `fsaa --version` is the first thing a package manager, a bug report or an
   adopter's CI asks — answer it from package.json, never from a hand-written
   string that drifts from the published version. */
export function versionLine() {
  return `fsaa ${VERSION}`;
}

export async function prompt(question, fallback = "") {
  const rl = readline.createInterface({ input: stdin, output: stdout });
  try {
    const answer = await rl.question(question);
    return answer.trim() || fallback;
  } finally {
    rl.close();
  }
}

const HELP = `FSAA CLI v${VERSION} — Feature-Sliced Atomic Architecture
  (npm package: create-fsaa — run it as: npm create fsaa@latest)

  init    Scaffold a new app from an official FSAA starter template
  g       Generate canonical FSAA entities inside an existing FSAA app
  help    Show this help
  --version   Print the CLI version

init usage:
    fsaa init                          # interactive (name, template)
    npx create-fsaa my-app             # positional name (create-app convention)
    npx create-fsaa .                  # scaffold into the CURRENT directory
    npm create fsaa@latest . -- --force   # non-empty dir: lay the template on top
    fsaa init --name my-app --template vite                 # non-interactive
    (no TTY -> defaults my-app / next; manager is contract-pinned: pnpm)
    (via npm create, flags need the `--` separator: npm eats --force/--template otherwise)

g usage (run inside a project scaffolded by fsaa init):
    fsaa g <slice-name>          # pair: entity + feature + thin route (e.g. fsaa g checkout)
    fsaa g entity <noun>         # entity only: index/types/api/slice/__tests__
    fsaa g feature <name>        # feature only: index/ui/config/__tests__
    fsaa g atom <Name>           # shared/ui/atoms/<Name>.tsx (stateless primitive)
    fsaa g molecule <Name>       # shared/ui/molecules/<Name>/ (+ graduation hint)
    fsaa g page <name> [route]   # thin page composing an existing feature

Docs: https://aramex86.github.io/fsaa`;


async function unknown(cmd) {
  console.error(`fsaa: unknown command "${cmd}" — run "fsaa help" for usage.`);
  return 1;
}

export async function run(argv) {
  const [cmd, ...rest] = argv;
  const { flags, rest: positionals } = parseFlags(rest);
  switch (cmd) {
    case "init": {
      // create-app convention: `npx create-fsaa my-app` — the first positional
      // is the app name when --name was not passed explicitly
      if (positionals.length && typeof flags.name !== "string") flags.name = positionals[0];
      return initCmd({ flags, interactive: isInteractive() });
    }
    case "g":
    case "generate":
      return generateCmd({ args: positionals, flags, interactive: isInteractive() });
    case "version":
    case "--version":
    case "-v":
      console.log(versionLine());
      return 0;
    case "help":
    case "--help":
    case "-h":
      console.log(HELP);
      return 0;
    default:
      if (!cmd) {
        // `npm create fsaa@latest` invokes the bin with NO arguments — the
        // create-* convention is that this STARTS the scaffold, like create-vite.
        return initCmd({ flags, interactive: isInteractive() });
      }
      // create-app convention: `npm create fsaa my-app` / `npm create fsaa .`
      // — a bare token is the app name, "." means the current directory.
      if (!cmd.startsWith("-")) {
        if (typeof flags.name !== "string") flags.name = cmd;
        return initCmd({ flags, interactive: isInteractive() });
      }
      return unknown(cmd);
  }
}