// snapshot.ts : before a Cloudflare build, write the published university and scholarship
// data to public/data/site-data-<hash>.json, served as a static file from Cloudflare's edge.
// Browsers load it directly (no worker, no Sanity round trip) and a cold worker starts from it
// while it refreshes from Sanity in the background. The hash in the name changes with the data,
// so a cached copy is never stale for a deploy. Without SANITY_READ_TOKEN (e.g. other build
// hosts) it writes nothing and the site uses live Sanity reads as before.
// Run by `bun run build:cf`; reads the token from .env.local like the app does in dev.
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";

const DIR = new URL("../public/data/", import.meta.url).pathname;
mkdirSync(DIR, { recursive: true });
for (const f of readdirSync(DIR))
  if (f.startsWith("site-data-") || f === "manifest.json") rmSync(DIR + f);

if (!process.env["SANITY_READ_TOKEN"]) {
  console.log("[snapshot] no SANITY_READ_TOKEN: skipped (site will read Sanity live)");
  process.exit(0);
}
process.env["SANITY_PERSPECTIVE"] = "published"; // never ship drafts
const { getUniversitiesFromSanity, getScholarshipsFromSanity } =
  await import("../src/lib/sanity.server");
const [universities, scholarships] = await Promise.all([
  getUniversitiesFromSanity(),
  getScholarshipsFromSanity(),
]);
if (!universities.length) {
  console.error("[snapshot] Sanity returned no universities: skipped");
  process.exit(0);
}
const data = JSON.stringify({ universities, scholarships });
// Hash of the data only: an unchanged dataset keeps its file name, so browsers keep their copy.
const hash = createHash("sha256").update(data).digest("hex").slice(0, 16);
const body = JSON.stringify({ builtAt: new Date().toISOString(), universities, scholarships });
const file = `site-data-${hash}.json`;
writeFileSync(DIR + file, body);
writeFileSync(DIR + "manifest.json", JSON.stringify({ file: `/data/${file}` }));
console.log(
  `[snapshot] ${universities.length} universities, ${scholarships.length} scholarships → public/data/${file} (${(body.length / 1e6).toFixed(1)} MB)`,
);
