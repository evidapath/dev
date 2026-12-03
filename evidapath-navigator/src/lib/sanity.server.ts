// Server-only Sanity read layer. Named *.server.ts so the TanStack Start import
// guard keeps it (and the read token) out of client bundles.
//
// Reads the PUBLISHED perspective of the Sanity dataset (default: staging) with
// a read-only token. We publish the five-school data into staging via
// sanity-studio/scripts/publish_to_sanity.py so references (city, country, cost
// profile, scholarships) resolve. No @sanity/client dependency: a read-only GROQ
// query is a plain authenticated GET.
//
// Honesty rules baked into the adapter (EvidaPath core principle — show
// uncertainty, never manufacture certainty):
//   - record_status drives the confidence label; only NYUAD is "verified".
//   - a cost TOTAL is emitted ONLY when tuition + fees + living are all known;
//     otherwise it stays null ("pending") rather than showing a partial total.
//   - any field with no verified value stays null / "Pending verified data".

import { getRequestUrl } from "@tanstack/start-server-core";
import type { CostTier, CostView, University, Scholarship, ProgramView } from "./mock-data";

const PROJECT =
  process.env["SANITY_PROJECT_ID"] || import.meta.env["SANITY_PROJECT_ID"] || "jxwrtsiz";
const DATASET = process.env["SANITY_DATASET"] || import.meta.env["SANITY_DATASET"] || "staging";
const API_VERSION = "2021-10-21";

const PENDING = "Pending verified data";

// Universities with their deadlines, programmes, costs and entry requirements, fetched flat:
// each document type once, joined below by reference. The earlier nested query ran a
// sub-query per university and per programme (about 2.4 s for 145 universities, growing with
// every programme added); the flat one reads each type in a single pass (about 1.3 s, with
// identical results), so it stays proportional to the data as universities are added.
const UNIVERSITIES_FLAT_QUERY = `{
  "unis": *[_type=="university"] | order(canonical_name){
    _id, id, canonical_name, aliases, institution_type, official_website, record_status, last_verified,
    evidapath_verified,
    "country": country_ref->name,
    "countryCode": country_ref->id,
    "countryCurrency": country_ref->currency_default,
    "city": primary_city_ref->name,
    "scholarshipCount": count(*[_type=="scholarship" && ^.id in institutions_covered && ("undergraduate" in degree_levels || "BSc" in degree_levels)])
  },
  "plans": *[_type=="decisionPlan"] | order(application_deadline){
    "uni": university_ref._ref,
    plan_type, application_deadline, decision_release_date, binding, application_platform,
    "round": extension_metadata.note, "program": program_ref->program_name
  },
  "programs": *[_type=="program"] | order(program_name){
    _id, "uni": university_ref._ref,
    program_name, degree_type, duration_value, duration_unit, field_of_study,
    language_of_instruction, record_status,
    "costsE": costs[]{
      tuition_annual, tuition_basis, mandatory_fees_annual, estimated_living_costs_annual,
      living_cost_source_note, "livingBasis": living_cost_source_basis.kind, verification_status,
      currency, duration_years, "residencyDesc": residency_description, "residencyLabel": residency_label
    },
    "admissionsE": admissions[]{
      curriculum_type, academic_threshold, student_summary, required_subjects, verification_status,
      "tests": standardized_tests[]{test_name, required, notes},
      "languages": language_requirements[]{language, min_score}
    }
  },
  "costs": *[_type=="costProfile"]{
    "prog": program_ref._ref,
    tuition_annual, tuition_basis, mandatory_fees_annual, estimated_living_costs_annual,
    living_cost_source_note, "livingBasis": living_cost_source_basis.kind, verification_status,
    currency, duration_years, "residencyDesc": residency_category_ref->description,
    "residencyLabel": residency_category_ref->label
  },
  "admissions": *[_type=="admissionsRequirement"]{
    "prog": program_ref._ref,
    curriculum_type, academic_threshold, student_summary, required_subjects, verification_status,
    "tests": standardized_tests[]{test_name, required, notes},
    "languages": language_requirements[]{language, min_score}
  }
}`;

interface FlatResult {
  unis: (Omit<SanityUniversity, "deadlines" | "programs"> & { _id: string })[];
  plans: (SanityDeadline & { uni: string | null })[];
  // costsE/admissionsE: fees and entry rows stored inside the programme (scripts/research/fold.py);
  // costs/admissions: the older separate documents. Both are read while either exists.
  programs: (Omit<SanityProgram, "costs" | "admissions"> & {
    _id: string;
    uni: string | null;
    costsE: SanityCost[] | null;
    admissionsE: SanityAdmissionReq[] | null;
  })[];
  costs: (SanityCost & { prog: string | null })[];
  admissions: (SanityAdmissionReq & { prog: string | null })[];
}

function groupBy<T>(items: T[], key: (t: T) => string | null): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const it of items) {
    const k = key(it);
    if (!k) continue;
    const list = out.get(k);
    if (list) list.push(it);
    else out.set(k, [it]);
  }
  return out;
}

