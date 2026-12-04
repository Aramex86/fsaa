/* fsaa/lib/names.mjs — one name normalizer shared by init (app names) and
   generate (entity/feature/page/slice names). Zero deps.

   Sloppy input → kebab-friendly form instead of a rejection or a silent
   lowercase mangle:
     "PayOn"          -> "pay-on"   (camelCase splits into words)
     "Pay On"         -> "pay-on"   (spaces become dashes)
     "pay_on"         -> "pay-on"   (underscores become dashes)
     "_Weird__Name_"  -> "weird-name"
     "my-app-"        -> "my-app"   (edge dashes/dots are trimmed)
     "???"            -> ""         (nothing recoverable — caller keeps the raw name and validates it)
*/
export function normalizeName(raw) {
  return String(raw)
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2") // camelCase -> kebab
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-") // spaces/underscores -> dashes
    .replace(/\.{2,}/g, ".") // squeeze dots
    .replace(/[^a-z0-9._-]/g, "") // drop anything npm/pnpm would reject
    .replace(/^[._-]+/, "")
    .replace(/[._-]+$/, "");
}
