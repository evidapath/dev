// The curricula and grade bands students choose from, shared by every form so
// the decision engine always receives the same labels.

export const CURRICULA = [
  "IB Diploma",
  "A-Levels (GCE, Edexcel, Cambridge)",
  "US High School Diploma + APs",
  "UAE Ministry of Education (Emirati Secondary)",
  "Indian CBSE / ISC (Class XII)",
  "German Abitur",
  "National Curriculum / Other",
] as const;

// Each band is described in every scale we compare against. Percentages are for
// percentage-graded curricula (UAE MoE, Indian CBSE/ISC).
export const GRADE_BANDS = [
  "Top Tier: IB 40+ / A*A*A / GPA 4.0 / 95%+ / Abitur 1.0-1.3",
  "Strong: IB 37-39 / A*AA / GPA 3.8-3.9 / 90-94% / Abitur 1.4-1.9",
  "Competitive: IB 34-36 / AAA-AAB / GPA 3.6-3.7 / 85-89% / Abitur 2.0-2.4",
  "Foundation: IB 30-33 / ABB-BBB / GPA 3.3-3.5 / 75-84% / Abitur 2.5-3.0",
  "Developing: IB 24-29 / BBC-CCC or below / GPA 2.5-3.2 / 60-74% / Abitur 3.1-4.0",
] as const;

// Labels saved by earlier versions of the forms, mapped to today's.
const LEGACY_CURRICULA: Record<string, string> = {
  "Cambridge A-Levels": "A-Levels (GCE, Edexcel, Cambridge)",
  "A-Levels (GCE: Edexcel, Cambridge)": "A-Levels (GCE, Edexcel, Cambridge)",
};

/** Today's label for a saved curriculum (older profiles may say "Cambridge A-Levels"). */
export function currentCurriculum<T extends string | null | undefined>(v: T): T | string {
  return (v && LEGACY_CURRICULA[v]) || v;
}

const LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  de: "German",
  nl: "Dutch",
  fr: "French",
  ar: "Arabic",
  ms: "Malay",
  zh: "Chinese",
  ja: "Japanese",
  ko: "Korean",
  es: "Spanish",
  it: "Italian",
  el: "Greek",
  fi: "Finnish",
  sv: "Swedish",
  no: "Norwegian",
  da: "Danish",
  cs: "Czech",
  hu: "Hungarian",
  tr: "Turkish",
  he: "Hebrew",
  pt: "Portuguese",
  ru: "Russian",
  pl: "Polish",
};

/** English name of a language from its ISO code ("zh" -> "Chinese"). */
export function languageName(code: string): string {
  const c = code.toLowerCase();
  if (LANGUAGE_NAMES[c]) return LANGUAGE_NAMES[c]!;
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(c) ?? c.toUpperCase();
  } catch {
    return c.toUpperCase();
  }
}

/** Languages a student can say they're able to study in (ISO code, label). */
export const STUDY_LANGUAGES: [string, string][] = [
  ["en", "English"],
  ["de", "German"],
  ["nl", "Dutch"],
  ["fr", "French"],
  ["ar", "Arabic"],
];

/**
 * Every language a programme in our data is taught in (plus the usual ones),
 * English first, then by how many programmes use it, so the student can say
 * which they can study in.
 */
export function studyLanguages(
  universities: { programDetails?: { languages?: string[] }[] }[],
): [string, string][] {
  const count = new Map<string, number>();
  for (const u of universities)
    for (const p of u.programDetails ?? [])
      for (const l of p.languages ?? []) {
        const c = l.toLowerCase();
        count.set(c, (count.get(c) ?? 0) + 1);
      }
  for (const [c] of STUDY_LANGUAGES) if (!count.has(c)) count.set(c, 0);
  return [...count]
    .sort((a, b) => Number(b[0] === "en") - Number(a[0] === "en") || b[1] - a[1])
    .map(([c]) => [c, languageName(c)]);
}

/** Sensible default: English, plus German for Abitur students. */
export function defaultLanguages(curriculum: string): string[] {
  return /abitur/i.test(curriculum) ? ["en", "de"] : ["en"];
}

