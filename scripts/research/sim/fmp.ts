// fmp.ts [students.json] : run Find My Path (buildPathways) on live Sanity data for several students; prints groups.
import { readFileSync } from "node:fs";
const NAV = "/Users/subhanrao/Desktop/evidapath/evidapath-navigator/";
const env = readFileSync(NAV + ".env.local", "utf8");
process.env.SANITY_READ_TOKEN = env.match(/^SANITY_READ_TOKEN=(.*)$/m)![1]!.trim().replace(/^"|"$/g, "");
process.env.SANITY_PERSPECTIVE = env.match(/^SANITY_PERSPECTIVE=(.*)$/m)?.[1]?.trim().replace(/^"|"$/g, "") || "published";
const { getUniversitiesFromSanity, getScholarshipsFromSanity } = await import(NAV + "src/lib/sanity.server");
const { buildPathways } = await import(NAV + "src/lib/pathways");
const { loadFxRates } = await import(NAV + "src/lib/fx.functions");
const { GRADE_BANDS } = await import(NAV + "src/lib/curricula");
const unis: any[] = await getUniversitiesFromSanity();
const schols = await getScholarshipsFromSanity();
const fx = await loadFxRates();
console.log("unis", unis.length, "countries", [...new Set(unis.map((u) => u.country))].sort().join(", "));
const base = { curriculum: "IB Diploma", subject: "Computer Science", budgetUsd: 30000, citizenship: "India", languages: ["en"] };
const students = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], "utf8")) : GRADE_BANDS.map((g: string) => ({ ...base, gradeBand: g }));
for (const s of students) {
  const r = buildPathways({ universities: unis, scholarships: schols, fx, input: s, region: s.region ?? "Open to anywhere" });
  console.log("\n=== " + JSON.stringify(s));
  for (const g of ["within", "unpriced", "stretch", "reach"] as const)
    console.log(` ${g} (${r.groups[g].length}): ` + r.groups[g].slice(0, 8).map((x: any) => `${x.u.id}[${x.a.academic.level}${x.a.taughtIn ? "," + x.a.taughtIn : ""}]$${x.netAnnualUsd ?? "?"}`).join("  "));
}
