import { annualCostUsd, budgetFit, matchesSubject, BUDGET_MAX, type BudgetFit } from "./budget";
import type { FxRates } from "./fx.functions";
import { toUsd } from "./fx.functions";
import type { CostTier, ProgramView, Scholarship, University } from "./mock-data";
import { bandPercent, languageName, parseExact } from "./curricula";

export { languageName };

// EvidaPath decision engine: compares ONE student's stated profile with ONE
// university's verified data. Every output is traceable to a published figure;
// when the evidence is missing it says so instead of estimating. It never
// produces an admission "chance".

export interface StudentInput {
  curriculum: string; // as chosen in Find My Path ("IB Diploma", "A-Levels (GCE, Edexcel, Cambridge)", …)
  gradeBand: string; // e.g. "Competitive: IB 34-36 / AAA-AAB / GPA 3.6-3.7"
  subject: string;
  budgetUsd: number; // annual; BUDGET_MAX or more = no limit
  citizenship: string; // free text ("UAE", "India", …)
  /** ISO codes of languages the student can study in; English assumed when empty. */
  languages?: string[];
  /** Student says they've lived in the UK for the last 3 years (UK "Home" fee status). */
  ukHome?: boolean;
}

export type Level = "strong" | "edge" | "gap" | "unknown";

export interface AcademicFit {
  level: Level;
  headline: string;
  requirement: string | null; // the published text for the student's curriculum
  curriculumLabel: string | null; // which row of the university's data was used
  studentBand: string;
  subjects: string[];
  aLevelTermsOnly: boolean;
  /** How demanding the published requirement is, 0–1 (null when not comparable). */
  reqLevel: number | null;
  /** The student's band (lower end) on the same 0–1 scale as reqLevel. */
  studentLevel: number | null;
}

/** How far the student's grades sit above a published cut-off they meet, on the 0–1 scale. */
const SAFETY_MARGIN = 0.15;

/**
 * "match" when the grades meet a published requirement close to the student's
 * level; "safety" when they meet it with a wide margin (the requirement is much
 * lower than the student's grades). Null when it can't be compared.
 */
export function gradeMatch(a: AcademicFit): "match" | "safety" | null {
  if (a.level !== "strong") return null;
  if (a.reqLevel == null || a.studentLevel == null) return "match";
  return a.studentLevel - a.reqLevel > SAFETY_MARGIN ? "safety" : "match";
}

export interface FundingItem {
  name: string;
  award: string;
  basis: "guaranteed" | "competitive" | "check";
  eligible: "yes" | "check";
  /** Application deadline as published: ISO date when dated, else its wording ("April 1"). */
  deadline?: string;
  /** Who can apply, as sourced. */
  who?: string;
  /** Grades asked for, as sourced. */
  grades?: string;
  /** When the scholarship was last checked against its official page (YYYY-MM-DD). */
  checked?: string;
  annualUsd: number | null; // only for guaranteed % of tuition (counted in the plan)
  source: string;
}

export interface FinancialFit {
  level: Level;
  fit: BudgetFit;
  annualUsd: number | null;
  annualComplete: boolean;
  years: number;
  degreeUsd: number | null;
  guaranteedAnnualUsd: number;
  netDegreeUsd: number | null;
  budgetDegreeUsd: number | null;
  gapDegreeUsd: number | null; // > 0 = shortfall against budget over the degree
  funding: FundingItem[];
  currency: string;
  localAnnual: number | null;
  livingSource?: string;
  /** Tuition is published as zero for this student (e.g. a national tier). */
  tuitionFree?: boolean;
  /** Where the yearly cost goes, USD. Only when the all-in total is published;
   *  living is the rest of the total so the parts always add up. */
  breakdown?: { tuition: number; fees: number; living: number };
}

export interface Alternative {
  id: string;
  name: string;
  flag: string;
  program: string;
  annualUsd: number;
  fit: BudgetFit;
  /** Set when the programme is taught in a language other than English. */
  language?: string;
  /** True when annualUsd includes living costs; false = tuition only. */
  complete: boolean;
}

const GERMAN_REQUIRED = /German (?:B2|C1)|TestDaF|DSH/i;

/** Language a programme requires (ISO code), or undefined when English is enough. */
export function requiredLanguage(p: ProgramView): string | undefined {
  const langs = (p.languages ?? []).map((l) => l.toLowerCase());
  if (langs.length && !langs.includes("en")) return langs[0]!;
  // Some "English and German" programmes still ask for German at B2/C1.
  const text = p.admissionsByCurriculum.map((r) => r.threshold ?? "").join(" ");
  if (GERMAN_REQUIRED.test(text) && !/no German language required|English-medium/i.test(text))
    return "de";
  return undefined;
}

/**
 * Name of the language a student would still need, or undefined when they can
 * study the programme in a language they have (English assumed by default).
 */
export function teachingLanguage(
  p: ProgramView,
  studentLangs: string[] = ["en"],
): string | undefined {
  const need = requiredLanguage(p);
  if (!need || studentLangs.includes(need)) return undefined;
  return languageName(need);
}

