/* fsaa/lib/net.mjs — fetch binary over HTTPS (zero deps, no shell). */
import { VERSION } from "./version.mjs";

export async function fetchFile(url) {
  const resp = await fetch(url, {
    headers: { "User-Agent": `fsaa-cli/${VERSION} (+https://github.com/Aramex86/fsaa)` },
    redirect: "follow",
    signal: AbortSignal.timeout(120_000), // no unbounded hangs on a stalled connection
  });
  if (!resp.ok) {
    throw new Error(`download failed: HTTP ${resp.status} for ${url}`);
  }
  const buf = await resp.arrayBuffer();
  return Buffer.from(buf);
}