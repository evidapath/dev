// perf.ts : speed budget for the site's data path, on live Sanity data. Run after adding
// universities or changing the engine; it exits 1 when a budget is broken.
//   - Sanity universities query (server, cold worker): under 2.5 s
//   - Find My Path (buildPathways, all universities, desktop): under 40 ms; phones are 3-5x slower
//   - data sent to the browser (serialized, gzip): under 1 MB
// The engine must stay linear: an analysis may not loop over all universities per university.
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
const NAV = "/Users/subhanrao/Desktop/evidapath/evidapath-navigator/";
const env = readFileSync(NAV + ".env.local", "utf8");
process.env.SANITY_READ_TOKEN = env.match(/^SANITY_READ_TOKEN=(.*)$/m)![1]!.trim().replace(/^"|"$/g, "");
process.env.SANITY_PERSPECTIVE = "published";
const { toJSONAsync } = await import(NAV + "node_modules/seroval/dist/esm/production/index.mjs");
const { getUniversitiesFromSanity, getScholarshipsFromSanity } = await import(NAV + "src/lib/sanity.server");
const { buildPathways } = await import(NAV + "src/lib/pathways");
const { loadFxRates } = await import(NAV + "src/lib/fx.functions");
let t = performance.now();
const unis: any[] = await getUniversitiesFromSanity();
const queryMs = performance.now() - t;
const sch = await getScholarshipsFromSanity();
const fx = await loadFxRates();
const runs: number[] = [];
for (const subject of ["Computer Science", "", "Economics", "Medicine"]) {
  t = performance.now();
  buildPathways({ universities: unis, scholarships: sch, fx, input: { curriculum: "IB Diploma", gradeBand: "Exact: IB 36", subject, budgetUsd: 40000, languages: ["en"] }, region: "Open to anywhere" });
  runs.push(performance.now() - t);
}
const fmpMs = Math.max(...runs.slice(1));
const gz = gzipSync(JSON.stringify(await toJSONAsync(unis))).length / 1e6;
const progs = unis.reduce((a, u) => a + (u.programDetails?.length ?? 0), 0);
const rows = [
  ["universities / programmes", `${unis.length} / ${progs}`, ""],
  ["Sanity query + mapping (s)", (queryMs / 1000).toFixed(2), queryMs < 2500 ? "ok" : "OVER 2.5"],
  ["Find My Path, slowest run (ms)", fmpMs.toFixed(1), fmpMs < 40 ? "ok" : "OVER 40"],
  ["browser data, gzip (MB)", gz.toFixed(2), gz < 1 ? "ok" : "OVER 1"],
];
for (const r of rows) console.log(r.join("  |  "));
process.exit(rows.some((r) => r[2].startsWith("OVER")) ? 1 : 0);