export interface Lever {
  kind: "deadline" | "academic" | "funding" | "budget" | "language" | "evidence";
  text: string;
}

export interface DecisionAnalysis {
  program: ProgramView | null;
  programName: string;
  /** Set when the programme isn't taught in English. */
  taughtIn?: string;
  /** The residency fee tier applied for this student, when not the default. */
  feeTier?: string;
  offersSubject: boolean;
  matchingPrograms: string[];
  academic: AcademicFit;
  admissions: {
    level: Level;
    published: number; // curricula with a published requirement
    nextDeadline: { label: string; date: string } | null;
    pastDeadlines: number;
    confidence: string;
    sourceUrl: string;
  };
  financial: FinancialFit;
  alternatives: Alternative[];
  levers: Lever[];
}

// ─── Academic comparison ───────────────────────────────────────────────────

const A_POINTS: Record<string, number> = { "A*": 6, A: 5, B: 4, C: 3, D: 2, E: 1 };

function aLevelScore(grades: string): number | null {
  const parts = grades.toUpperCase().match(/A\*|[A-E]/g);
  if (!parts || parts.length < 3) return null;
  return parts.slice(0, 3).reduce((s, g) => s + (A_POINTS[g] ?? 0), 0);
}

/** Student's band as numeric ranges per system (lower = worst case, upper = best case). */
function studentRanges(band: string) {
  const exact = parseExact(band);
  if (exact) {
    const one = (n: number | null) => (n == null ? null : { lo: n, hi: n });
    return {
      ib: exact.kind === "ib" ? one(Number(exact.value)) : null,
      alevel: exact.kind === "alevel" ? one(aLevelScore(exact.value)) : null,
      gpa: exact.kind === "gpa" ? one(Number(exact.value)) : null,
    };
  }
  const ib = band.match(/IB\s*(\d{2})(?:\s*-\s*(\d{2})|\+)/i);
  const al = band.match(/((?:A\*|[A-E]){3})(?:\s*-\s*((?:A\*|[A-E]){3}))?/);
  const gpa = band.match(/GPA\s*(\d\.\d)(?:\s*-\s*(\d\.\d))?/i);
  const range = (lo: number | null, hi: number | null) =>
    lo == null ? null : { lo: Math.min(lo, hi ?? lo), hi: Math.max(lo, hi ?? lo) };
  return {
    ib: ib ? range(Number(ib[1]), ib[2] ? Number(ib[2]) : ib[0].includes("+") ? 45 : null) : null,
    alevel: al ? range(aLevelScore(al[1]!), al[2] ? aLevelScore(al[2]) : null) : null,
    gpa: gpa ? range(Number(gpa[1]), gpa[2] ? Number(gpa[2]) : null) : null,
  };
}

type System = "ib" | "alevel" | "us" | "uae" | "cbse" | "abitur" | "other";

function systemOf(curriculum: string): System {
  if (/\bIB\b|baccalaureate/i.test(curriculum)) return "ib";
  if (/a[- ]?level/i.test(curriculum)) return "alevel";
  if (/UAE|Emirati|Ministry of Education/i.test(curriculum)) return "uae";
  if (/CBSE|ISC|Indian|Class XII/i.test(curriculum)) return "cbse";
  if (/US|american|high school|\bAP\b/i.test(curriculum)) return "us";
  if (/abitur/i.test(curriculum)) return "abitur";
  return "other";
}

const ROW_MATCH: Record<System, RegExp> = {
  ib: /baccalaureate|\bIB\b/i,
  alevel: /a[- ]?level/i,
  us: /american|U\.?S\.?|high school/i,
  uae: /UAE Secondary|Emirati|Ministry of Education/i,
  cbse: /CBSE|ISC|Indian|India|Class XII/i,
  abitur: /abitur/i,
  other: /general international|\bother\b|\bnational\b/i,
};

const span = (lo: number, hi: number) => (lo === hi ? String(lo) : `${lo}–${hi}`);

function compare(lo: number, hi: number, req: number): Level {
  if (lo >= req) return "strong";
  if (hi >= req) return "edge";
  return "gap";
}

