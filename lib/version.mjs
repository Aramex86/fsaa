/* fsaa/lib/version.mjs — the single source of truth for the CLI version.
   Read from package.json so `--version`, the help banner and the download
   User-Agent can never drift from the published one. */
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

export const VERSION = pkg.version;