/** Rebuild the nested shape (university → programmes → costs/admissions) from the flat result. */
function joinFlat(f: FlatResult): SanityUniversity[] {
  const plans = groupBy(f.plans || [], (p) => p.uni);
  const programs = groupBy(f.programs || [], (p) => p.uni);
  const costs = groupBy(f.costs || [], (c) => c.prog);
  const admissions = groupBy(f.admissions || [], (a) => a.prog);
  return (f.unis || []).map(({ _id, scholarshipCount, ...u }) => ({
    ...u,
    deadlines: (plans.get(_id) ?? []).map(({ uni: _u, ...d }) => d),
    programs: (programs.get(_id) ?? []).map(({ _id: pid, uni: _u, costsE, admissionsE, ...p }) => ({
      ...p,
      costs: [...(costs.get(pid) ?? []).map(({ prog: _p, ...c }) => c), ...(costsE ?? [])],
      admissions: [...(admissions.get(pid) ?? []).map(({ prog: _p, ...a }) => a), ...(admissionsE ?? [])],
    })),
    scholarshipCount,
  }));
}

interface SanityCost {
  tuition_annual: number | null;
  tuition_basis: string | null;
  mandatory_fees_annual: number | null;
  estimated_living_costs_annual: number | null;
  living_cost_source_note: string | null;
  livingBasis: string | null;
  verification_status?: string | null;
  currency: string | null;
  duration_years: number | null;
  residencyDesc: string | null;
  residencyLabel?: string | null;
}
interface SanityAdmissionReq {
  curriculum_type: string | null;
  academic_threshold: string | null;
  student_summary?: string | null;
  verification_status?: string | null;
  required_subjects: string[] | null;
  tests: { test_name: string | null; required: string | null; notes: string | null }[] | null;
  languages: { language: string | null; min_score: string | null }[] | null;
}
interface SanityProgram {
  program_name: string | null;
  degree_type: string | null;
  duration_value: number | null;
  duration_unit: string | null;
  field_of_study: string | null;
  language_of_instruction: string[] | null;
  record_status: string | null;
  costs: SanityCost[] | null;
  admissions: SanityAdmissionReq[] | null;
}
interface SanityDeadline {
  plan_type: string | null;
  application_deadline: string | null;
  decision_release_date: string | null;
  binding: boolean | null;
  application_platform: string | null;
  /** "Round: <official round name>" when the university names its rounds. */
  round: string | null;
  program: string | null;
}
interface SanityUniversity {
  id: string;
  canonical_name: string;
  aliases: string[] | null;
  institution_type: string | null;
  official_website: string | null;
  record_status: string | null;
  last_verified: string | null;
  evidapath_verified: boolean | null;
  country: string | null;
  countryCode: string | null;
  countryCurrency: string | null;
  city: string | null;
  deadlines: SanityDeadline[] | null;
  programs: SanityProgram[] | null;
  scholarshipCount: number | null;
}

async function fetchSanity<T>(query: string, perspective: string): Promise<T> {
  // Secret: read from process.env ONLY (never import.meta.env), so it is never
  // serialized into the client bundle — same guard as SUPABASE_SERVICE_ROLE_KEY.
  const token = process.env["SANITY_READ_TOKEN"];
  if (!token) {
    throw new Error(
      "SANITY_READ_TOKEN is not configured (add it to .dev.vars locally / Cloudflare env in prod).",
    );
  }
  const url =
    `https://${PROJECT}.api.sanity.io/v${API_VERSION}/data/query/${DATASET}` +
    `?perspective=${perspective}&query=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    throw new Error(`Sanity query failed: ${res.status} ${await res.text()}`);
  }
  const json = (await res.json()) as { result: T };
  return json.result;
}

// ── Query cache ──────────────────────────────────────────────────────────────
// The universities query returns ~1.6 MB and takes ~1.3–1.5 s, and pages that render
// it on the server (/universities, /answers) waited for it on every visit. Published
// content changes only when a fact-check file is applied, so results are cached:
//   - fresh for FRESH_MS: served from cache;
//   - stale up to STALE_MS (a day): served from cache while one background request refreshes
//     it, so a visitor after a quiet spell doesn't wait for Sanity;
//   - older, or nothing cached: fetched and the visitor waits.
// If Sanity fails, the last good result is served rather than an error or mock data.
// Two layers: this worker's memory, and Cloudflare's Cache API (shared by the workers
// in one data centre). Neither holds the token; keys are a hash of the query.
const FRESH_MS = 5 * 60_000;
const STALE_MS = 24 * 60 * 60_000;
const RETRY_MS = 30_000;

interface Entry {
  at: number;
  value: unknown;
  refreshingSince?: number;
}
const memo = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();

const edgeCache = (): Cache | null =>
  typeof caches !== "undefined" && "default" in caches
    ? (caches as unknown as { default: Cache }).default
    : null;

async function cacheKey(key: string): Promise<Request> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return new Request(`https://sanity-query-cache.evidapath.internal/${hex}`);
}

async function readEdge(key: string): Promise<Entry | null> {
  const cache = edgeCache();
  if (!cache) return null;
  try {
    const res = await cache.match(await cacheKey(key));
    if (!res) return null;
    const at = Number(res.headers.get("x-fetched-at"));
    return Number.isFinite(at) ? { at, value: await res.json() } : null;
  } catch {
    return null;
  }
}