function academicFit(
  rows: ProgramView["admissionsByCurriculum"],
  student: StudentInput,
  country = "",
): AcademicFit {
  const sys = systemOf(student.curriculum);
  // Curricula without their own row fall back to the university's "other
  // qualifications" row (its general guidance for every other system).
  const row =
    rows.find((r) => ROW_MATCH[sys].test(r.curriculum)) ??
    (sys === "uae" || sys === "cbse" || sys === "abitur"
      ? rows.find((r) => ROW_MATCH.other.test(r.curriculum))
      : undefined) ??
    null;
  const text = row?.threshold?.trim() || null;
  const base = {
    requirement: text,
    curriculumLabel: row?.curriculum ?? null,
    studentBand: student.gradeBand,
    subjects: row?.subjects ?? [],
    aLevelTermsOnly: false,
    reqLevel: null as number | null,
    studentLevel: null as number | null,
  };
  // A German Abitur is itself the university entrance qualification in Germany.
  if (sys === "abitur" && /germany/i.test(country)) {
    return {
      ...base,
      level: "strong",
      headline: "Your Abitur gives direct university entrance in Germany",
    };
  }
  if (!text) {
    return {
      ...base,
      level: "unknown",
      headline: row
        ? "No published grade requirement for your curriculum"
        : "Entry grades for your curriculum aren't in EvidaPath yet — check the university's page",
    };
  }
  const s = studentRanges(student.gradeBand);
  // An exact result is named as given ("A*AA", "GPA 3.85"); a band stays generic.
  const exact = parseExact(student.gradeBand);
  const yours = (generic: string) => (exact ? exact.value : generic);
  // Monash publishes a points score for three A Levels (A*/A=5 … E=1).
  const monashPts = text.match(/A Level score (\d+)[^.;]*?A\*\/A=5/i);
  if (sys === "alevel" && monashPts && s.alevel) {
    const req = Number(monashPts[1]);
    const band = student.gradeBand.match(/((?:A\*|[A-E]){3})(?:\s*-\s*((?:A\*|[A-E]){3}))?/);
    const pts = (g: string) =>
      (g.toUpperCase().match(/A\*|[A-E]/g) ?? [])
        .slice(0, 3)
        .reduce(
          (t, x) => t + ({ "A*": 5, A: 5, B: 4, C: 3, D: 2, E: 1 } as Record<string, number>)[x]!,
          0,
        );
    if (band) {
      const a = pts(band[1]!),
        b = band[2] ? pts(band[2]) : a;
      const level = compare(Math.min(a, b), Math.max(a, b), req);
      return {
        ...base,
        level,
        reqLevel: req / 15,
        studentLevel: Math.min(a, b) / 15,
        headline: headlineFor(level, `A Level score ${req}`, yours("your A-level band")),
      };
    }
  }
  // Ignore worked examples ("e.g. CCC = 9") when looking for a grade requirement.
  const plain = text.replace(/\(?e\.g\.[^)]*\)?/gi, "");
  // "IB" as a whole word, so "TOEFL iBT 70" isn't read as an IB score; and
  // only totals an IB Diploma can have (24–45). "24 of 45 points" means 24: the
  // 45 is the scale, not the requirement.
  // A score scale isn't an IB requirement: skip "a maximum score of 40 points", "max. 40 points"
  // and "0–40 points" (an entrance-exam marking scale), keep "Computing Science: 26 points".
  const ibMatch =
    text.match(/\b(\d{2})\s*(?:of|out of|\/)\s*45\b/i) ??
    [
      ...text.matchAll(
        /\bIB\b(?: Diploma)?[^0-9.;]{0,25}?(\d{2})\b|\b(\d{2})\s*(?:IB\s*)?points/gi,
      ),
    ].find((m) => {
      if (!m[2]) return true;
      const before = text.slice(Math.max(0, (m.index ?? 0) - 30), m.index ?? 0);
      return !/max/i.test(before) && !/\b0\s*[–-]\s*$/.test(before);
    }) ??
    null;
  const ibTotal = ibMatch ? Number(ibMatch[1] ?? ibMatch[2]) : 0;
  const ibReq = ibTotal >= 24 && ibTotal <= 45 ? ibMatch : null;
  const alReq = plain.match(/\b((?:A\*|[A-E]){3})\b/);
  const gpaReq = text.match(
    /(\d\.\d{1,2})\s*(?:\/\s*4(?:\.0)?)?\s*GPA|GPA[^0-9]{0,12}(\d\.\d{1,2})/i,
  );
  const holistic =
    /holistic|no fixed|no minimum|not published|no (?:school-)?grade cut-off|no published grade|reviewed as a whole/i.test(
      text,
    );
  const byTest =
    /no (?:school-)?grade cut-off/i.test(text) &&
    /entrance test|\bSAT\b|CEnT-S|TOLC|\bTOL\b|admission test/i.test(text);

  if (sys === "ib" && ibReq && s.ib) {
    const req = Number(ibReq[1] ?? ibReq[2]);
    const level = compare(s.ib.lo, s.ib.hi, req);
    return {
      ...base,
      level,
      reqLevel: req / 45,
      studentLevel: s.ib.lo / 45,
      headline: headlineFor(level, `IB ${req}`, `IB ${span(s.ib.lo, s.ib.hi)}`),
    };
  }
  if (sys === "alevel" && alReq && s.alevel) {
    const req = aLevelScore(alReq[1]!)!;
    const level = compare(s.alevel.lo, s.alevel.hi, req);
    return {
      ...base,
      level,
      reqLevel: req / 18,
      studentLevel: s.alevel.lo / 18,
      headline: headlineFor(level, alReq[1]!, yours("your A-level band")),
    };
  }
  // Percentage-graded curricula (UAE MoE, Indian CBSE/ISC): "80%", "minimum 85%".
  const pctReq = overallPercent(plain);
  const pct = bandPercent(student.gradeBand);
  // US rows published as a percentage average (e.g. Waterloo "90%") compare the same way.
  if ((sys === "uae" || sys === "cbse" || (sys === "us" && !gpaReq)) && pctReq && pct) {
    const req = pctReq;
    const level = compare(pct.lo, pct.hi, req);
    return {
      ...base,
      level,
      reqLevel: req / 100,
      studentLevel: pct.lo / 100,
      headline: headlineFor(level, `${req}%`, `${span(pct.lo, pct.hi)}%`),
    };
  }
  if (sys === "us" && gpaReq && s.gpa) {
    const req = Number(gpaReq[1] ?? gpaReq[2]);
    const level = compare(s.gpa.lo, s.gpa.hi, req);
    return {
      ...base,
      level,
      reqLevel: req / 4,
      studentLevel: s.gpa.lo / 4,
      headline: headlineFor(level, `GPA ${req}`, yours("your GPA band")),
    };
  }
  // IB/US rows that only restate A-level grades: flag instead of comparing.
  if (
    (sys === "ib" || sys === "us" || sys === "uae" || sys === "cbse" || sys === "other") &&
    alReq &&
    !ibReq &&
    !gpaReq
  ) {
    return {
      ...base,
      level: "unknown",
      aLevelTermsOnly: true,
      headline: `Published only in A-level terms (${alReq[1]}) — ask for your curriculum's equivalent`,
    };
  }
  return {
    ...base,
    level: "unknown",
    headline: byTest
      ? "No school-grade cut-off — places go by entrance-test ranking"
      : holistic
        ? "Holistic review — no fixed grade cut-off is published"
        : "Requirement published, but not as a grade we can compare",
  };
}