/** "en,de" ⇄ ["en","de"] (stored as a short string in answers). */
export const parseLangs = (v: string | undefined | null): string[] =>
  (v ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

// ─── Exact grades ──────────────────────────────────────────────────────────
// After the curriculum, the student gives their actual (or predicted) result in
// that curriculum's own scale. It's stored in the same string field as a band,
// prefixed "Exact:", so saved profiles and every form keep working.

export type GradeKind = "ib" | "alevel" | "gpa" | "percent" | "abitur";

/** Which scale a curriculum's result is given in. */
export function gradeKindFor(curriculum: string): GradeKind {
  if (/\bIB\b|baccalaureate/i.test(curriculum)) return "ib";
  if (/a[- ]?level/i.test(curriculum)) return "alevel";
  if (/\bUS\b|american|high school|\bAP\b/i.test(curriculum)) return "gpa";
  if (/abitur/i.test(curriculum)) return "abitur";
  return "percent"; // UAE MoE, CBSE/ISC, national curricula: overall percentage
}

export const A_LEVEL_GRADES = ["A*", "A", "B", "C", "D", "E"] as const;

/** Valid value for the scale, or null. */
export function cleanGrade(kind: GradeKind, raw: string): string | null {
  const v = raw.trim().toUpperCase().replace(/\s+/g, "");
  if (kind === "alevel") {
    const g = v.match(/A\*|[A-E]/g);
    return g && g.length === 3 && g.join("") === v ? g.join("") : null;
  }
  const n = Number(v.replace(",", "."));
  if (!Number.isFinite(n)) return null;
  if (kind === "ib") return Number.isInteger(n) && n >= 1 && n <= 45 ? String(n) : null;
  if (kind === "gpa") return n > 0 && n <= 4 ? String(Math.round(n * 100) / 100) : null;
  if (kind === "abitur") return n >= 1 && n <= 4 ? n.toFixed(1) : null;
  return n > 0 && n <= 100 ? String(Math.round(n * 10) / 10) : null;
}

/** The stored string for an exact result ("Exact: IB 38"). */
export function exactBand(kind: GradeKind, value: string): string {
  switch (kind) {
    case "ib":
      return `Exact: IB ${value}`;
    case "alevel":
      return `Exact: A-levels ${value}`;
    case "gpa":
      return `Exact: GPA ${value}`;
    case "abitur":
      return `Exact: Abitur ${value}`;
    default:
      return `Exact: ${value}%`;
  }
}

/** The exact result in a stored band, or null for a range band. */
export function parseExact(band: string): { kind: GradeKind; value: string } | null {
  const m = band.match(
    /^Exact:\s*(?:(IB) (\d{1,2})|A-levels ((?:A\*|[A-E]){3})|GPA (\d(?:\.\d{1,2})?)|Abitur (\d\.\d)|(\d{1,3}(?:\.\d)?)%)$/,
  );
  if (!m) return null;
  if (m[1]) return { kind: "ib", value: m[2]! };
  if (m[3]) return { kind: "alevel", value: m[3] };
  if (m[4]) return { kind: "gpa", value: m[4] };
  if (m[5]) return { kind: "abitur", value: m[5] };
  return { kind: "percent", value: m[6]! };
}

/** Short text for a band: the exact result, or the band's name. */
export function gradeLabel(band: string): string {
  return band.replace(/^Exact:\s*/, "").replace(/^([^:]+):.*$/, "$1");
}

const AL_PTS: Record<string, number> = { "A*": 6, A: 5, B: 4, C: 3, D: 2, E: 1 };

/** True below roughly AAB / IB 34 / GPA 3.6 / 85% / Abitur 2.4 (the "Competitive" band). */
export function isModestGrade(band: string): boolean {
  const e = parseExact(band);
  if (!e) return (bandPercent(band)?.lo ?? 100) < 85;
  const n = Number(e.value);
  switch (e.kind) {
    case "ib":
      return n < 34;
    case "alevel":
      return (e.value.match(/A\*|[A-E]/g) ?? []).reduce((t, g) => t + AL_PTS[g]!, 0) < 14;
    case "gpa":
      return n < 3.6;
    case "abitur":
      return n > 2.4;
    default:
      return n < 85;
  }
}

/** Percentage range for a band, also for bands saved before % was added. */
export function bandPercent(band: string): { lo: number; hi: number } | null {
  const ex = band.match(/^Exact:\s*(\d{1,3}(?:\.\d)?)%$/);
  if (ex) return { lo: Number(ex[1]), hi: Number(ex[1]) };
  if (/^Exact:/.test(band)) return null;
  const m = band.match(/(\d{2})\s*-\s*(\d{2})\s*%|(\d{2})\s*%\+/);
  if (m) return m[3] ? { lo: Number(m[3]), hi: 100 } : { lo: Number(m[1]), hi: Number(m[2]) };
  if (/^top/i.test(band)) return { lo: 95, hi: 100 };
  if (/^strong/i.test(band)) return { lo: 90, hi: 94 };
  if (/^competitive/i.test(band)) return { lo: 85, hi: 89 };
  if (/^foundation/i.test(band)) return { lo: 75, hi: 84 };
  if (/^developing/i.test(band)) return { lo: 60, hi: 74 };
  return null;
}

/** Show a saved value even if it predates the current list. */
export function withCurrent<T extends string>(list: readonly T[], current: string): string[] {
  return list.includes(current as T) ? [...list] : [current, ...list];
}