async function writeEdge(key: string, entry: Entry): Promise<void> {
  const cache = edgeCache();
  if (!cache) return;
  try {
    await cache.put(
      await cacheKey(key),
      new Response(JSON.stringify(entry.value), {
        headers: {
          "content-type": "application/json",
          "cache-control": `max-age=${STALE_MS / 1000}`,
          "x-fetched-at": String(entry.at),
        },
      }),
    );
  } catch {
    // Cache write failures only cost speed.
  }
}

function load<T>(key: string, query: string, perspective: string): Promise<T> {
  const running = inflight.get(key);
  if (running) return running as Promise<T>;
  const p = fetchSanity<T>(query, perspective)
    .then(async (value) => {
      const entry = { at: Date.now(), value };
      memo.set(key, entry);
      await writeEdge(key, entry);
      return value;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export async function sanityQuery<T>(query: string): Promise<T> {
  // Production reads ONLY published content. Dev may opt into previewing unpublished
  // drafts (e.g. the Batch-2 university imports) by setting SANITY_PERSPECTIVE=drafts
  // in .dev.vars — never set this in production.
  const perspective = process.env["SANITY_PERSPECTIVE"] || "published";
  const key = `${DATASET}|${perspective}|${query}`;
  let hit = memo.get(key);
  if (!hit || Date.now() - hit.at >= FRESH_MS) {
    const edge = await readEdge(key);
    if (edge && (!hit || edge.at > hit.at)) memo.set(key, (hit = edge));
  }
  const age = hit ? Date.now() - hit.at : Infinity;
  if (hit && age < FRESH_MS) return hit.value as T;
  if (hit && age < STALE_MS) {
    const since = hit.refreshingSince ?? 0;
    if (Date.now() - since > RETRY_MS) {
      hit.refreshingSince = Date.now();
      load<T>(key, query, perspective).catch((err) =>
        console.error("[sanity] background refresh failed:", err),
      );
    }
    return hit.value as T;
  }
  try {
    return await load<T>(key, query, perspective);
  } catch (err) {
    if (hit) {
      console.error("[sanity] fetch failed, serving last good result:", err);
      return hit.value as T;
    }
    throw err;
  }
}

// ── helpers ────────────────────────────────────────────────────────────────

function flagEmoji(cc: string | null): string {
  if (!cc || cc.length !== 2) return "";
  return String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1e6 - 65 + c.charCodeAt(0)));
}

// Where a living-cost figure comes from, for display next to it. Most are official
// government figures (visa living-cost requirements, Nuffic); some are unofficial
// estimates, which must be labelled as such.
// Test requirement codes in words a student reads ("conditional" means it
// depends on your situation).
function testRequirement(r: string): string {
  if (r === "conditional") return "sometimes required";
  return r.replace(/_/g, " ");
}

// Rows the re-verification pass couldn't confirm are marked UNKNOWN; anything not
// VERIFIED / SUPPORTED / VERIFIED_ABSENT is shown as "not checked yet".
export function notChecked(status: string | null | undefined): boolean {
  return !status || !["VERIFIED", "SUPPORTED", "VERIFIED_ABSENT"].includes(status);
}

function describeLivingSource(cost: SanityCost | null): string | undefined {
  const note = cost?.living_cost_source_note?.trim();
  if (!note) return undefined;
  // Keep only the source's name or site: drop research notes ("verified …",
  // "previous value …") and reduce URLs to their domain.
  const rawSource = note.match(/SOURCE:\s*(.+)$/i)?.[1]?.trim();
  const source = rawSource
    ?.split(/\s+\(|\.\s/)[0]
    ?.replace(/^(?:https?:\/\/)?([a-z0-9.-]+\.[a-z]{2,})\/\S*$/i, "$1")
    .trim();
  // The university's own housing price, without food or transport.
  if (cost?.livingBasis === "official_housing_only")
    return "Housing only (the university's own price). Food and transport not included";
  const unofficial = /aggregate|advisory|unofficial/i.test(note);
  if (unofficial) return "Estimate, not an official figure";
  // Borrowed from another institution's official figure for the same city.
  if (source && /published by/i.test(source)) return source;
  if (cost?.livingBasis === "genuine_cost_of_living_estimate")
    return "The university's own estimate";
  return `Official figure${source ? ` (${source})` : ""}`;
}

function durationYears(p: SanityProgram | undefined): number {
  if (!p || p.duration_value == null) return p?.costs?.[0]?.duration_years ?? 0;
  const unit = (p.duration_unit || "").toLowerCase();
  return unit.startsWith("semester") ? p.duration_value / 2 : p.duration_value;
}

// A program may have several cost profiles priced by residency (e.g. EU statutory
// vs non-EU institutional at Dutch universities). Show the HIGHEST tier: for
// EvidaPath's international audience that is their actual rate, and overstating
// cost is the safe error for a family's financial decision — never understate
// (#2, #7). Disclose the lower tier(s) in a note so it is never presented as the
// single universal price.
function selectCost(costs: SanityCost[] | null): { chosen: SanityCost | null; note?: string } {
  const priced = (costs || []).filter((c) => c.tuition_annual != null);
  if (priced.length === 0) return { chosen: (costs || [])[0] ?? null };
  const sorted = [...priced].sort((a, b) => (b.tuition_annual ?? 0) - (a.tuition_annual ?? 0));
  // The international fee is the default. "Highest number" alone breaks when fee
  // groups use different currencies (MYR 89,338 for Malaysians vs USD 26,987 for
  // international students at Taylor's Medicine).
  const intl = sorted.filter((c) => tierKind(c.residencyLabel ?? "") === "international");
  const chosen = intl[0] ?? sorted[0]!;
  // A residency tier with no published price (e.g. UAE nationals at UAEU) is named,
  // never silently replaced by the international rate.
  const unpriced = (costs || [])
    .filter((c) => c.tuition_annual == null && c.residencyLabel)
    .map((c) => c.residencyLabel as string);
  const unpricedNote = unpriced.length
    ? ` The price for ${unpriced.join(", ")} isn't published; ask the university.`
    : "";
  if (sorted.length === 1)
    return unpricedNote
      ? { chosen, note: `Price shown is for international students.${unpricedNote}` }
      : { chosen };
  const lowest = sorted.filter((c) => c !== chosen).at(-1)!;
  const cur = lowest.currency || "";
  const amount = `${Math.round(lowest.tuition_annual ?? 0).toLocaleString("en-US")} ${cur} a year`;
  const note =
    `Price shown is for international students. ` +
    (lowest.residencyLabel
      ? `Lower price for ${lowest.residencyLabel}: ${amount}.`
      : `Some students pay less, from ${amount}.`) +
    unpricedNote;
  return { chosen, note };
}

function prettyType(t: string | null): string {
  if (!t) return PENDING;
  return t
    .split(/[-_]/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

// EvidaPath-fact-checked institutions (checked against PRIMARY sources by us,
// not merely marked VERIFIED in Sanity by an earlier AI research run). Only these
// may read as "verified" to a student. Sanity's own record_status is NOT
// sufficient — the freeze report documents real coverage gaps on schools whose
// record_status is VERIFIED. Add a university id here only after a primary-source
// fact-check (see fact-checks/<school>-<date>.md).
const FACT_CHECKED = new Set<string>([
  "ae-nyu-abu-dhabi", // fact-checks/nyuad-2026-09-27.md
  "nl-tu-delft", // fact-checks/tu-delft-2026-10-03.md
  "ca-university-of-toronto", // fact-checks/toronto-2026-10-03.md
  "gb-university-of-oxford", // fact-checks/oxford-2026-10-03.md (resolved 2026-10-07)
  "de-tu-munich", // fact-checks/tu-munich-2026-10-07.md
  // US batch — fact-checks/us-batch-2026-10-26.md (all 10 confirmed against official 2026-27 COA pages)
  "us-princeton",
  "us-mit",
  "us-harvard",
  "us-stanford",
  "us-upenn",
  "us-cornell",
  "us-nyu",
  "us-usc",
  "us-purdue",
  "us-asu",
  // Canada batch — fact-checks/ca-batch-2026-10-26.md
  // Waterloo/McGill/McMaster: primary-source confirmed. UBC/Alberta: Board-approved rates via secondary sources (fee pages inaccessible; caveat documented in fact-check file)
  "ca-waterloo",
  "ca-ubc",
  "ca-mcgill",
  "ca-mcmaster",
  "ca-alberta",
  // UK batch — fact-checks/uk-batch-2026-10-26.md
  // Cambridge/Warwick/Birmingham: primary source confirmed. Imperial: corrected to 2027 entry fees.
  // Manchester CS+Eng: primary source confirmed (Eng corrected). UCL/Nottingham: secondary source (pages 403/404).
  "uk-cambridge",
  "uk-imperial",
  "uk-ucl",
  "uk-warwick",
  "uk-manchester",
  "uk-birmingham",
  "uk-nottingham",
  // Germany batch — fact-checks/de-batch-2026-10-26.md
  // TU Berlin + LMU: primary source confirmed. RWTH + Heidelberg + KIT: state law (NRW/BW) + partial primary source.
  "de-rwth-aachen",
  "de-heidelberg",
  "de-tu-berlin",
  "de-kit",
  "de-lmu",
  // Netherlands batch — fact-checks/nl-batch-2026-10-26.md
  // All 3 primary-source confirmed; TU/e and UT corrected to 2027-28 rates; UvA already correct.
  "nl-tue",
  "nl-uva",
  "nl-ut",
  // Australia batch — fact-checks/au-batch-2026-10-26.md
  // UniMelb: primary source (2027 range minimums). Monash BCS corrected ($55,500→$58,940); BEng+BCom confirmed.
  // USyd: primary source (search-confirmed). UNSW: primary source per-UOC rate confirmed. 2028 fees not yet published.
  "au-unimelb",
  "au-monash",
  "au-usyd",
  "au-unsw",
  // UAE batch — fact-checks/ae-batch-2026-10-26.md
  // AUS/UAEU/Khalifa/UoS: primary source confirmed. Birmingham: 3 fees corrected to Sept 2027.
  // Heriot-Watt: primary source confirmed. RIT: confirmed. CUD: BBA corrected (pre→VAT-incl).
  "ae-aus",
  "ae-uaeu",
  "ae-khalifa",
  "ae-university-of-sharjah",
  "ae-birmingham-dubai",
  "ae-heriot-watt-dubai",
  "ae-rit-dubai",
  "ae-canadian-university-dubai",
  // Malaysia batch — fact-checks/my-batch-2026-10-26.md
  // UM: confirmed. Monash: CS confirmed; ME+BBusComm null→filled. UNM: all 3 confirmed. Taylor's: all 3 corrected (2025→2027 official PDF).
  "my-um",
  "my-monash",
  "my-nottingham",
  "my-taylors",
]);

// Student-facing confidence label. "Verified" means EvidaPath has checked this
// university's displayed facts against official PRIMARY sources (logged in
// fact-checks/). Source of truth is Sanity's `evidapath_verified` flag (set by
// scripts/mark_verified_in_sanity.py after a logged pass, visible in Studio).
// The FACT_CHECKED allowlist is kept as a migration fallback so the label does
// not regress before the Sanity flag is written; remove it once Sanity carries
// the flag for every verified school. Sanity's own `record_status` is a separate
// pipeline state and is intentionally NOT used here.
function confidenceLabel(universityId: string, sanityVerified: boolean | null): string {
  return sanityVerified === true || FACT_CHECKED.has(universityId)
    ? "Verified against official sources"
    : "Verification in progress";
}

// Build the self-contained view (cost + duration + admissions) for ONE program.
// Used both for each entry of programDetails[] and for the featured flat fields.
// Classify a residency tier from its label, so the app can pick the fee that
// applies to a given student (e.g. Malaysians at a Malaysian university).
export function tierKind(label: string): CostTier["kind"] {
  if (/^home\b/i.test(label)) return "home";
  if (/domestic/i.test(label)) return "domestic";
  if (/EU\/EFTA|EU\/EEA \(|^EU\b/i.test(label) && !/non-EU/i.test(label)) return "eu";
  if (/Malaysian students|UAE national|Emirati|citizens? of/i.test(label) && !/non-/i.test(label))
    return "national";
  if (/^all (students|applicants)/i.test(label)) return "uniform";
  return "international";
}

// Whole-currency cost figures, rounded BEFORE summing so the totals a family sees
// always equal the parts shown on the card (no hidden fees, no decimal drift).
const whole = (v: number | null | undefined): number | null => (v == null ? null : Math.round(v));

function costTotals(
  tuition: number | null,
  fees: number | null,
  living: number | null,
  years: number,
): Pick<CostView, "totalAnnual" | "totalDegree" | "totalIncludes"> {
  // totalAnnual stays strict (all three parts known): budgets and affordability use it.
  const totalAnnual =
    tuition != null && fees != null && living != null ? tuition + fees + living : null;
  if (tuition == null || years <= 0) return { totalAnnual, totalDegree: null };
  const parts = ["tuition"];
  let perYear = tuition;
  if (fees) {
    parts.push("fees");
    perYear += fees;
  }
  if (living != null) {
    parts.push("living");
    perYear += living;
  }
  return {
    totalAnnual,
    totalDegree: perYear * years,
    totalIncludes: `${parts.join(" + ")} × ${years} ${years === 1 ? "year" : "years"}`,
  };
}

function tierCosts(cost: SanityCost, countryCurrency: string | null, years: number): CostView {
  const tuition = whole(cost.tuition_annual);
  const fees = whole(cost.mandatory_fees_annual);
  const living = whole(cost.estimated_living_costs_annual);
  const livingSource = living != null ? describeLivingSource(cost) : undefined;
  return {
    tuitionPerYear: tuition,
    livingPerYear: living,
    mandatoryFees: fees,
    currency: cost.currency || countryCurrency || "",
    ...costTotals(tuition, fees, living, years),
    ...(livingSource ? { livingSource } : {}),
  };
}

function buildProgramView(p: SanityProgram, countryCurrency: string | null): ProgramView {
  const { chosen: cost, note } = selectCost(p.costs ?? null);
  const tiers: CostTier[] = (p.costs || [])
    .filter((c) => c.tuition_annual != null)
    .map((c) => {
      const label = c.residencyLabel || "International students";
      return {
        kind: tierKind(label),
        label,
        costs: tierCosts(c, countryCurrency, durationYears(p)),
      };
    });
  const tuition = whole(cost?.tuition_annual);
  const fees = whole(cost?.mandatory_fees_annual);
  const living = whole(cost?.estimated_living_costs_annual);
  const livingSource = living != null ? describeLivingSource(cost) : undefined;
  const currency = cost?.currency || countryCurrency || "";
  const years = durationYears(p);
  const totals = costTotals(tuition, fees, living, years);
  const admissionsByCurriculum = shared(
    (p.admissions || [])
      .filter((a) => a.curriculum_type)
      .map((a) =>
        shared({
          curriculum: a.curriculum_type as string,
          threshold: a.academic_threshold,
          ...(a.student_summary ? { summary: a.student_summary } : {}),
          ...(notChecked(a.verification_status) ? { notChecked: true } : {}),
          subjects: (a.required_subjects || []).filter((s): s is string => !!s),
          tests: (a.tests || [])
            .filter((t) => t.test_name && t.required !== "not_required")
            .map((t) => `${t.test_name}${t.required ? ` (${testRequirement(t.required)})` : ""}`),
        }),
      ),
  );
  // English test needed (as the university words it): the most common wording
  // across this programme's admissions rows, so one stray row doesn't win.
  const englishCounts = new Map<string, number>();
  for (const a of p.admissions || [])
    for (const l of a.languages || [])
      if (l.min_score && /^(en|english)$/i.test(l.language ?? ""))
        englishCounts.set(l.min_score, (englishCounts.get(l.min_score) ?? 0) + 1);
  const english = [...englishCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  return {
    name: p.program_name || "Program",
    fieldOfStudy: p.field_of_study || "",
    ...(english ? { english } : {}),
    languages: (p.language_of_instruction || []).filter(Boolean),
    degree: p.degree_type || "",
    durationYears: years,
    costs: {
      tuitionPerYear: tuition,
      livingPerYear: living,
      mandatoryFees: fees,
      currency,
      ...totals,
      ...(livingSource ? { livingSource } : {}),
      ...(notChecked(cost?.verification_status) ? { notChecked: true } : {}),
    },
    ...(note ? { costResidencyNote: note } : {}),
    ...(cost?.residencyLabel ? { costLabel: cost.residencyLabel } : {}),
    ...(tiers.length > 1 ? { costTiers: shared(tiers) } : {}),
    admissionsByCurriculum,
  };
}

// Identical entry-requirement rows and fee tiers repeat across a university's programmes
// (one college-wide rule copied to every major: hundreds of copies at the larger US
// universities). Mapping them to one shared object keeps memory flat, and the server-function
// serializer writes a repeated object once, so the data sent to browsers grows with the number
// of distinct requirements, not programmes x requirements. Shared objects are never mutated.
let internTable = new Map<string, unknown>();
function shared<T>(value: T): T {
  const key = JSON.stringify(value);
  const hit = internTable.get(key);
  if (hit !== undefined) return hit as T;
  internTable.set(key, value);
  return value;
}

function adapt(u: SanityUniversity): University {
  const progs = u.programs || [];
  // Feature Computer Science as the headline program when present (keeps display
  // stable as programs are added); programDetails[] carries all for the selector.
  const featuredIdx = Math.max(
    0,
    progs.findIndex((p) => p.field_of_study === "Computer Science"),
  );
  const built = progs.map((p) => buildProgramView(p, u.countryCurrency));
  // Put the featured (CS) program first so programDetails[0] is the headline and
  // the UI selector can default to index 0.
  const programDetails =
    built.length > 1 && featuredIdx > 0
      ? [built[featuredIdx]!, ...built.filter((_, i) => i !== featuredIdx)]
      : built;
  const featured = programDetails[0];

  const tuition = featured?.costs.tuitionPerYear ?? null;
  const fees = featured?.costs.mandatoryFees ?? null;
  const livingSource = featured?.costs.livingSource;
  const living = featured?.costs.livingPerYear ?? null;
  const currency = featured?.costs.currency || u.countryCurrency || "";
  const totalAnnual = featured?.costs.totalAnnual ?? null;
  const years = featured?.durationYears ?? 0;
  const totalDegree = featured?.costs.totalDegree ?? null;
  const costResidencyNote = featured?.costResidencyNote;
  const admissionsByCurriculum = featured?.admissionsByCurriculum ?? [];

  // Derive A-level threshold from Sanity admissions data. Prefer A-Level; fall back to IB.
  const aLevelAdm = admissionsByCurriculum.find((a) => /a.?level/i.test(a.curriculum ?? ""));
  const ibAdm = admissionsByCurriculum.find((a) => /baccalaureate|^ib$/i.test(a.curriculum ?? ""));
  const admThreshold = aLevelAdm?.threshold || ibAdm?.threshold || null;
  const admPrereqs = aLevelAdm?.subjects ?? ibAdm?.subjects ?? [];
  // When admissions data exists but threshold is null, institution uses holistic/competitive
  // admissions without a published grade cutoff (verified absence, not missing data).
  const hasAdmissionsData = admissionsByCurriculum.length > 0;
  const admThresholdDisplay =
    admThreshold || (hasAdmissionsData ? "No published grade cutoff" : PENDING);

  const aliases = u.aliases || [];
  const shortName = aliases[aliases.length - 1] || u.canonical_name;

  // Verified deadlines (surfaced only when present).
  const deadlines = (u.deadlines || [])
    .filter((d) => d.application_deadline)
    .map((d) => {
      // The university's own round name ("Restrictive Early Action"), else the plan type.
      const round = d.round?.startsWith("Round: ") ? d.round.slice(7).trim() : null;
      // program_specific_stage deadlines apply to one programme only (e.g. McMaster CS).
      const program = d.plan_type === "program_specific_stage" ? d.program : null;
      const base = round || (program ? "Application deadline" : prettyType(d.plan_type));
      return {
        label: program ? `${base} — ${program}` : base,
        program,
        deadline: d.application_deadline,
        decisionDate: d.decision_release_date,
        binding: d.binding,
        platform: d.application_platform,
      };
    });

  return {
    id: u.id,
    name: u.canonical_name,
    shortName,
    country: u.country || PENDING,
    city: u.city || PENDING,
    flag: flagEmoji(u.countryCode),
    type: prettyType(u.institution_type),
    programs: (u.programs || []).map((p) => p.program_name || "").filter(Boolean),
    durationYears: years,
    academicRequirements: {
      system: aLevelAdm ? "GCE A-Level" : ibAdm ? "IB Diploma" : PENDING,
      target: admThresholdDisplay,
      prerequisites: admPrereqs,
    },
    costs: {
      tuitionPerYear: tuition,
      livingPerYear: living,
      mandatoryFees: fees,
      currency,
      totalAnnual,
      totalDegree,
      ...(featured?.costs.totalIncludes ? { totalIncludes: featured.costs.totalIncludes } : {}),
      ...(livingSource ? { livingSource } : {}),
      ...(featured?.costs.notChecked ? { notChecked: true } : {}),
    },
    affordabilityIndex: {
      score: null,
      category: PENDING,
      notes:
        "Affordability is calculated against your budget in Discover and Analyze, not shown as a fixed score here.",
    },
    scholarshipsAvailable: u.scholarshipCount ?? null,
    scholarshipCoverageMax: null,
    ...(costResidencyNote ? { costResidencyNote } : {}),
    ...(deadlines.length ? { deadlines } : {}),
    ...(admissionsByCurriculum.length ? { admissionsByCurriculum } : {}),
    // Always set, even for one programme: subject matching, course pages and the sitemap
    // read programDetails only (the card hides its selector below two programmes).
    ...(programDetails.length ? { programDetails } : {}),
    evidenceConfidence: confidenceLabel(u.id, u.evidapath_verified),
    lastVerified: u.last_verified || "Not yet verified",
    officialSourceUrl: u.official_website || "",
    alternativePathways: [],
    admissionsEvidence: {
      historicalBenchmark: PENDING,
      admitProfileDetail:
        "Admissions evidence will appear here once verified institutional benchmarks are connected.",
      uncertaintyNote:
        "Where official sources are incomplete or conflict, EvidaPath shows the uncertainty rather than inventing a number.",
    },
  };
}

/** Fetch the five-school set from Sanity and adapt to the app's University shape. */
// The mapped list is kept per query result: pages rendered by the same worker reuse it
// instead of re-mapping thousands of programmes on every request.
let adapted: { flat: FlatResult; value: University[] } | null = null;
export async function getUniversitiesFromSanity(): Promise<University[]> {
  // A worker with no Sanity result yet answers from the deploy-time snapshot while the live
  // query runs in the background; once it has landed, live data is used.
  if (!adapted && SNAPSHOT) {
    const live = liveUniversities();
    live.catch(() => {});
    const snap = await loadSnapshot();
    if (snap && !adapted) return snap.universities;
    return live;
  }
  return liveUniversities();
}

async function liveUniversities(): Promise<University[]> {
  const flat = await sanityQuery<FlatResult>(UNIVERSITIES_FLAT_QUERY);
  if (adapted?.flat === flat) return adapted.value;
  const rows = flat ? joinFlat(flat) : [];
  internTable = new Map();
  const value = rows.map(adapt);
  internTable = new Map();
  adapted = { flat, value };
  return value;
}

// ── Scholarships ─────────────────────────────────────────────────────────────

// Only UNDERGRADUATE scholarships — EvidaPath's programs are all bachelor's. The data
// tags degree_levels (values are inconsistent: 'undergraduate' or 'BSc'); a scholarship
// tagged only postgraduate (e.g. TU Delft's van Effen, MSc-only) must NOT show for an
// undergrad applicant (#2/#7 — it would advertise funding they're ineligible for).
const SCHOLARSHIPS_QUERY = `*[_type=="scholarship" && ("undergraduate" in degree_levels || "BSc" in degree_levels)] | order(name){
  id, name, provider, eligible_citizenships, residency_restrictions, academic_criteria,
  other_eligibility_criteria, award_amount, award_amount_currency, deadline_academic_year,
  application_deadline, selection_basis, renewable, renewal_conditions, duration, record_status, verification_status,
  official_source_url, last_checked, institutions_covered,
  "coveredUniversities": *[_type=="university" && id in ^.institutions_covered]{
    id, canonical_name, "country": country_ref->name
  }
}`;

interface SanityScholarship {
  id: string;
  name: string;
  provider: string | null;
  eligible_citizenships: string[] | null;
  residency_restrictions: string | null;
  academic_criteria: string | null;
  other_eligibility_criteria: string | null;
  award_amount: string | number | null;
  award_amount_currency: string | null;
  deadline_academic_year: string | null;
  application_deadline: string | null;
  selection_basis: string | null;
  renewable: boolean | null;
  renewal_conditions: string | null;
  duration: string | null;
  record_status: string | null;
  verification_status: string | null;
  official_source_url: string | null;
  last_checked: string | null;
  institutions_covered: string[] | null;
  coveredUniversities: { id: string; canonical_name: string; country: string | null }[] | null;
}

// Scholarship verification label. Honest about uncertainty (#7): an explicit
// source CONFLICT is surfaced, never resolved; only a scholarship whose covered
// university we have primary-source fact-checked AND that is VERIFIED may read
// "verified"; HUMAN_REVIEW reads "under review"; everything else "in progress".
function scholarshipConfidence(s: SanityScholarship): string {
  if (s.verification_status === "CONFLICT") {
    return "Sources conflict — shown, not resolved";
  }
  const covered = s.coveredUniversities || [];
  const factChecked = covered.some((u) => FACT_CHECKED.has(u.id));
  if (factChecked && s.record_status === "VERIFIED") {
    return "Verified against official sources";
  }
  if (s.record_status === "HUMAN_REVIEW") {
    return "Under review — see eligibility notes";
  }
  return "Verification in progress";
}

function adaptScholarship(s: SanityScholarship): Scholarship {
  const covered = s.coveredUniversities || [];
  const universitiesCovered = covered.map((u) => u.canonical_name).join(", ") || PENDING;
  const countriesOfStudy = Array.from(
    new Set(covered.map((u) => u.country).filter((c): c is string => !!c)),
  );

  const citizenship =
    s.residency_restrictions ||
    (s.eligible_citizenships || []).map((c) => c.toUpperCase()).join(", ") ||
    PENDING;

  // Award is heterogeneous (percent, income-banded, text, or a number). Show it
  // as sourced text; keep the numeric field null unless it is a clean number.
  const awardValue = typeof s.award_amount === "number" ? s.award_amount : null;
  // Currency prefixes numeric amounts ("EUR 300 per month"); descriptive awards
  // ("Tuition, books…") are shown as sourced, without a dangling currency code.
  const rawAward = s.award_amount != null ? String(s.award_amount).trim() : "";
  const awardText =
    rawAward === ""
      ? undefined
      : /^\d/.test(rawAward) && !rawAward.includes("%") && s.award_amount_currency
        ? `${s.award_amount_currency} ${rawAward}`
        : rawAward;

  // Residency is already shown as "Eligible Citizenship"; don't repeat it here.
  const eligibilityParts = (
    s.residency_restrictions
      ? [s.other_eligibility_criteria]
      : [s.residency_restrictions, s.other_eligibility_criteria]
  ).filter(Boolean);

  return {
    id: s.id,
    name: s.name,
    provider: s.provider || PENDING,
    universitiesCovered,
    citizenshipEligible: citizenship,
    countriesOfStudy,
    academicThreshold: s.academic_criteria || PENDING,
    awardValue,
    ...(awardText ? { awardSummary: awardText } : {}),
    awardFrequency: s.renewable ? "renewable" : s.duration || "",
    deadline: s.deadline_academic_year || PENDING,
    ...(s.application_deadline ? { applicationDeadline: s.application_deadline } : {}),
    ...(s.selection_basis === "guaranteed" || s.selection_basis === "competitive"
      ? { selectionBasis: s.selection_basis }
      : {}),
    universityIds: s.institutions_covered || [],
    eligibleCitizenships: s.eligible_citizenships || [],
    verificationStatus: scholarshipConfidence(s),
    lastChecked: s.last_checked || "Not yet verified",
    officialSource: s.official_source_url || "",
    eligibilitySummary: eligibilityParts.join(" ") || (s.residency_restrictions ? "" : PENDING),
    renewalCriteria: s.renewal_conditions || "",
  };
}

/** Fetch scholarships from Sanity and adapt to the app's Scholarship shape. */
let scholarshipsLive = false;
export async function getScholarshipsFromSanity(): Promise<Scholarship[]> {
  if (!scholarshipsLive && SNAPSHOT) {
    const live = liveScholarships();
    live.catch(() => {});
    const snap = await loadSnapshot();
    if (snap && !scholarshipsLive) return snap.scholarships;
    return live;
  }
  return liveScholarships();
}

async function liveScholarships(): Promise<Scholarship[]> {
  const rows = await sanityQuery<SanityScholarship[]>(SCHOLARSHIPS_QUERY);
  scholarshipsLive = true;
  return (rows || []).map(adaptScholarship);
}

// ── Deploy-time snapshot ─────────────────────────────────────────────────────
// `bun run build:cf` (scripts/snapshot.ts) publishes the same data as a static file. A cold
// worker reads it from Cloudflare's static assets (same edge, no Sanity round trip) so its first
// visitors don't wait for the full Sanity query. It is the data as of the deploy; every apply is
// followed by a deploy, and the live query replaces it within seconds anyway.
const SNAPSHOT = typeof __DATA_SNAPSHOT__ === "string" ? __DATA_SNAPSHOT__ : null;
let snapshotP: Promise<{ universities: University[]; scholarships: Scholarship[] } | null> | null =
  null;
function loadSnapshot() {
  return (snapshotP ??= (async () => {
    try {
      const res = await fetch(new URL(SNAPSHOT!, getRequestUrl()).toString());
      if (!res.ok) return null;
      const d = (await res.json()) as { universities: University[]; scholarships: Scholarship[] };
      if (!d.universities?.length) return null;
      // Share identical rows again (the JSON file has separate copies), as the live path does.
      internTable = new Map();
      for (const u of d.universities)
        for (const p of u.programDetails ?? []) {
          p.admissionsByCurriculum = shared(p.admissionsByCurriculum.map((r) => shared(r)));
          if (p.costTiers) p.costTiers = shared(p.costTiers);
        }
      internTable = new Map();
      return d;
    } catch (err) {
      console.error("[sanity] snapshot unavailable, reading Sanity live:", err);
      return null;
    }
  })());
}