function headlineFor(level: Level, req: string, yours: string): string {
  if (level === "strong") return `Your grades meet the published ${req}`;
  if (level === "edge") return `Borderline: ${req} is published; ${yours} only partly reaches it`;
  return `Below the published ${req} (yours: ${yours})`;
}

// ─── Funding ───────────────────────────────────────────────────────────────

const COUNTRY_CODES: [RegExp, string][] = [
  [/\b(uae|emirat|united arab)/i, "ae"],
  [/\bindia/i, "in"],
  [/\bpakistan/i, "pk"],
  [/\b(uk\b|united kingdom|brit|england|english\b|scot|wales|welsh)/i, "gb"],
  [/\b(us|usa|united states|americ)/i, "us"],
  [/\bcanad/i, "ca"],
  [/\baustralia|\baussie/i, "au"],
  [/\begypt/i, "eg"],
  [/\bjordan/i, "jo"],
  [/\bsaudi/i, "sa"],
  [/\bnigeria/i, "ng"],
  [/\bmalaysia/i, "my"],
  [/\bgerman/i, "de"],
  [/\b(netherlands|dutch)/i, "nl"],
  [/\bfrance|french/i, "fr"],
  [/\blebanon|lebanese/i, "lb"],
  [/\b(ireland|irish)/i, "ie"],
  [/\b(spain|spanish)/i, "es"],
  [/\b(italy|italian)/i, "it"],
  [/\b(portugal|portuguese)/i, "pt"],
  [/\b(greece|greek)/i, "gr"],
  [/\b(poland|polish)/i, "pl"],
  [/\b(belgium|belgian)/i, "be"],
  [/\b(austria)/i, "at"],
  [/\b(sweden|swedish)/i, "se"],
  [/\b(romania)/i, "ro"],
  [/\b(t[uü]rkiye|turkey|turkish)/i, "tr"],
  [/\b(south korea|korean|republic of korea)/i, "kr"],
  [/\b(hungary|hungarian)/i, "hu"],
  [/\bhong kong/i, "hk"],
];

export function citizenshipCode(text: string): string | null {
  for (const [re, code] of COUNTRY_CODES) if (re.test(text)) return code;
  return null;
}

/**
 * A university's deadlines for one programme: the ones for every applicant plus
 * any that apply only to that programme (McMaster CS, Waterloo Engineering…).
 * With no programme, every deadline is returned.
 */
export function deadlinesFor(u: University, programName?: string | null) {
  const all = u.deadlines ?? [];
  if (!programName) return all;
  // A programme's own deadlines replace the university-wide ones (UK Medicine
  // closes on 15 October, not with most courses in January).
  const own = all.filter((d) => d.program === programName);
  return own.length ? own : all.filter((d) => !d.program);
}

/** We only ask British and Irish citizens whether they live in the UK. */
export const asksUkHome = (citizenship: string) =>
  ["gb", "ie"].includes(citizenshipCode(citizenship) ?? "");
const ukHomeFor = (s: StudentInput) => !!s.ukHome && asksUkHome(s.citizenship);

// Citizens studying at home don't qualify for awards aimed at international
// students. UK is left out: a British citizen living abroad can still pay
// overseas fees, so those stay "check".
const HOME_COUNTRY: Record<string, string> = {
  ae: "United Arab Emirates",
  my: "Malaysia",
  ca: "Canada",
  us: "United States",
  de: "Germany",
  nl: "Netherlands",
  fr: "France",
  it: "Italy",
  tr: "Türkiye",
  kr: "South Korea",
  hu: "Hungary",
  hk: "Hong Kong",
};
const INTL_NAME = /\binternational\b(?! baccalaureate)/i;
const INTL_ONLY =
  /\bfor international (?:students|undergraduates)\b|as an international student|international fee-paying/i;

export function eligibility(
  s: Scholarship,
  code: string | null,
  country: string,
  ukHome = false,
): "yes" | "no" | "check" {
  if (
    ((code && HOME_COUNTRY[code] === country) || (ukHome && country === "United Kingdom")) &&
    (INTL_NAME.test(s.name) || INTL_ONLY.test(s.eligibilitySummary ?? ""))
  )
    return "no";
  const list = (s.eligibleCitizenships ?? []).map((c) => c.toLowerCase());
  // ["all", "not:ae"]: open to everyone except UAE citizens.
  if (code && list.includes(`not:${code}`)) return "no";
  if (list.includes("all")) return "yes";
  if (list.length === 1 && /^[a-z]{2}$/.test(list[0]!)) {
    if (!code) return "check";
    return list[0] === code ? "yes" : "no";
  }
  return "check";
}

function guaranteedPct(award: string): number | null {
  if (/up to|tier|varies|need|depends|\d%? (to|or) \d/i.test(award)) return null;
  if (/full (tuition|coverage)|100%/i.test(award)) return 100;
  // The award percentage itself, never a grade band such as "94.99%".
  const m = award.match(/(?<![\d.])(\d{1,3})\s*%/);
  return m ? Number(m[1]) : null;
}

// ─── Main ──────────────────────────────────────────────────────────────────

// Closely related programme names, tried when a university has no exact match.
const RELATED: [RegExp, string[]][] = [
  [/econ/i, ["Economics", "Commerce", "Business"]],
  [/business|management|commerce|finance/i, ["Business", "Commerce", "Management", "Economics"]],
  [
    /computer|computing|software|informatic|\bcs\b/i,
    [
      "Computer Science",
      "Computing",
      "Informatics",
      "Software",
      "Computer Engineering",
      "Data Science",
      "Artificial Intelligence",
    ],
  ],
  [/electr/i, ["Electrical", "Electronic", "Engineering"]],
  [/engineer/i, ["Engineering"]],
  [/medic|mbbs|mbchb|doctor/i, ["Medicine"]],
  [/\bllb\b|\blaws?\b|legal/i, ["Law"]],
  [/psych/i, ["Psychology", "Psychological"]],
  [/biolog|life sci|bioscien|biotech/i, ["Biology", "Biological", "Biosciences", "Biotechnology"]],
  [/archit/i, ["Architecture"]],
];

// A fallback match never swaps one engineering branch for another: someone asking
// for Civil Engineering gets a general Engineering programme, not Mechanical.
const BRANCH =
  /\b(mechanical|electrical|electronic|civil|chemical|aerospace|computer|software|biomedical)\b/gi;
function otherBranch(name: string, subject: string): boolean {
  const same = (w: string) => w.toLowerCase().replace("electronic", "electrical");
  const asked = same(subject);
  return (name.match(BRANCH) ?? []).some((b) => !asked.includes(same(b)));
}

function pickProgram(
  u: University,
  subject: string,
): { program: ProgramView | null; matches: string[] } {
  const progs = u.programDetails ?? [];
  const find = (term: string) =>
    progs.filter((p) =>
      matchesSubject({ ...u, programs: [p.name, p.fieldOfStudy] } as University, term),
    );
  let matches = find(subject);
  if (!matches.length) {
    const related = RELATED.find(([re]) => re.test(subject))?.[1] ?? [];
    for (const term of related) {
      // Prefer a programme filed under the related subject over one that only has the
      // word in its name (e.g. "Business" field, not "Business Information Technology").
      const filed = (p: ProgramView) =>
        matchesSubject({ ...u, programs: [p.fieldOfStudy] } as University, term) ? 0 : 1;
      matches = find(term)
        .filter((p) => !/engineer|electr/i.test(term) || !otherBranch(p.name, subject))
        .sort((a, b) => filed(a) - filed(b));
      if (matches.length) break;
    }
  }
  // Several programmes can match (e.g. "Engineering" matches every branch). Show the one
  // named or filed exactly as the subject first, then any that don't name another
  // engineering branch, instead of whichever sorts first alphabetically. A programme
  // named exactly as the subject beats one only filed under it (Computer Science before
  // Computational Biology, Psychology before Cognitive Science).
  const s = subject.trim().toLowerCase();
  const rank = (p: ProgramView) =>
    p.name.toLowerCase() === s
      ? 0
      : (p.fieldOfStudy ?? "").toLowerCase() === s
        ? 1
        : otherBranch(p.name, subject)
          ? 3
          : 2;
  matches = [...matches].sort((a, b) => rank(a) - rank(b));
  return { program: matches[0] ?? progs[0] ?? null, matches: matches.map((p) => p.name) };
}

// Every university's alternatives come from the same ranked list (same subject, budget,
// languages and rates), so it is built once per search instead of once per university:
// analysing every university for Find My Path stays linear as universities are added.
const altCache = new WeakMap<University[], Map<string, Alternative[]>>();
function alternativeCandidates(
  universities: University[],
  student: StudentInput,
  langs: string[],
  fx: FxRates | null,
): Alternative[] {
  const key = JSON.stringify([student.subject, student.budgetUsd, langs, fx?.date ?? null, !!fx]);
  let byKey = altCache.get(universities);
  if (!byKey) altCache.set(universities, (byKey = new Map()));
  const hit = byKey.get(key);
  if (hit) return hit;
  const list = universities
    .map((o) => {
      const p = pickProgram(o, student.subject);
      if (!p.matches.length || !p.program) return null;
      const c = annualCostUsd({ ...o, costs: p.program.costs }, fx);
      if (!c) return null;
      const language = teachingLanguage(p.program, langs);
      return {
        id: o.id,
        name: o.name,
        flag: o.flag,
        program: p.program.name,
        annualUsd: Math.round(c.usd),
        fit: budgetFit(c, student.budgetUsd),
        complete: c.complete,
        ...(language ? { language } : {}),
      };
    })
    .filter((a): a is Alternative => !!a && a.fit !== "over")
    // English-taught first, then verified-total before tuition-only, then cheapest.
    .sort(
      (a, b) =>
        Number(!!a.language) - Number(!!b.language) ||
        Number(a.fit !== "within") - Number(b.fit !== "within") ||
        a.annualUsd - b.annualUsd,
    );
  // Keep the cache small: a student changing their answers creates a new key each time.
  if (byKey.size > 50) byKey.clear();
  byKey.set(key, list);
  return list;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function analyze(
  u: University,
  student: StudentInput,
  scholarships: Scholarship[],
  universities: University[],
  fx: FxRates | null,
): DecisionAnalysis {
  const { program, matches } = pickProgram(u, student.subject);
  const langs = student.languages?.length ? student.languages : ["en"];
  const tier = program
    ? tierFor(program, u.country, citizenshipCode(student.citizenship), ukHomeFor(student))
    : null;
  const view: University = program ? { ...u, costs: tier?.costs ?? program.costs } : u;
  const rows = program?.admissionsByCurriculum ?? u.admissionsByCurriculum ?? [];

  // Academic + admissions evidence
  const academic = academicFit(rows, student, u.country);
  const now = today();
  const dated = deadlinesFor(u, program?.name).filter((d) => d.deadline);
  const upcoming = dated
    .filter((d) => d.deadline!.slice(0, 10) >= now)
    .sort((a, b) => a.deadline!.localeCompare(b.deadline!));
  const published = rows.filter((r) => r.threshold && r.threshold.trim() !== "").length;
  const verified = /verified against/i.test(u.evidenceConfidence);
  const admissions = {
    level: (verified ? "strong" : published > 0 ? "edge" : "unknown") as Level,
    published,
    nextDeadline: upcoming[0]
      ? { label: upcoming[0].label, date: upcoming[0].deadline!.slice(0, 10) }
      : null,
    pastDeadlines: dated.length - upcoming.length,
    confidence: u.evidenceConfidence,
    sourceUrl: u.officialSourceUrl,
  };

  // Financial
  const cost = annualCostUsd(view, fx);
  const fit = budgetFit(cost, student.budgetUsd);
  const years = program?.durationYears || u.durationYears || 0;
  const code = citizenshipCode(student.citizenship);
  const tuitionUsd =
    view.costs.tuitionPerYear != null
      ? toUsd(view.costs.tuitionPerYear, view.costs.currency, fx)
      : null;
  const funding: FundingItem[] = scholarships
    .filter((s) => (s.universityIds ?? []).includes(u.id))
    .map((s) => ({ s, el: eligibility(s, code, u.country, ukHomeFor(student)) }))
    .filter(({ el }) => el !== "no")
    .map(({ s, el }) => {
      const award = s.awardSummary ?? "See official source";
      const basis = s.selectionBasis ?? "check";
      const pct = basis === "guaranteed" && el === "yes" ? guaranteedPct(award) : null;
      return {
        name: s.name,
        award,
        basis,
        eligible: el === "yes" ? "yes" : "check",
        ...(s.applicationDeadline ? { deadline: s.applicationDeadline } : {}),
        ...(s.citizenshipEligible && !/^pending|not yet/i.test(s.citizenshipEligible)
          ? { who: s.citizenshipEligible }
          : {}),
        ...(/^\d{4}-\d{2}-\d{2}/.test(s.lastChecked) ? { checked: s.lastChecked } : {}),
        ...(s.academicThreshold && !/^pending|not yet/i.test(s.academicThreshold)
          ? { grades: s.academicThreshold }
          : {}),
        annualUsd: pct != null && tuitionUsd != null ? Math.round((tuitionUsd * pct) / 100) : null,
        source: s.officialSource,
      } satisfies FundingItem;
    })
    .sort(
      (a, b) =>
        ["guaranteed", "competitive", "check"].indexOf(a.basis) -
        ["guaranteed", "competitive", "check"].indexOf(b.basis),
    );
  const guaranteedAnnualUsd = funding.reduce((sum, f) => sum + (f.annualUsd ?? 0), 0);
  const annualUsd = cost ? Math.round(cost.usd) : null;
  const feesUsd = toUsd(view.costs.mandatoryFees ?? 0, view.costs.currency, fx) ?? 0;
  const breakdown =
    cost?.complete && annualUsd != null && tuitionUsd != null
      ? {
          tuition: Math.round(tuitionUsd),
          fees: Math.round(feesUsd),
          living: Math.max(0, annualUsd - Math.round(tuitionUsd) - Math.round(feesUsd)),
        }
      : null;
  const degreeUsd = annualUsd != null && years ? annualUsd * years : null;
  const netDegreeUsd =
    degreeUsd != null ? Math.max(0, degreeUsd - guaranteedAnnualUsd * years) : null;
  const noLimit = student.budgetUsd >= BUDGET_MAX;
  const budgetDegreeUsd = noLimit || !years ? null : student.budgetUsd * years;
  const gapDegreeUsd =
    netDegreeUsd != null && budgetDegreeUsd != null ? netDegreeUsd - budgetDegreeUsd : null;
  const netFit: BudgetFit =
    gapDegreeUsd == null ? fit : gapDegreeUsd > 0 ? "over" : cost?.complete ? "within" : "unknown";
  const financial: FinancialFit = {
    level: netFit === "within" ? "strong" : netFit === "over" ? "gap" : "unknown",
    fit: netFit,
    annualUsd,
    annualComplete: !!cost?.complete,
    ...(breakdown ? { breakdown } : {}),
    years,
    degreeUsd,
    guaranteedAnnualUsd,
    netDegreeUsd,
    budgetDegreeUsd,
    gapDegreeUsd,
    funding,
    currency: view.costs.currency,
    localAnnual: view.costs.totalAnnual ?? view.costs.tuitionPerYear,
    ...(view.costs.livingSource ? { livingSource: view.costs.livingSource } : {}),
    ...(view.costs.tuitionPerYear === 0 ? { tuitionFree: true } : {}),
  };

  // Alternatives: same subject, fits budget (or cheapest known), never this university.
  const alternatives = alternativeCandidates(universities, student, langs, fx)
    .filter((a) => a.id !== u.id)
    .slice(0, 3);

  // Levers: concrete, controllable next steps derived from the gaps above.
  const levers: Lever[] = [];
  if (admissions.nextDeadline)
    levers.push({
      kind: "deadline",
      text: `Apply by ${fmtDate(admissions.nextDeadline.date)} (${admissions.nextDeadline.label}).`,
    });
  else if (admissions.pastDeadlines > 0)
    levers.push({
      kind: "deadline",
      text: "All published deadlines for this cycle have passed — plan for the next intake.",
    });
  const taughtIn = program ? teachingLanguage(program, langs) : undefined;
  if (taughtIn)
    levers.push({
      kind: "language",
      text: `This programme is taught in ${taughtIn} — you'll need to prove ${taughtIn} proficiency to enrol.`,
    });
  if (academic.subjects.length)
    levers.push({
      kind: "academic",
      text: `Make sure your subjects include: ${academic.subjects.join(", ")}.`,
    });
  if (academic.level === "edge" || academic.level === "gap")
    levers.push({
      kind: "academic",
      text: "Your predicted grades are the biggest lever — target the published requirement, and keep a safer option on your list.",
    });
  if (academic.aLevelTermsOnly)
    levers.push({
      kind: "evidence",
      text: "Email admissions to ask for the requirement in your own curriculum before you apply.",
    });
  const lang = academic.requirement?.match(/IELTS[^.;]*?(\d\.\d)/i);
  if (lang)
    levers.push({
      kind: "language",
      text: `Book an English test early — IELTS ${lang[1]} is required.`,
    });
  const competitive = funding.filter((f) => f.basis !== "guaranteed");
  if (netFit === "over") {
    if (competitive.length)
      levers.push({
        kind: "funding",
        text: `Apply for ${competitive[0]!.name}${competitive[0]!.deadline ? ` by ${fmtDate(competitive[0]!.deadline)}` : ""} — it could narrow the gap.`,
      });
    if (alternatives[0])
      levers.push({
        kind: "budget",
        text: `Compare with ${alternatives[0].name} (≈ $${alternatives[0].annualUsd.toLocaleString()}/yr${alternatives[0].complete ? "" : " tuition only"} for ${alternatives[0].program}).`,
      });
  } else if (competitive.length) {
    levers.push({
      kind: "funding",
      text: `${competitive.length} scholarship${competitive.length > 1 ? "s" : ""} to check — start with ${competitive[0]!.name}.`,
    });
  }
  // Emiratis studying abroad can apply for federal study-abroad scholarships.
  if (code === "ae" && !/united arab emirates/i.test(u.country))
    levers.push({
      kind: "funding",
      text: "As an Emirati, apply for government study-abroad scholarships — the Ministry of Higher Education external scholarship (u.ae) and the MoFA Scholarship Program (mofa.gov.ae). Both are competitive; check this university and major are on their approved lists.",
    });
  if (!cost?.complete)
    levers.push({
      kind: "evidence",
      text: "Living costs aren't fully published here — budget a margin until they are.",
    });

  return {
    program,
    programName: program?.name ?? u.programs[0] ?? "",
    ...(taughtIn ? { taughtIn } : {}),
    ...(tier ? { feeTier: tier.label } : {}),
    offersSubject: matches.length > 0,
    matchingPrograms: matches,
    academic,
    admissions,
    financial,
    alternatives,
    levers,
  };
}

export function fmtDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      });
}

export function usd(n: number | null): string {
  return n == null ? "Not published" : `$${Math.round(n).toLocaleString()}`;
}

/** True when the university offers the subject or a closely related programme. */
export function offersSubject(u: University, subject: string): boolean {
  return pickProgram(u, subject).matches.length > 0;
}

const EU = new Set([
  "at",
  "be",
  "bg",
  "hr",
  "cy",
  "cz",
  "dk",
  "ee",
  "fi",
  "fr",
  "de",
  "gr",
  "hu",
  "ie",
  "it",
  "lv",
  "lt",
  "lu",
  "mt",
  "nl",
  "pl",
  "pt",
  "ro",
  "sk",
  "si",
  "es",
  "se",
  "is",
  "li",
  "no",
  "ch",
]);
const COUNTRY_OF: Record<string, string> = {
  my: "Malaysia",
  ae: "United Arab Emirates",
  ca: "Canada",
  gb: "United Kingdom",
  au: "Australia",
  us: "United States",
  it: "Italy",
  tr: "Türkiye",
  kr: "South Korea",
  hu: "Hungary",
  hk: "Hong Kong",
};

/**
 * The residency price tier that applies to a student, if the programme has one
 * that fits better than the international rate: citizens at home (Malaysians in
 * Malaysia, Emiratis in the UAE, Canadians in Canada, Australians in Australia,
 * Americans in the US at the out-of-state rate) and EU citizens in the EU.
 * UK "Home" fees need UK residence, so they come from the student's own answer
 * (lived in the UK for the last 3 years), not from citizenship.
 */
export function tierFor(
  p: ProgramView,
  country: string,
  code: string | null,
  ukHome = false,
): CostTier | null {
  const tiers = p.costTiers ?? [];
  if (tiers.length < 2) return null;
  const pick = (k: CostTier["kind"]) => tiers.find((t) => t.kind === k) ?? null;
  if (ukHome && country === "United Kingdom") return pick("home");
  if (!code) return null;
  if (COUNTRY_OF[code] === country && code !== "gb")
    return (
      pick("national") ??
      (code === "ca"
        ? (tiers.find((t) => /non-Ontario|another province/i.test(t.label)) ?? pick("domestic"))
        : pick("domestic"))
    );
  if (EU.has(code) && /netherlands|germany|france|ireland|italy|spain/i.test(country))
    return pick("eu");
  return null;
}

const SUBJECT = /English|Math|Physics|Chemistry|Biology|Science|Arabic/i;

/**
 * The overall-average percentage in a requirement ("85% average", "minimum 80%
 * (Advanced stream)", "CBSE 75%"), skipping subject-specific ones ("80% in
 * Grade 12 English", "Math score of 70%"). Null when none, or when the text
 * says there is no minimum overall average.
 */
export function overallPercent(text: string): number | null {
  if (/no minimum (?:high school )?overall average/i.test(text)) return null;
  for (const m of text.matchAll(/(\d{2}(?:\.\d)?)\s*%/g)) {
    const i = m.index ?? 0;
    const after = text.slice(i + m[0].length, i + m[0].length + 30);
    const before = text.slice(Math.max(0, i - 30), i);
    if (
      /^\s*(?:or (?:its )?equivalent\s*)?(?:in|for)\s+(?:the\s+)?(?:Grade 12\s+|high school\s+)?(?:English|Math|Physics|Chemistry|Biology|Science|Arabic)/i.test(
        after,
      )
    )
      continue;
    if (SUBJECT.test(before.split(/[;.]/).pop() ?? "")) continue;
    // "Grades 75%: your average counts most" is a selection weighting, not a minimum.
    if (/^\s*:/.test(after) || /\b(?:weight|counts? for|worth)\s*$/i.test(before)) continue;
    return Number(m[1]);
  }
  return null;
}
